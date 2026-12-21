# Alertas

[Toda a documentação](README.md)

O Shieldon avisa quando bane um endereço: no Slack, no Discord ou no
Telegram, por meio do `fetch` global, sem nenhum pacote extra. Esta página
aborda como ligar os canais aos eventos do firewall, testá-los, escolher
os tipos de banimento, a proteção contra inundação, o envio de alertas
após a resposta e outros canais.

## Configurando os canais {#setting-up-the-channels}

Construa os canais a partir da sua configuração e passe os listeners
deles ao `EventDispatcher` usado pelo `Firewall` e pelas ações:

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

- Mantenha as URLs de webhook e o token do bot na sua configuração: eles
  são segredos. Os remetentes os guardam em um `Secret`, então eles nunca
  aparecem no que os remetentes lançam ou reportam, nem em um
  `console.log()` deles, nem em `JSON.stringify()`, que os recusa.
- `AlertChannels.fromSettings()` deixa de fora um canal cujas
  configurações estejam malformadas e o reporta (na saída de erro padrão,
  ou no seu terceiro argumento, um callback `report`); os demais canais e
  a requisição seguem normalmente. `AlertComposer`, `AlertThrottle` e
  `SendBanAlerts` lançam `InvalidAlertSettingError` para uma opção
  malformada, de propósito, para que um erro de digitação nunca seja
  substituído silenciosamente: passe constantes.

## Testando os canais {#testing-the-channels}

Envie uma mensagem de teste para cada canal:

```ts
import { AlertComposer } from 'shieldon';

const results = await channels.send(new AlertComposer().test(new Date()));

for (const [channel, failure] of results) {
  console.log(channel, failure === null ? 'delivered' : failure.message);
}
```

Ele resolve para a falha de cada canal, ou `null` quando a mensagem foi
entregue: o que o serviço respondeu ("Telegram answered with HTTP 400:
Bad Request: chat not found") ou qual configuração está malformada.

## Tipos {#kinds}

`kinds` lista os tipos de banimento que enviam um alerta, como valores de
`AlertKind`:

| Tipo            | Quando                                                                                                                            |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `ban_escalated` | Um banimento temporário se tornou permanente ([escalada](how-it-works.md#bans)).                                                  |
| `temporary_ban` | Um visitante desafiado foi banido por um tempo; frequente em um site movimentado.                                                 |
| `manual_ban`    | Um administrador baniu um endereço (`BanIp`).                                                                                     |
| `honeypot_ban`  | Um cliente requisitou uma [URL chamariz](honeypot.md) e foi banido.                                                               |
| `probe_ban`     | Um cliente insistiu em sondar [caminhos que scanners tentam](scanner-probes.md) e foi banido; frequente em qualquer site público. |
| `stage_ban`     | Um [estágio próprio](extending.md#asking-for-a-ban) negou um visitante e pediu um banimento.                                      |

O padrão é apenas `ban_escalated`: banimentos permanentes, como no
Shieldon 2.x.

## Como os alertas são enviados {#how-alerts-are-sent}

- **Durante a requisição, a menos que você os adie.** Os alertas de um
  banimento são enviados pelo listener, enquanto a requisição que causou o
  banimento aguarda. Com o throttle, um banimento envia no máximo duas
  mensagens por canal (o resumo das janelas anteriores e, depois, o seu
  próprio alerta), então essa requisição aguarda, no pior caso, cerca de
  2 x canais x o tempo limite. Envie os alertas após a resposta
  ([abaixo](#sending-alerts-after-the-response)) para que os visitantes não
  esperem nada.
- **Proteção contra inundação.** Um alerta de cada tipo por janela, de 10
  minutos por padrão. Os banimentos seguintes são contados e, ao fim da
  janela, um resumo informa quantos houve ("example.com: 37 more temporary
  bans during this period"). O resumo sai junto com o primeiro alerta de
  uma janela posterior e é descartado se nenhum ocorrer dentro do
  `lookback` (seis janelas, uma hora por padrão). Para enviá-lo mesmo
  quando nenhum banimento se segue, chame `alerts.flush()` a partir de um
  job agendado pelo menos uma vez por janela, construído como as
  requisições o constroem (o mesmo store, `window`, `scope` e
  `kinds`). A contagem fica no `CounterStore`, portanto todo processo que
  o compartilha compartilha o limite. As janelas seguem o relógio (10:00,
  10:10, ...), e não o primeiro banimento. `SendBanAlerts.unthrottled()`
  envia todo alerta.
- **Nada é tentado novamente**, e nada é lançado na requisição: um canal
  que falha é reportado e os demais seguem.
- **Texto das mensagens.** As mensagens são texto puro, em inglês, a menos
  que você passe ao `AlertComposer` as suas próprias `messages` (por
  chave, veja `AlertComposer.MESSAGES`; chaves ausentes continuam em
  inglês), com uma regra `plural` para os resumos. `timezone` é o fuso
  horário em que os horários são escritos (UTC por padrão).

## Enviando alertas após a resposta {#sending-alerts-after-the-response}

Retenha os eventos de banimento com `DeferredAlerts` e envie os alertas
deles assim que a resposta tiver saído:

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

Crie um bot com o @BotFather, adicione-o ao grupo ou canal (ou inicie uma
conversa com ele) e use o id numérico do chat (`-100...` para grupos e
canais) ou o `@nome` de um canal público. `telegram_api_base` aponta para
o seu próprio servidor da Bot API. O Telegram não consegue impedir que uma
mensagem faça menção, então um `@username` no nome do seu site notifica
esse membro; o Discord não menciona ninguém.

## Outros canais {#other-channels}

Um `AlertSender` é um único método, `send(alert)`, que resolve quando o
alerta é entregue e rejeita quando não é. Passe o seu ao `AlertChannels`
por nome, com ou sem os canais embutidos:

```ts
import { AlertChannels, type Alert, type AlertSender } from 'shieldon';

const logChannel: AlertSender = {
  send: async (alert: Alert) => {
    console.log(alert.text());
  },
};

const mine = new AlertChannels({ log: logChannel });
```

Para qualquer outra necessidade, todo banimento dispara um evento que você
pode ouvir; veja [Eventos](how-it-works.md#events) e o exemplo do
[fail2ban](fail2ban.md).

## Veja também {#see-also}

- [Executando em vários servidores](several-servers.md): o store de
  contadores compartilhado.
- [Configuração](configuration.md#run-time-settings): os tipos de alerta
  como configuração em tempo de execução.
