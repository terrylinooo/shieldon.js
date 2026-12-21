# Alertas

[Toda la documentación](README.md)

Shieldon te avisa cuando bloquea una dirección: en Slack, en Discord o en
Telegram, a través del `fetch` global, sin ningún paquete adicional. Esta
página cubre cómo conectar los canales a los eventos del firewall, cómo
probarlos, la elección de los tipos de bloqueo, la protección contra
inundaciones, el envío de alertas después de la respuesta y otros canales.

## Configurar los canales {#setting-up-the-channels}

Construye los canales a partir de tu configuración y pasa sus
listeners al `EventDispatcher` que usan el `Firewall` y las acciones:

<!-- test/plain-node-alerts.test.ts runs this wiring. -->

```ts
import {
  AlertChannels,
  AlertComposer,
  AlertKind,
  AlertThrottle,
  BanIp,
  EventDispatcher,
  FetchWebhookPoster,
  SendBanAlerts,
  VisitorBlocked,
  listen,
} from 'shieldon';

// A short timeout: the request that caused the ban waits for the channels.
const poster = new FetchWebhookPoster({ timeout: 3000 });

// Only the channels you configured: an empty or missing setting leaves its
// channel out. A malformed one (a token with a typo) costs its own channel,
// reported, not the request. Telegram needs both its token and the chat id.
const channels = AlertChannels.fromSettings(poster, {
  slack_webhook_url: process.env['SHIELDON_SLACK_WEBHOOK_URL'] ?? null,
  discord_webhook_url: process.env['SHIELDON_DISCORD_WEBHOOK_URL'] ?? null,
  telegram_bot_token: process.env['SHIELDON_TELEGRAM_BOT_TOKEN'] ?? null,
  telegram_chat_id: process.env['SHIELDON_TELEGRAM_CHAT_ID'] ?? null,
});

const alerts = SendBanAlerts.throttled(
  channels,
  // One alert per kind every 10 minutes, then "N more bans during this period".
  new AlertThrottle(counters, clock, { window: 600 }),
  {
    writer: new AlertComposer({ site: 'example.com', timezone: 'Asia/Taipei' }),
    kinds: [AlertKind.BanEscalated, AlertKind.TemporaryBan, AlertKind.ManualBan],
  },
);

// The alerts' listeners and your own, such as a log of blocked visitors.
const events = new EventDispatcher(alerts.listeners(), [
  listen(VisitorBlocked, (event) => {
    console.log(`Shieldon blocked ${event.visitor.ip}`);
  }),
]);

const firewall = new Firewall(pipeline, { events, temporaryBans: new TemporaryBans(rules, clock, 3600), clock });
const ban = new BanIp(rules, clock, events); // manual bans alert too
```

- Guarda las URL de los webhooks y el token del bot en tu configuración:
  son secretos. Los emisores los guardan en un `Secret`, de modo que nunca
  aparecen en lo que los emisores lanzan o notifican, ni en un
  `console.log()` de ellos, ni en `JSON.stringify()`, que se niega a
  serializarlos.
- `AlertChannels.fromSettings()` deja fuera un canal cuyos ajustes estén
  mal formados y lo notifica (en la salida de error estándar, o a su tercer
  argumento, un callback `report`); los demás canales y la petición siguen
  adelante. `AlertComposer`, `AlertThrottle` y `SendBanAlerts` lanzan
  `InvalidAlertSettingError` ante una opción mal formada, a propósito, para
  que una errata nunca se sustituya en silencio: pasa constantes.

## Probar los canales {#testing-the-channels}

Envía un mensaje de prueba a cada canal:

```ts
import { AlertComposer } from 'shieldon';

const results = await channels.send(new AlertComposer().test(new Date()));

for (const [channel, failure] of results) {
  console.log(channel, failure === null ? 'delivered' : failure.message);
}
```

Se resuelve con el fallo de cada canal, o `null` cuando el mensaje se
entregó: lo que respondió el servicio («Telegram answered with HTTP 400:
Bad Request: chat not found») o qué ajuste está mal formado.

## Tipos {#kinds}

`kinds` enumera los tipos de bloqueo que envían una alerta, como valores
de `AlertKind`:

| Tipo            | Cuándo                                                                                                                                  |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `ban_escalated` | Un bloqueo temporal pasó a ser permanente ([escalado](how-it-works.md#bans)).                                                           |
| `temporary_ban` | Un visitante desafiado fue bloqueado durante un tiempo; frecuente en un sitio con mucho tráfico.                                        |
| `manual_ban`    | Un administrador bloqueó una dirección (`BanIp`).                                                                                       |
| `honeypot_ban`  | Un cliente solicitó una [URL señuelo](honeypot.md) y fue bloqueado.                                                                     |
| `probe_ban`     | Un cliente siguió sondeando [rutas que prueban los escáneres](scanner-probes.md) y fue bloqueado; frecuente en cualquier sitio público. |
| `stage_ban`     | Una [etapa propia](extending.md#asking-for-a-ban) denegó el acceso a un visitante y solicitó un bloqueo.                                |

El valor por defecto es solo `ban_escalated`: los bloqueos permanentes,
como en Shieldon 2.x.

## Cómo se envían las alertas {#how-alerts-are-sent}

- **Durante la petición, salvo que las aplaces.** Las alertas de un
  bloqueo las envía el listener, mientras la petición que causó el bloqueo
  espera. Con el limitador, un bloqueo envía como máximo dos mensajes por
  canal (el resumen de ventanas anteriores y después su propia alerta),
  así que esa petición espera, en el peor caso, unas 2 × canales × el
  tiempo de espera. Envía en su lugar las alertas después de la respuesta
  ([más abajo](#sending-alerts-after-the-response)) para que los
  visitantes no tengan que esperar en absoluto.
- **Protección contra inundaciones.** Una alerta de cada tipo por ventana,
  10 minutos por defecto. Los bloqueos posteriores se cuentan y, cuando
  termina la ventana, un resumen indica cuántos hubo («example.com: 37 more
  temporary bans during this period»). El resumen sale con la primera
  alerta de una ventana posterior y se descarta si no llega ninguna dentro
  del `lookback` (seis ventanas, una hora por defecto). Para enviarlo
  aunque no siga ningún bloqueo, llama a `alerts.flush()` desde una tarea
  programada al menos una vez por ventana, con un `alerts` construido igual
  que el de las peticiones (el mismo almacén, `window`, `scope` y `kinds`). El recuento
  vive en el `CounterStore`, así que todos los procesos que lo comparten
  comparten el límite. Las ventanas siguen el reloj (10:00, 10:10, ...),
  no el primer bloqueo. `SendBanAlerts.unthrottled()` envía todas las
  alertas.
- **No se reintenta nada**, y no se lanza nada dentro de la petición: un
  canal que falla se notifica y los demás continúan.
- **Redacción.** Los mensajes son texto plano, en inglés salvo que des a
  `AlertComposer` tus propios `messages` (por clave, consulta
  `AlertComposer.MESSAGES`; las claves que falten quedan en inglés), con
  una regla `plural` para los resúmenes. `timezone` es la zona horaria en
  la que se escriben las horas (UTC por defecto).

## Enviar alertas después de la respuesta {#sending-alerts-after-the-response}

Retén los eventos de bloqueo con `DeferredAlerts` y envía sus alertas una
vez que la respuesta haya salido:

```ts
import { DeferredAlerts } from 'shieldon';

const deferred = new DeferredAlerts(alerts);
const events = new EventDispatcher(deferred.listeners());

// In your listener, or in a middleware of your own:
res.on('finish', () => {
  void deferred.send();
});
```

## Telegram {#telegram}

Crea un bot con @BotFather, añádelo al grupo o canal (o inicia un chat con
él) y usa el id numérico del chat (`-100...` para grupos y canales) o el
`@name` de un canal público. `telegram_api_base` apunta a tu propio
servidor de Bot API. Telegram no puede evitar que un mensaje mencione a
alguien, así que un `@username` en el nombre de tu sitio notifica a ese
miembro; Discord no menciona a nadie.

## Otros canales {#other-channels}

Un `AlertSender` consta de un único método, `send(alert)`, que se resuelve
cuando la alerta se entrega y se rechaza cuando no. Pasa el tuyo a
`AlertChannels` por nombre, con o sin los incorporados:

```ts
import { AlertChannels, type Alert, type AlertSender } from 'shieldon';

const logChannel: AlertSender = {
  send: async (alert: Alert) => {
    console.log(alert.text());
  },
};

const mine = new AlertChannels({ log: logChannel });
```

Para cualquier otra cosa, cada bloqueo despacha un evento que puedes
escuchar; consulta [Eventos](how-it-works.md#events) y el ejemplo de
[fail2ban](fail2ban.md).

## Consulta también {#see-also}

- [Ejecución en varios servidores](several-servers.md): el almacén de
  contadores compartido.
- [Configuración](configuration.md#run-time-settings): los tipos de alerta
  como ajuste en tiempo de ejecución.
