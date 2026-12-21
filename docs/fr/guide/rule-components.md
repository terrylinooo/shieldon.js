# Composants de règles

[Toute la documentation](README.md)

Dans le paquet PHP, la page Composants de règles (_Rule components_) du panneau
d'administration ordonne les étapes d'inspection, les active et les désactive,
juge chaque ordre avant son enregistrement, permet de créer de nouveaux
composants sans code et teste une requête sur le pipeline. Le panneau n'est pas
porté, mais chacune des pièces qui le soutiennent l'est. Cette page couvre les
identifiants d'étape, la vérification de l'ordre, les composants construits à
partir de données, le test d'une requête et l'enregistrement d'un ordre sous
forme de paramètre modifiable à l'exécution. Pour les étapes elles-mêmes,
consultez [Fonctionnement](how-it-works.md).

## Identifiants d'étape {#stage-ids}

Chaque étape qui se décrit elle-même (`static describe()`, voir
[Extension](extending.md#describing-your-stage)) possède un identifiant, une
nature (règle, filtre ou personnalisée), les verdicts qu'elle peut rendre et ce
qu'elle coûte sur une requête (vérification en mémoire, une lecture dans un
magasin, écritures de compteurs ou résolutions DNS). Les identifiants intégrés
sont `ip`, `rule_list`, `trusted_bots`, `honeypot`, `probes`, `user_agent`,
`header`, `rdns`, `frequency`, `cookie`, `referer`, `multi_session` et
`session_limit` ; l'identifiant d'un composant est `component:<id>`.

```ts
import { IpRule, describeStage } from 'shieldon';

const description = IpRule.describe(); // or describeStage(stage) for a stage you built
console.log(description.id, description.kind, description.verdicts, description.cost); // ip rule [ 'allow', 'deny' ] memory
```

## Vérification de l'ordre {#the-order-check}

`OrderJudge` juge un ordre et liste ses constats, chacun étant un
`OrderFinding` comportant un `problem`, l'étape fautive (`stage`) et l'autre
étape concernée (`other`) ; `isError()` indique s'il s'agit d'une erreur ou d'un
avertissement. Jugez l'ordre de votre pipeline dans un test ou au démarrage. Un
`PipelineLayout` contient les étapes dans l'ordre, chacune activée ou
désactivée :

```ts
import {
  BuiltinStages,
  FrequencyFilter,
  IpRule,
  OrderJudge,
  PipelineEntry,
  PipelineLayout,
  RuleListRule,
  StageSource,
  UserAgentRule,
} from 'shieldon';

type BuiltinStage = (typeof BuiltinStages.CLASSES)[number];

const entry = (stage: BuiltinStage): PipelineEntry =>
  new PipelineEntry(stage.describe(), StageSource.Builtin, true, { stageClass: stage });

// The stages your pipeline runs, in order; every other built-in stage is listed, switched off.
const layout = PipelineLayout.arrange(
  [FrequencyFilter, IpRule, RuleListRule, UserAgentRule].map(entry),
  BuiltinStages.CLASSES.map(entry),
  [],
);

// true: temporary bans are on (the Firewall has TemporaryBans).
for (const finding of new OrderJudge().judge(layout, true)) {
  console.log(finding.isError() ? 'error' : 'warning', finding.problem, finding.stage, finding.other);
}
// error allow_after_filter ip frequency
// error allow_after_filter rule_list frequency
// warning deny_after_filter user_agent frequency
```

Certaines règles s'appliquent à n'importe quelle étape, d'après ce qu'elle
déclare faire :

| Constat                                                                                                             | Gravité                                                                                           | Raison                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Une étape pouvant autoriser s'exécute après un filtre                                                               | erreur pour les étapes de Shieldon, avertissement pour un composant ou une étape de l'application | Le visiteur qu'elle laisse passer est d'abord compté, et peut être soumis à un défi. Un composant peut le vouloir intentionnellement (compter tout le monde, puis laisser une API passer le contrôle du cookie). |
| Une étape qui refuse ou soumet un défi (qui n'est pas un filtre et ne peut pas autoriser) s'exécute après un filtre | avertissement                                                                                     | La requête est d'abord comptée, et le filtre peut lui soumettre un défi ou la bannir à la place.                                                                                                                 |
| Une résolution DNS qui ne peut pas autoriser s'exécute avant une étape moins coûteuse qui refuse                    | avertissement                                                                                     | La requête que l'étape peu coûteuse aurait refusée entraîne une résolution DNS.                                                                                                                                  |
| Toutes les étapes sont désactivées                                                                                  | avertissement                                                                                     | Toutes les requêtes sont laissées passer.                                                                                                                                                                        |

D'autres protègent ce qu'un administrateur attend des étapes propres à
Shieldon, d'après leur identifiant :

| Constat                                                                                                                                                                                          | Gravité                                                                                            | Raison                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Les règles stockées (`rule_list`) s'exécutent après une étape qui bloque (autre qu'un filtre), à l'exception de la règle IP et d'une étape pouvant autoriser (ligne suivante)                    | erreur                                                                                             | Une adresse autorisée avec `AllowIp` peut tout de même être bloquée.                       |
| Une étape pouvant autoriser, autre que la règle IP, s'exécute avant les règles stockées                                                                                                          | erreur pour les robots de confiance, avertissement pour un composant ou une étape de l'application | Ceux qu'elle laisse entrer contournent les bannissements manuels et temporaires.           |
| La règle IP (`ip`) s'exécute après une étape qui bloque, autre que les règles stockées                                                                                                           | erreur                                                                                             | Sa liste d'autorisation ne l'emporte plus.                                                 |
| Les règles stockées s'exécutent avant la règle IP                                                                                                                                                | avertissement                                                                                      | Un bannissement l'emporte sur la liste d'autorisation IP.                                  |
| Un composant ou une étape de l'application pouvant autoriser s'exécute avant la règle IP                                                                                                         | avertissement                                                                                      | Ceux qu'il laisse entrer contournent la liste de refus IP.                                 |
| Une étape qui bloque (autre qu'un filtre) et ne peut pas autoriser, autre que la règle IP, les règles stockées et une étape demandant des bannissements, s'exécute avant les robots de confiance | avertissement                                                                                      | Un véritable moteur de recherche qu'elle cible est bloqué avant d'être vérifié.            |
| Une étape qui demande des bannissements (le pot de miel, les sondes de scanners) s'exécute avant une étape pouvant autoriser, autre que la règle IP et les règles stockées                       | avertissement                                                                                      | Ceux que cette étape laisserait entrer, comme un robot de confiance, est banni à la place. |
| La limite de visiteurs simultanés s'exécute sans le filtre de fréquence au-dessus d'elle                                                                                                         | avertissement                                                                                      | Un robot qui jette son cookie occupe une nouvelle place à chaque requête.                  |
| Les règles stockées sont désactivées alors que les bannissements temporaires sont actifs                                                                                                         | avertissement                                                                                      | Les bannissements sont enregistrés mais rien n'agit dessus.                                |

Conservez donc le [pot de miel](honeypot.md#where-it-sits-in-the-order) et les
[sondes de scanners](scanner-probes.md#hits-that-do-not-ban) en dessous de la
règle IP, des règles stockées et des robots de confiance, comme dans l'ordre
fourni par Shieldon. `orderProblemNeedsConfirmation(problem)` désigne les
constats qui assouplissent le pare-feu (toutes les étapes désactivées, les
règles stockées désactivées alors que les bannissements temporaires sont actifs,
un composant ou une étape de l'application pouvant autoriser placé au-dessus des
règles stockées ou de la règle IP), afin qu'un de vos écrans d'administration
redemande le mot de passe avant d'enregistrer un tel ordre.

## Composants construits à partir de données {#components-built-from-data}

Un composant est une étape construite à partir de données plutôt que de code :
un nom, son rôle, de 1 à 20 conditions, et s'il faut qu'une requête les
remplisse toutes ou au moins une, puis l'autoriser, la refuser ou lui soumettre
un défi. Une condition lit le chemin, la méthode, un en-tête (est présent, est
égal à, contient), l'agent utilisateur (contient, est égal à) ou l'adresse
(dans une plage IPv4 ou IPv6), et peut être inversée. Conservez-les dans un
magasin de votre choix (leur forme est celle de la table
`shieldon_components` du paquet PHP) et exécutez chacun sous forme de
`ComponentStage` :

```ts
import { Component, ComponentStage } from 'shieldon';

const blockAdmin = Component.fromArray(
  {
    name: 'Block the old admin',
    description: 'Nobody uses /old-admin any more.',
    match: 'all',
    action: 'deny',
    conditions: [
      { field: 'path', operator: 'prefix', value: '/old-admin' },
      { field: 'ip', operator: 'in_range', value: '10.0.0.0/8', negate: true },
    ],
  },
  1, // its id once stored: the stage id is "component:1"
);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  new ComponentStage(blockAdmin),
  // ...
]);
```

`Component.fromArray()` lève `InvalidComponentError` en nommant le champ fautif
(`conditions.2.value`) lorsque les données ne conviennent pas, de sorte qu'une
ligne modifiée à la main ne devient jamais silencieusement une règle plus
faible. Une requête bloquée par un composant reçoit le motif `custom_rule`,
avec le nom du composant comme détail.

### Comment un chemin est comparé {#how-a-path-is-matched}

- Le chemin d'une requête est lu de deux façons, toutes deux décodées une
  fois : tel qu'un routeur le fait correspondre (`visitor.routerPath` : le `/`
  final retiré, un `//` initial, `.`, `..` et un `/` encodé conservés), et
  résolu (`visitor.normalizedPath`, où ils sont normalisés). Ainsi `/%61dmin`
  et `/admin/` deviennent `/admin` dans les deux cas, tandis que
  `/x/../admin`, `//admin` et `/admin%2F` représentent d'autres routes pour un
  routeur et `/admin` une fois résolus. « Commence par » ne compte jamais un
  segment vide comme étant situé sous le chemin, donc `/webhooks//x` n'est pas
  sous `/webhooks`.
- Un composant qui refuse ou soumet un défi correspond lorsque ses conditions
  sont remplies selon l'une ou l'autre lecture, si bien que `/x/../admin` reste
  bloqué par un refus sur `/admin` ; un composant qui autorise ne correspond
  que lorsqu'elles sont remplies selon les deux lectures, si bien que
  `/x/../webhooks` ou `/webhooks/../admin` ne peuvent pas emprunter une
  autorisation écrite pour `/webhooks`. Une condition de chemin inversée suit
  la même règle : un refus sur « POST et pas `/api` » bloque
  `POST /login/../api`.
- Le chemin d'une condition s'écrit sous forme résolue (les séquences
  d'échappement `%`, `//`, `.`, `..` et un `/` final sont refusés).
- « Est égal à » compare le chemin entier ; « commence par » s'arrête à une
  limite de segment, donc `/webhooks` correspond à `/webhooks` et
  `/webhooks/github` mais pas à `/webhooksevil` ; dans un motif, `*` représente
  n'importe quelle suite de caractères, `/` compris.
- Une méthode `GET` correspond également à `HEAD`.

Il n'y a aucune expression régulière, si bien qu'une condition ne peut pas être
ralentie ; un motif comporte au plus 8 `*`. Les composants ne peuvent lire ni
la chaîne de requête (_query string_) ni le corps de la requête (un `Visitor`
ne contient ni l'un ni l'autre). Pour tout ce qu'une condition ne peut pas
exprimer, écrivez une [étape personnalisée](extending.md#your-own-stage).

## Tester une requête {#try-a-request}

`PipelineTrial` fait passer une requête d'exemple à travers une disposition
(_layout_) et indique quelle étape la trancherait et pourquoi. Seules les
étapes évaluées en mémoire s'exécutent (les règles IP, d'agent utilisateur et
d'en-têtes, les composants, et une étape de l'application qui le déclare) : les
règles stockées, les robots de confiance, la règle DNS inverse, le pot de miel,
les sondes et les filtres sont ignorés, de sorte qu'un essai ne compte rien,
n'enregistre rien et n'effectue aucune résolution. Vous lui fournissez une
fonction qui construit l'étape d'une entrée :

```ts
import {
  ComponentStage,
  IpRule,
  PipelineTrial,
  UserAgentRule,
  VisitorFactory,
  type PipelineEntry,
  type Stage,
} from 'shieldon';

const ipRule = new IpRule({ allow: config.ipAllow });
const userAgentRule = new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] });

const trial = new PipelineTrial((entry: PipelineEntry): Stage => {
  if (entry.component !== null) {
    return new ComponentStage(entry.component);
  }

  return entry.id() === 'ip' ? ipRule : userAgentRule;
});

const result = await trial.run(
  layout,
  new VisitorFactory().fromRequest({
    remoteAddress: '198.51.100.20',
    url: '/',
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; AhrefsBot/7.0)' },
  }),
);

console.log(result.stage, result.verdict.action, result.skipped); // user_agent deny [ 'frequency', 'rule_list' ]
```

`result.steps` liste chaque étape avec son résultat : `passed`, `decided`,
`skipped`, `off` ou `not_reached`.

## Enregistrer un ordre {#storing-an-order}

Pour permettre à un administrateur de modifier l'ordre sans redéployer,
enregistrez-le sous forme de paramètres modifiables à l'exécution, appliqués
par-dessus l'ordre configuré. `ArrangePipeline` juge le nouvel ordre et refuse
celui qui comporte une erreur (`PipelineRefusedError`, avec les constats) ;
sinon, il n'enregistre que ce qui diffère de la configuration
(`pipeline.order`, `pipeline.enabled`, `pipeline.disabled`) via
`UpdateSettings` :

```ts
import { ArrangePipeline, InMemorySettingsRepository, SettingsSchema, UpdateSettings } from 'shieldon';

const arrange = new ArrangePipeline(
  new UpdateSettings(new InMemorySettingsRepository(), SettingsSchema.defaults(), { events }),
);

const on = ['ip', 'rule_list', 'user_agent', 'frequency'];
const off = layout.ids().filter((id) => !on.includes(id));

// Every stage id once, in the new order; the ids to switch off; whether temporary bans are on.
const [next, warnings] = await arrange.run(layout, [...on, ...off], off, true);

console.log(
  next.enabled().map((stage) => stage.id()),
  warnings.length,
); // [ 'ip', 'rule_list', 'user_agent', 'frequency' ] 0
```

Sur chaque serveur, construisez la disposition en passant les paramètres
enregistrés comme quatrième argument (`PipelineLayout.arrange(configured,
builtins, components, { order, enabled, disabled })`) et construisez le
pipeline à partir de `layout.enabled()`, puis de nouveau chaque fois que
`SettingsUpdated` signale qu'ils ont changé. Une étape désactivée n'est jamais
instanciée, de sorte que son constructeur ne coûte rien.

## Voir aussi {#see-also}

- [Fonctionnement](how-it-works.md) : les étapes et leurs verdicts.
- [Extension](extending.md) : vos propres étapes, qui se décrivent à la
  vérification de l'ordre.
- [Configuration](configuration.md#run-time-settings) : les paramètres dans
  lesquels l'ordre est enregistré.
