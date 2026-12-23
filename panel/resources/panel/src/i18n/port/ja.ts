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
  'edgePage.proxyNone': 'なし：ファイアウォールに渡した信頼済みプロキシがクライアント IP を決めます。',
  'system.storage.hint.uncached': 'リクエストごとに保存された設定を読みます。キャッシュはありません。動作はしますが、リクエストごとに読み込みが 1 回増えます。',
  'system.row.node': 'Node.js',
  'system.state.rest_api.not_installed': 'この移植版ではまだ使えません',
  'system.state.mcp.not_installed': 'この移植版ではまだ使えません',
} satisfies PortMessages;
