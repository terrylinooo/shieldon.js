# アラート

[すべてのドキュメント](README.md)

Shieldon は、IP アドレスを BAN した際に Slack、Discord、または Telegram で通知できます。送信にはグローバルな `fetch` を使用し、追加パッケージは不要です。このページでは、ファイアウォールのイベントへのチャンネルの接続、テスト送信、通知する BAN の種類の選択、フラッド保護、レスポンス後のアラート送信、およびその他のチャンネルについて説明します。

## チャンネルの設定 {#setting-up-the-channels}

設定からチャンネルを構築し、そのリスナーを `Firewall` とアクションが使用する `EventDispatcher` に渡します：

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

- Webhook の URL とボットトークンはシークレットなので、設定に保管してください。送信クラスはこれらを `Secret` に保持するため、送信クラスがスローしたり報告したりする内容にも、`console.log()` での出力にも現れません。`JSON.stringify()` はこれらのシリアライズを拒否します。
- `AlertChannels.fromSettings()` は、設定が不正なチャンネルを除外して報告します（標準エラー出力、または第 3 引数の `report` コールバックへ）。他のチャンネルとリクエストはそのまま処理を続けます。`AlertComposer`、`AlertThrottle`、`SendBanAlerts` は、不正なオプションに対して意図的に `InvalidAlertSettingError` をスローします。これにより、タイプミスが黙って別の値に置き換えられることはありません。定数を渡してください。

## チャンネルのテスト {#testing-the-channels}

すべてのチャンネルにテストメッセージを送信します：

```ts
import { AlertComposer } from 'shieldon';

const results = await channels.send(new AlertComposer().test(new Date()));

for (const [channel, failure] of results) {
  console.log(channel, failure === null ? 'delivered' : failure.message);
}
```

結果は各チャンネルの失敗内容、またはメッセージが届いた場合は `null` になります。失敗内容は、サービスからの応答（「Telegram answered with HTTP 400: Bad Request: chat not found」など）か、どの設定が不正かを示します。

## 種類 {#kinds}

`kinds` には、アラートを送信する BAN の種類を `AlertKind` の値で列挙します：

| 種類            | 発生するタイミング                                                                                                   |
| --------------- | -------------------------------------------------------------------------------------------------------------------- |
| `ban_escalated` | 一時的な BAN が永久 BAN になったとき（[エスカレーション](how-it-works.md#bans)）。                                   |
| `temporary_ban` | チャレンジを受けた訪問者が一定期間 BAN されたとき。アクセスの多いサイトでは頻繁に発生します。                        |
| `manual_ban`    | 管理者がアドレスを BAN したとき（`BanIp`）。                                                                         |
| `honeypot_ban`  | クライアントが[おとり URL](honeypot.md) にリクエストして BAN されたとき。                                            |
| `probe_ban`     | クライアントが[スキャナーが試すパス](scanner-probes.md)を探り続けて BAN されたとき。公開サイトでは頻繁に発生します。 |
| `stage_ban`     | [独自のステージ](extending.md#asking-for-a-ban)が訪問者を拒否し、BAN を要求したとき。                                |

デフォルトは `ban_escalated` のみで、Shieldon 2.x と同じく永久 BAN だけが通知されます。

## アラート送信の仕組み {#how-alerts-are-sent}

- **遅延させない限り、リクエスト中に送信されます。** BAN のアラートはリスナーによって送信され、その間 BAN の原因となったリクエストは待たされます。スロットルを使う場合、1 件の BAN で送信されるメッセージはチャンネルごとに最大 2 通（以前のウィンドウの要約と、その BAN 自身のアラート）なので、そのリクエストが待つ時間は最悪でも約 2 × チャンネル数 × タイムアウトです。訪問者をまったく待たせたくない場合は、代わりにレスポンスの後でアラートを送信してください（[後述](#sending-alerts-after-the-response)）。
- **フラッド保護。** 各種類につき、1 つのウィンドウ（デフォルトでは 10 分）で送られるアラートは 1 件のみです。それ以降の BAN は数えられ、ウィンドウが終わると、その件数を伝える要約が 1 件送られます（「example.com: 37 more temporary bans during this period」）。要約は後のウィンドウの最初のアラートと一緒に送信され、`lookback`（6 ウィンドウ、デフォルトでは 1 時間）以内にアラートが発生しなければ破棄されます。後続の BAN がなくても要約を送りたい場合は、スケジュールされたジョブからウィンドウごとに少なくとも 1 回 `alerts.flush()` を呼び出してください。その際は、リクエスト側と同じ構成（同じストア、`window`、`scope`、`kinds`）で構築します。件数は `CounterStore` に保存されるため、それを共有するすべてのプロセスで上限も共有されます。ウィンドウは最初の BAN ではなく時計（10:00、10:10、……）に従って区切られます。`SendBanAlerts.unthrottled()` はすべてのアラートを送信します。
- **再試行は行われず**、リクエストに例外がスローされることもありません。失敗したチャンネルは報告され、他のチャンネルは処理を続けます。
- **文言。** メッセージはプレーンテキストで、`AlertComposer` に独自の `messages`（キーごと。`AlertComposer.MESSAGES` を参照。指定のないキーは英語のまま）を渡さない限り英語です。要約用には `plural` ルールも指定できます。`timezone` は時刻を表記するタイムゾーンです（デフォルトは UTC）。

## レスポンス後のアラート送信 {#sending-alerts-after-the-response}

`DeferredAlerts` で BAN イベントを保持し、レスポンスを返した後にそのアラートを送信します：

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

@BotFather でボットを作成してグループまたはチャンネルに追加し（あるいはボットとのチャットを開始し）、チャットの数値 ID（グループやチャンネルの場合は `-100...`）または公開チャンネルの `@name` を使用してください。`telegram_api_base` には独自の Bot API サーバーを指定できます。Telegram 側ではメッセージによるメンション通知を無効にできないため、サイト名に `@username` が含まれているとそのメンバーに通知が届きます。Discord では誰にもメンション通知は飛びません。

## その他のチャンネル {#other-channels}

`AlertSender` は `send(alert)` という 1 つのメソッドだけを持ち、アラートが届けば resolve し、届かなければ reject します。独自の送信クラスは、組み込みのチャンネルと併用するかどうかにかかわらず、名前を付けて `AlertChannels` に渡します：

```ts
import { AlertChannels, type Alert, type AlertSender } from 'shieldon';

const logChannel: AlertSender = {
  send: async (alert: Alert) => {
    console.log(alert.text());
  },
};

const mine = new AlertChannels({ log: logChannel });
```

それ以外の用途には、すべての BAN が購読可能なイベントを発行します。[イベント](how-it-works.md#events)と [fail2ban](fail2ban.md) の例を参照してください。

## 関連項目 {#see-also}

- [複数サーバーでの運用](several-servers.md)：共有カウンターストア。
- [設定](configuration.md#run-time-settings)：実行時設定としてのアラートの種類。
