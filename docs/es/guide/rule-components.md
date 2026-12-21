# Componentes de reglas

[Toda la documentación](README.md)

En el paquete de PHP, la página Componentes de reglas del panel de
administración ordena las etapas de inspección, las activa y desactiva,
evalúa cada orden antes de guardarlo, crea nuevos componentes sin código y
prueba una petición contra el pipeline. El panel no se ha portado, pero
todas las piezas que hay detrás sí. Esta página cubre los ids de las
etapas, la comprobación del orden, los componentes creados a partir de
datos, cómo probar una petición y cómo guardar un orden como ajuste en
tiempo de ejecución. Para las etapas en sí, consulta
[Cómo funciona](how-it-works.md).

## Ids de las etapas {#stage-ids}

Toda etapa que se describe a sí misma (`static describe()`, consulta
[Extensión](extending.md#describing-your-stage)) tiene un id, un tipo
(regla, filtro o personalizada), los veredictos que puede dar y lo que
cuesta en una petición (comprobación en memoria, una consulta al almacén,
escrituras de contadores o consultas DNS). Los ids integrados son `ip`,
`rule_list`, `trusted_bots`, `honeypot`, `probes`, `user_agent`, `header`,
`rdns`, `frequency`, `cookie`, `referer`, `multi_session` y
`session_limit`; el id de un componente es `component:<id>`.

```ts
import { IpRule, describeStage } from 'shieldon';

const description = IpRule.describe(); // or describeStage(stage) for a stage you built
console.log(description.id, description.kind, description.verdicts, description.cost); // ip rule [ 'allow', 'deny' ] memory
```

## La comprobación del orden {#the-order-check}

`OrderJudge` evalúa un orden y enumera lo que encuentra, cada hallazgo un
`OrderFinding` con un `problem`, la `stage` responsable y la otra etapa
implicada (`other`); `isError()` indica si es un error o una advertencia.
Evalúa el orden de tu pipeline en una prueba o al arrancar. Un
`PipelineLayout` contiene las etapas en orden, cada una activada o
desactivada:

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

Algunas reglas se aplican a cualquier etapa, a partir de lo que ella
declara que hace:

| Hallazgo                                                                                               | Tipo                                                                                                   | Por qué                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Una etapa que puede permitir se ejecuta debajo de un filtro                                            | error para las etapas propias de Shieldon, advertencia para un componente o una etapa de la aplicación | El visitante que deja pasar ya ha sido contado, y puede que desafiado, antes. Un componente puede hacerlo a propósito (contar a todos y luego dejar pasar una API sin la comprobación de la cookie). |
| Una etapa que deniega o desafía (no un filtro, y que no puede permitir) se ejecuta debajo de un filtro | advertencia                                                                                            | La petición se cuenta primero, y el filtro puede desafiarla o bloquearla en su lugar.                                                                                                                |
| Una consulta DNS que no puede permitir se ejecuta antes de una etapa más barata que deniega            | advertencia                                                                                            | La petición que la etapa barata denegaría cuesta una consulta.                                                                                                                                       |
| Todas las etapas están desactivadas                                                                    | advertencia                                                                                            | Se deja pasar cada petición.                                                                                                                                                                         |

Otras protegen lo que un administrador espera de las etapas propias de
Shieldon, según su id:

| Hallazgo                                                                                                                                                                                           | Tipo                                                                                                  | Por qué                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Las reglas almacenadas (`rule_list`) se ejecutan debajo de una etapa que bloquea (no un filtro), distinta de la regla de IP y de una etapa que puede permitir (la fila siguiente)                  | error                                                                                                 | Una dirección permitida con `AllowIp` todavía puede ser bloqueada.                            |
| Una etapa que puede permitir, distinta de la regla de IP, se ejecuta encima de las reglas almacenadas                                                                                              | error para los rastreadores de confianza, advertencia para un componente o una etapa de la aplicación | Quien entra gracias a ella se salta los bloqueos manuales y temporales.                       |
| La regla de IP (`ip`) se ejecuta debajo de una etapa que bloquea, distinta de las reglas almacenadas                                                                                               | error                                                                                                 | Su lista de permitidos deja de prevalecer.                                                    |
| Las reglas almacenadas se ejecutan encima de la regla de IP                                                                                                                                        | advertencia                                                                                           | Un bloqueo prevalece sobre la lista de permitidos de la regla de IP.                          |
| Un componente o una etapa de la aplicación que puede permitir se ejecuta encima de la regla de IP                                                                                                  | advertencia                                                                                           | Quien entra gracias a ella se salta la lista de denegados de la regla de IP.                  |
| Una etapa que bloquea (no un filtro) y no puede permitir, distinta de la regla de IP, las reglas almacenadas y una etapa que solicita bloqueos, se ejecuta encima de los rastreadores de confianza | advertencia                                                                                           | Un buscador real que coincida con ella queda bloqueado antes de ser verificado.               |
| Una etapa que solicita bloqueos (el honeypot, las sondas de escáneres) se ejecuta encima de una etapa que puede permitir, distinta de la regla de IP y de las reglas almacenadas                   | advertencia                                                                                           | A quien esa etapa dejaría entrar, como un rastreador de confianza, se le bloquea en su lugar. |
| El límite de usuarios en línea se ejecuta sin el filtro de frecuencia encima                                                                                                                       | advertencia                                                                                           | Un bot que descarta su cookie ocupa una plaza en cada petición.                               |
| Las reglas almacenadas están desactivadas mientras los bloqueos temporales están activados                                                                                                         | advertencia                                                                                           | Los bloqueos se guardan y nada actúa sobre ellos.                                             |

Así que mantén el [honeypot](honeypot.md#where-it-sits-in-the-order) y las
[sondas de escáneres](scanner-probes.md#hits-that-do-not-ban) debajo de la
regla de IP, las reglas almacenadas y los rastreadores de confianza, como
en el orden con el que se distribuye Shieldon.
`orderProblemNeedsConfirmation(problem)` identifica los hallazgos que
relajan el firewall (todas las etapas desactivadas, las reglas almacenadas
desactivadas mientras los bloqueos temporales están activados, un
componente o una etapa de la aplicación que puede permitir colocado encima
de las reglas almacenadas o de la regla de IP), para que una pantalla de
administración propia pida de nuevo la contraseña antes de guardar un
orden así.

## Componentes creados a partir de datos {#components-built-from-data}

Un componente es una etapa creada a partir de datos en lugar de código: un
nombre, para qué sirve, de una a 20 condiciones, y si una petición debe
cumplirlas todas o alguna, para luego permitirla, denegarla o desafiarla.
Una condición lee la ruta, el método, una cabecera (se envía, es igual a,
contiene), el agente de usuario (contiene, es igual a) o la dirección (en
un rango IPv4 o IPv6), y puede negarse. Guárdalos en un almacén propio (la
estructura es la de la tabla `shieldon_components` del paquete de PHP) y
ejecuta cada uno como un `ComponentStage`:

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

`Component.fromArray()` lanza `InvalidComponentError` indicando el campo
erróneo (`conditions.2.value`) cuando los datos no encajan, de modo que una
fila editada a mano nunca se convierte silenciosamente en una regla más
débil. Una petición que bloquea un componente recibe el motivo
`custom_rule`, con el nombre del componente como detalle.

### Cómo se compara una ruta {#how-a-path-is-matched}

- La ruta de una petición se lee de dos formas, ambas decodificadas una
  vez: tal como la compara un router (`visitor.routerPath`: sin la `/`
  final, conservando un `//` inicial, `.`, `..` y una `/` codificada), y
  resuelta (`visitor.normalizedPath`, con todo ello colapsado). Así,
  `/%61dmin` y `/admin/` son `/admin` de cualquier forma, mientras que
  `/x/../admin`, `//admin` y `/admin%2F` son otras rutas para un router y
  `/admin` una vez resueltas. "Empieza por" nunca cuenta un segmento vacío
  como parte de la ruta, así que `/webhooks//x` no está bajo `/webhooks`.
- Un componente que deniega o desafía coincide cuando sus condiciones se
  cumplen en cualquiera de las dos lecturas, así que `/x/../admin` sigue
  bloqueado por una denegación sobre `/admin`; uno que permite solo
  coincide cuando se cumplen en ambas, así que `/x/../webhooks` o
  `/webhooks/../admin` no pueden aprovechar un permiso escrito para
  `/webhooks`. Una condición de ruta negada sigue la misma regla: una
  denegación sobre "POST y no `/api`" bloquea `POST /login/../api`.
- La ruta de una condición se escribe resuelta (se rechazan los escapes
  `%`, `//`, `.`, `..` y una `/` final).
- "Es igual a" compara la ruta completa; "empieza por" se detiene en un
  segmento, así que `/webhooks` coincide con `/webhooks` y
  `/webhooks/github` pero no con `/webhooksevil`; el `*` de un patrón
  representa cualquier secuencia de caracteres, `/` incluida.
- Un método `GET` también coincide con `HEAD`.

No hay expresiones regulares, así que no se puede hacer lenta una
condición; un patrón admite como máximo 8 `*`. Los componentes no pueden
leer la cadena de consulta ni el cuerpo (un `Visitor` no guarda ninguno de
los dos). Para lo que una condición no pueda expresar, escribe una
[etapa propia](extending.md#your-own-stage).

## Probar una petición {#try-a-request}

`PipelineTrial` pasa una petición de ejemplo por una disposición e indica
qué etapa la decidiría y por qué. Solo se ejecutan las etapas que se
comprueban en memoria (las reglas de IP, de agente de usuario y de
cabeceras, los componentes, y una etapa de la aplicación que así lo
declare): se omiten las reglas almacenadas, los rastreadores de confianza,
la regla de DNS inverso, el honeypot, las sondas y los filtros, de modo que
una prueba no cuenta, no guarda ni consulta nada. Le pasas una función que
crea la etapa de una entrada:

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

`result.steps` enumera cada etapa con su resultado: `passed`, `decided`,
`skipped`, `off` o `not_reached`.

## Guardar un orden {#storing-an-order}

Para que un administrador pueda cambiar el orden sin un despliegue,
guárdalo como ajustes en tiempo de ejecución sobre el orden configurado.
`ArrangePipeline` evalúa el nuevo orden y rechaza uno con un error
(`PipelineRefusedError`, con los hallazgos); en caso contrario, guarda solo
lo que difiere de la configuración (`pipeline.order`, `pipeline.enabled`,
`pipeline.disabled`) a través de `UpdateSettings`:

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

En cada servidor, crea la disposición con los ajustes guardados como
cuarto argumento (`PipelineLayout.arrange(configured, builtins, components,
{ order, enabled, disabled })`) y crea el pipeline a partir de
`layout.enabled()`, de nuevo cada vez que `SettingsUpdated` indique que han
cambiado. Una etapa desactivada nunca se crea, así que su constructor no
cuesta nada.

## Consulta también {#see-also}

- [Cómo funciona](how-it-works.md): las etapas y sus veredictos.
- [Extensión](extending.md): etapas propias, que se describen a sí mismas
  ante la comprobación del orden.
- [Configuración](configuration.md#run-time-settings): los ajustes en los
  que se guarda el orden.
