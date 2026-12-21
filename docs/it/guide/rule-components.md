# Componenti delle regole

[Tutta la documentazione](README.md)

Nel pacchetto PHP, la pagina Rule components del pannello di amministrazione
ordina le fasi di ispezione, le attiva e le disattiva, valuta ogni ordine
prima che venga salvato, crea nuovi componenti senza codice e prova una
richiesta contro la pipeline. Il pannello non è stato portato, ma ogni
elemento che c'è dietro sì. Questa pagina tratta gli id delle fasi, il
controllo dell'ordine, i componenti creati a partire da dati, la prova di
una richiesta e il salvataggio di un ordine come impostazione a runtime. Per
le fasi stesse, consulta [Come funziona](how-it-works.md).

## Id delle fasi {#stage-ids}

Ogni fase che si descrive (`static describe()`, vedi
[Estensione](extending.md#describing-your-stage)) ha un id, un tipo
(regola, filtro o personalizzata), i verdetti che può emettere e quanto
costa su una richiesta (verifica in memoria, una lettura dallo store,
scritture dei contatori o ricerche DNS). Gli id integrati sono `ip`,
`rule_list`, `trusted_bots`, `honeypot`, `probes`, `user_agent`, `header`,
`rdns`, `frequency`, `cookie`, `referer`, `multi_session` e `session_limit`;
l'id di un componente è `component:<id>`.

```ts
import { IpRule, describeStage } from 'shieldon';

const description = IpRule.describe(); // or describeStage(stage) for a stage you built
console.log(description.id, description.kind, description.verdicts, description.cost); // ip rule [ 'allow', 'deny' ] memory
```

## Il controllo dell'ordine {#the-order-check}

`OrderJudge` valuta un ordine ed elenca ciò che rileva, ciascun rilievo un
`OrderFinding` con un `problem`, la `stage` responsabile e l'altra fase
coinvolta (`other`); `isError()` indica se si tratta di un errore o di un
avviso. Valuta l'ordine della tua pipeline in un test o all'avvio. Un
`PipelineLayout` contiene le fasi in ordine, ciascuna attivata o
disattivata:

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

Alcune regole si applicano a qualsiasi fase, in base a ciò che dichiara di
fare:

| Rilievo                                                                                            | Tipo                                                                                          | Motivo                                                                                                                                                                                               |
| -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Una fase che può consentire viene eseguita sotto un filtro                                         | errore per le fasi proprie di Shieldon, avviso per un componente o una fase dell'applicazione | Il visitatore che lascia passare viene prima contato, e potrebbe essere sfidato. Un componente potrebbe volerlo di proposito (contare tutti, poi lasciare che un'API salti il controllo del cookie). |
| Una fase che nega o sfida (non un filtro, e che non può consentire) viene eseguita sotto un filtro | avviso                                                                                        | La richiesta viene prima contata e il filtro potrebbe invece sfidarla o bannarla.                                                                                                                    |
| Una ricerca DNS che non può consentire viene eseguita prima di una fase più economica che nega     | avviso                                                                                        | La richiesta che la fase economica negherebbe costa una ricerca DNS.                                                                                                                                 |
| Tutte le fasi sono disattivate                                                                     | avviso                                                                                        | Ogni richiesta viene lasciata passare.                                                                                                                                                               |

Altre proteggono ciò che un amministratore si aspetta dalle fasi proprie di
Shieldon, tramite il loro id:

| Rilievo                                                                                                                                                                            | Tipo                                                                                    | Motivo                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Le regole salvate (`rule_list`) vengono eseguite sotto una fase che blocca (non un filtro), diversa dalla regola IP e da una fase che può consentire (la riga successiva)          | errore                                                                                  | Un indirizzo consentito con `AllowIp` può comunque essere bloccato.                         |
| Una fase che può consentire, diversa dalla regola IP, viene eseguita sopra le regole salvate                                                                                       | errore per i crawler attendibili, avviso per un componente o una fase dell'applicazione | Chi viene lasciato passare salta i ban manuali e temporanei.                                |
| La regola IP (`ip`) viene eseguita sotto una fase che blocca, diversa dalle regole salvate                                                                                         | errore                                                                                  | La sua lista dei consentiti non vince più.                                                  |
| Le regole salvate vengono eseguite sopra la regola IP                                                                                                                              | avviso                                                                                  | Un ban vince sulla lista degli IP consentiti.                                               |
| Un componente o una fase dell'applicazione che può consentire viene eseguita sopra la regola IP                                                                                    | avviso                                                                                  | Chi viene lasciato passare salta la lista degli IP negati.                                  |
| Una fase che blocca (non un filtro) e non può consentire, diversa dalla regola IP, dalle regole salvate e da una fase che richiede ban, viene eseguita sopra i crawler attendibili | avviso                                                                                  | Un vero motore di ricerca corrispondente viene bloccato prima di essere verificato.         |
| Una fase che richiede ban (l'honeypot, le sonde degli scanner) viene eseguita sopra una fase che può consentire, diversa dalla regola IP e dalle regole salvate                    | avviso                                                                                  | Chiunque quella fase lascerebbe passare, come un crawler attendibile, viene invece bannato. |
| Il limite online viene eseguito senza il filtro di frequenza sopra di esso                                                                                                         | avviso                                                                                  | Un bot che scarta il cookie occupa un posto a ogni richiesta.                               |
| Le regole salvate sono disattivate mentre i ban temporanei sono attivi                                                                                                             | avviso                                                                                  | I ban vengono salvati ma nulla agisce su di essi.                                           |

Mantieni quindi l'[honeypot](honeypot.md#where-it-sits-in-the-order) e le
[sonde degli scanner](scanner-probes.md#hits-that-do-not-ban) sotto la
regola IP, le regole salvate e i crawler attendibili, come nell'ordine con
cui Shieldon viene distribuito. `orderProblemNeedsConfirmation(problem)`
indica i rilievi che allentano il firewall (tutte le fasi disattivate, le
regole salvate disattivate mentre i ban temporanei sono attivi, un
componente o una fase dell'applicazione che può consentire collocati sopra
le regole salvate o la regola IP), così una tua schermata di
amministrazione può richiedere nuovamente la password prima di salvare un
ordine del genere.

## Componenti creati a partire da dati {#components-built-from-data}

Un componente è una fase costruita a partire da dati anziché da codice: un
nome, a cosa serve, da una a 20 condizioni e se una richiesta debba
soddisfarle tutte o almeno una, per poi consentirla, negarla o sfidarla.
Una condizione legge il percorso, il metodo, un header (è presente, è
uguale a, contiene), lo user agent (contiene, è uguale a) o l'indirizzo (in
un intervallo IPv4 o IPv6), e può essere negata. Conservali in un tuo store
(la struttura è quella della tabella `shieldon_components` del pacchetto
PHP) ed esegui ciascuno come `ComponentStage`:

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

`Component.fromArray()` lancia `InvalidComponentError` indicando il campo
errato (`conditions.2.value`) quando i dati non sono validi, così una riga
modificata a mano non diventa mai silenziosamente una regola più debole.
Una richiesta bloccata da un componente riceve la motivazione
`custom_rule`, con il nome del componente come dettaglio.

### Come viene confrontato un percorso {#how-a-path-is-matched}

- Il percorso di una richiesta viene letto in due modi, entrambi
  decodificati una volta: come lo confronta un router
  (`visitor.routerPath`: rimossa l'eventuale `/` finale, mentre `//`
  iniziali, `.`, `..` e una `/` codificata restano) e risolto
  (`visitor.normalizedPath`, con questi elementi collassati). Così
  `/%61dmin` e `/admin/` risultano `/admin` in entrambi i casi, mentre
  `/x/../admin`, `//admin` e `/admin%2F` sono altre rotte per un router e
  `/admin` una volta risolti. «Starts with» non conta mai un segmento vuoto
  come sottostante al percorso, quindi `/webhooks//x` non rientra in
  `/webhooks`.
- Un componente che nega o sfida corrisponde quando le sue condizioni
  valgono su almeno una delle due letture, così `/x/../admin` viene
  comunque bloccato da un componente che nega `/admin`; uno che consente corrisponde
  solo quando valgono su entrambe, così `/x/../webhooks` o
  `/webhooks/../admin` non possono sfruttare un'autorizzazione scritta per
  `/webhooks`. Una condizione negata sul percorso segue la stessa regola:
  un componente che nega «POST e non `/api`» blocca `POST /login/../api`.
- Il percorso di una condizione viene scritto in forma risolta (sequenze
  di escape `%`, `//`, `.`, `..` e una `/` finale vengono rifiutati).
- «Is» confronta l'intero percorso; «starts with» si ferma a un segmento,
  quindi `/webhooks` corrisponde a `/webhooks` e `/webhooks/github` ma non
  a `/webhooksevil`; in un pattern `*` indica qualsiasi sequenza di
  caratteri, incluso `/`.
- Un metodo `GET` corrisponde anche a `HEAD`.

Non ci sono espressioni regolari, quindi una condizione non può essere resa
lenta; un pattern contiene al massimo 8 `*`. I componenti non possono
leggere la query string né il corpo della richiesta (un `Visitor` non
contiene nessuno dei due). Per qualsiasi cosa che una condizione non possa
esprimere, scrivi una [tua fase personalizzata](extending.md#your-own-stage).

## Provare una richiesta {#try-a-request}

`PipelineTrial` esegue una richiesta di esempio attraverso un layout e
indica quale fase deciderebbe e perché. Vengono eseguite solo le fasi
verificate in memoria (le regole IP, user agent e header, i componenti e
una fase dell'applicazione che lo dichiara): le regole salvate, i crawler
attendibili, la regola DNS inversa, l'honeypot, le sonde e i filtri vengono
saltati, quindi una prova non conta, non salva e non esegue alcuna ricerca.
Le fornisci una funzione che costruisce la fase di una voce:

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

`result.steps` elenca ogni fase con il suo esito: `passed`, `decided`,
`skipped`, `off` o `not_reached`.

## Salvare un ordine {#storing-an-order}

Per permettere a un amministratore di cambiare l'ordine senza un deploy,
salvalo come impostazioni a runtime sopra l'ordine configurato.
`ArrangePipeline` valuta il nuovo ordine e rifiuta quello che contiene un
errore (`PipelineRefusedError`, con i rilievi); altrimenti salva, tramite
`UpdateSettings`, solo ciò che differisce dalla configurazione
(`pipeline.order`, `pipeline.enabled`, `pipeline.disabled`):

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

Su ogni server, costruisci il layout passando le impostazioni salvate come
quarto argomento (`PipelineLayout.arrange(configured, builtins, components,
{ order, enabled, disabled })`) e costruisci la pipeline da
`layout.enabled()`, di nuovo ogni volta che `SettingsUpdated` segnala che
sono cambiate. Una fase disattivata non viene mai istanziata, quindi il suo
costruttore non costa nulla.

## Vedi anche {#see-also}

- [Come funziona](how-it-works.md): le fasi e i loro verdetti.
- [Estensione](extending.md): fasi personalizzate, che si descrivono al
  controllo dell'ordine.
- [Configurazione](configuration.md#run-time-settings): le impostazioni in
  cui viene salvato l'ordine.
