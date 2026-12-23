/*
 * This port's words over the copied messages (PANEL.md, "Intended
 * differences"): the System page and the hints it shows speak of Node.js,
 * the app's options and this port, not of PHP, Laravel, .env or artisan.
 */
import type { PortMessages } from './types';

export default {
  'system.intro': 'このインストールの設定と正常に動いているかを、環境変数や設定を自分で読まずに確認できます。閲覧のみ：このページで設定は変わりません。',
  'system.healthIntro': 'ストア、設定、エッジファイアウォールのチェックです。このページを開くたびにネットワークへ接続せずに実行します。',
  'system.healthNetworkIntro': 'ストア、設定、エッジファイアウォールのチェックです。各エッジファイアウォールにリストを問い合わせました。',
  'system.envVar': '環境変数：',
  'system.storageIntro': '短期間のカウンターはカウンターストアに、ルール、ファイアウォールログ、設定はデータベースに（データベースがなければこのプロセスのメモリに）保存されます。カウンターストアを空にしてもカウンターがやり直しになるだけで、ブロックは解除されません。',
  'system.storage.settings.what': '設定ページで変更した内容。アプリが渡す静的な設定より優先されます。',
  'system.storage.hint.single_server': '1 つのプロセスで動く単一サーバーなら問題ありません。複数のプロセスやロードバランサーの背後ではそれぞれが別々に数えるため、サーバーに分散したリクエストが制限をすり抜けます。データベースサーバーか共有キャッシュを使ってください。',
  'system.storage.custom': 'Shieldon の代わりにアプリが渡した独自のストア：',
  'mcp.notInstalledHint': 'この移植版にはまだ MCP サーバーがありません。',
  'logo.configured': 'アプリのパネルオプションで設定',
  'edge.unreadable': '同期状態を読み取れません。「npx shieldon migrate」を実行してください。',
  'secret.hintConfig': 'アプリが渡す静的な設定の値で、ここには保存されていません。ここで入力した値は暗号化して保存され、二度と表示されません。',
  'system.storage.hint.uncached': 'リクエストごとに保存された設定を読みます。キャッシュはありません。動作はしますが、リクエストごとに読み込みが 1 回増えます。',
  'system.row.node': 'Node.js',
  'system.state.rest_api.not_installed': 'この移植版ではまだ使えません',
  'system.state.mcp.not_installed': 'この移植版ではまだ使えません',
  'components.how.config': '順番とオン・オフはアプリのパイプラインが決めます。ここで保存した内容はステージごとにそれより優先され、「設定ファイルに戻す」で消せます。変更は次のリクエストから反映され、エラーのある順番は保存できません。',
  'components.fromConfig': 'ここで保存するまでは、アプリのパイプラインの順番が使われます。',
  'components.resetConfirm': 'ここで保存した順番とオン・オフを消しますか？次のリクエストからアプリのパイプラインが決めるようになります。',
  'components.resetDone': '検査パイプラインは次のリクエストからアプリのパイプラインに従います。',
  'probes.intro': 'グループとそのパターンは Shieldon に同梱されています。アプリの静的設定で置き換え（probes.catalogue）や追加（probes.extra）ができます。グループのオフや、独自のパターンと例外の追加は上のオプションで設定してください。今後のリリースで増えたグループはオンになります。アプリのルートはパターンより優先されますが、シングルページアプリやすべてのパスを受けるルートはどのパスにも応答するので、実際に提供するパスは例外に入れてください。',
  'blocklist.keepBanNote': '以後 never_block は有効なリスト全体がデータベースに保存されるため、アプリの静的設定の変更はエッジファイアウォール画面で「設定ファイルの値を使う」を押すまで反映されません。',
  'ranges.manualList': '{edge} は毎週新しいアドレスでリストを公開します。下で編集してください。',
} satisfies PortMessages;
