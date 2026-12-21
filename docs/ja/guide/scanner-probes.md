# スキャナープローブ

[すべてのドキュメント](README.md)

脆弱性スキャナーはどのサイトに対しても同じパスを試行します：`/.env`、`/.git/config`、`/wp-login.php`、`/phpmyadmin/`、`/backup.sql`、`/vendor/phpunit/.../eval-stdin.php`、あるいは Web シェルのファイル名などです。`ProbeRule` ステージはこれらのリクエストを拒否し、試行を続けるクライアントを BAN します。このページでは、BAN の仕組み、パスのカタログ、グループの選択とパターンの書き方、アプリ自身のルートが常に優先される理由、そしてどのルートも応答しないリクエストをステージがどのように捕捉するかについて説明します。

## 動作 {#what-it-does}

`ProbeRule` はプローブパスへのリクエストを HTTP メソッドに関わらず理由 `scan_probe` で拒否し、`banWindow` 秒以内に `banAfter` 回（デフォルトは 10 分以内に 3 回）そのようなリクエストを行ったクライアントを `banSeconds`（1 日間。`null` で永久 BAN となり、[エッジファイアウォール](edge-firewalls.md)にもプッシュされます）のあいだ BAN します。いずれの場合も各プローブ自体は拒否されます。回数のしきい値は、古いリンクを 1 回辿ってしまっただけの人間を BAN しないためのものであり、スキャナーは通常何十回も試行します。

```ts
import { DefaultCatalogue, ProbeCatalogue, ProbeRule, RequestedBans, StaticAppRoutes } from 'shieldon';

const probes = new ProbeCatalogue(
  // The groups in the order they are tried, your own patterns first.
  { custom: ['/old-admin/'], ...DefaultCatalogue.groups([DefaultCatalogue.PHP_FILES, 'devices']) },
  // Exceptions: paths that are never probes.
  ['/blog/wp-content/'],
);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  // A ban of a day at the third probe within 10 minutes; banCrossSite: true
  // also bans what a browser requested for another site.
  new ProbeRule(probes, {
    banSeconds: 86400,
    banAfter: 3,
    banWindow: 600,
    routes: new StaticAppRoutes(['/info.php', '/admin/']),
  }),
  // ...
]);

const firewall = new Firewall(pipeline, {
  // The counter store counts the probes before the ban.
  requestedBans: new RequestedBans(rules, clock, { counters }),
  clock,
});
```

- ステージは BAN を要求するだけで、`Firewall` の `RequestedBans` がそれを保存し、渡されたカウンターストアでプローブをカウントします。`counters` がない場合は最初のプローブで BAN され、`requestedBans` がない場合は誰も BAN されません。
- カウントはカウンターストアに保持されるため、ストアが共有されていれば、複数のプロセスやサーバー間でも共有されます。
- 頻度フィルターと同様に、IPv6 クライアントはネットワーク単位（`RequestedBans` の `ipv6Prefix`、デフォルトは /64）でカウントされ、カウントに引っかかった各アドレスが BAN されます。
- この BAN は `probe_ban` として[アラート通知](alerts.md)されますが、公開サイトにとってプローブは日常的な背景ノイズであるため、アラートのデフォルトの種類には含まれていません。

## カタログ {#the-catalogue}

パスはグループに分けられており、`DefaultCatalogue.GROUPS` で管理され、パッケージのアップデートとともに更新されます：

| グループ       | 例                                                                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `dotfiles`     | 任意の階層における `.env`、`.env.*`、`.git/`、`.svn/`、`.aws/`、`.ssh/`、`.htpasswd`、`.DS_Store`、`.idea/`                                 |
| `wordpress`    | `wp-login.php`、`xmlrpc.php`、`wp-config.php*`、`wp-admin/`、`wp-includes/`、`wp-content/plugins/`（`wp-content/uploads` は対象外）         |
| `db_admin`     | 任意の階層における `phpmyadmin*/`、`adminer*.php`、およびルート直下の `/pma/`、`/adminer/`                                                  |
| `server_info`  | `phpinfo.php`、`info.php`、`server-status`                                                                                                  |
| `cms`          | Drupal、Joomla、Magento、TYPO3、その他の CMS のパス                                                                                         |
| `frameworks`   | `_ignition/`、`telescope/`、`horizon/`、`_debugbar/`、`vendor/phpunit/`、およびルート直下の `/actuator/`                                    |
| `config_files` | `config.json`、`config.php.bak`、`web.config`、`docker-compose.yml`、`composer.json`                                                        |
| `backups`      | `*.sql` とそのアーカイブ、`backup.zip`、`site.tar.gz`、`*.php.bak` やその他のエディターのコピー、およびルート直下の `/backup/`、`/backups/` |
| `webshells`    | `shell*.php`、`c99.php`、`wso*.php`、`alfa*.php`                                                                                            |
| `devices`      | ルーター、VPN ゲートウェイ、Exchange、Tomcat、WebLogic、Solr のパス                                                                         |
| `php_files`    | あらゆる `.php`、`.asp`、`.aspx`、`.jsp` の URL（デフォルトでオフ。これらを一切配信しないアプリ向け）                                       |

一般的な単語のみのパターン（`backups`、`adminer`、`actuator`）はルート直下からのみ一致するため、`/settings/backups` のようなパスはそのまま利用できます。

## グループとパターンの選択 {#choosing-groups-and-patterns}

- `DefaultCatalogue.groups()` は、`DefaultCatalogue.OFF` に含まれるもの（`php_files`）を除くすべてのグループです。上記の例のように、除外するグループ名を渡すこともできます。リストをコピーするのではなくこれをベースにしてください。そうすれば、アップデートのたびに、その後スキャナーが狙うようになったパスが追加されます。
- Node.js アプリは `.php` ファイルを配信しないため、`php_files` をオンにする価値がある場合も多いでしょう：`DefaultCatalogue.groups([])` はすべてのグループを含めます。
- 独自のグループは、カタログのグループの前または後ろにオブジェクトとして追加できます。グループは順番に試行され、一致した場合はそのグループ名が示されます。
- `ProbeCatalogue` の第 2 引数には例外、つまりプローブとして扱わないパスを指定します。アプリを経由せずにサイトが配信しているパスや、以前配信していたパス（WordPress から移行したサイトで `/wp-content/...` への古いリンクが残っている場合など）が該当します。

カタログがあるパスをどう判定するかは、カタログに問い合わせて確認できます：

```ts
const match = probes.find('/.env');

console.log(match?.group, match?.pattern, match?.isProbe()); // dotfiles **/.env true
```

## パターンの書き方 {#writing-a-pattern}

パターンは正規表現を使わず、カタログと同じ形式で記述します：

| パターン        | 一致するもの                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------------- |
| `/wp-login.php` | ルートからのそのパス。                                                                            |
| `/wp-admin/`    | 末尾の `/`：そのパスと、その下にあるすべてのパス。                                                |
| `/*.sql`        | `*` は 1 つのセグメント内の任意の文字列を表します。                                               |
| `**/.env`       | 先頭セグメントの `**` は任意の階層に一致します：`/.env`、`/api/.env`、`/laravel/core/.env` など。 |

大文字・小文字は区別されません。パターンには `*` と `/` 以外の文字が 3 文字以上必要で、`*` は最大 8 個までです。そのため、すべてのパスに一致するパターンは作れません。比較対象のパスには末尾のドットが残らないため、パターンのセグメントをドットで終えることはできません。条件に合わないパターンは、カタログの構築時に `InvalidProbePatternError` をスローします。

パスはデコードと正規化を行ったうえで比較されます。`\` は `/` として扱われ、各セグメントは NUL バイトで切り詰められ、末尾のドットと空白は取り除かれます。そのため、`/%2eenv`、`//.env`、`/x/../.env`、`/.ENV`、`/.env.` はすべて `/.env` になります。

## アプリのルートが常に優先される {#a-route-of-your-app-always-wins}

アプリが配信しているパスは、パターンが何であってもプローブとして扱われることはありません。`/info.php` を配信しているアプリでは、そのパスはそのまま使えます。どのパスがアプリのものかは、`routes`（`AppRoutes`）でステージに伝えます。`AppRoutes` のメソッドは `answering(visitor)` の 1 つだけで、訪問者のパスにアプリのどの部分が応答するかを返すか、`null` を返します。

- `StaticAppRoutes` は、アプリが配信するパスのリストをパターン形式（`'/info.php'`、`'/admin/'`、`'**/status.json'`）で受け取ります。
- 独自のルーターを使う場合は、ルーターの照合処理をもとに `answering()` を実装します。すぐに結果を返し（ステージはメモリ内で判定します）、決して例外をスローしてはいけません。判定できないパスはアプリのものではないとみなされます。
- キャッチオールルート（シングルページアプリケーションのフォールバックや `app.get('*')`）はすべてのパスに応答するため、カウントに含めてはいけません。そのようなルートには `null` を返してください。そうしないと、キャッチオールによってすべてのプローブが通過してしまいます。

## どのルートも応答しないプローブを捕捉する {#reaching-the-probes-no-route-answers}

![スキャナープローブがファイアウォールに到達する流れ：ミドルウェアはすべてのリクエストでルーターより前に実行されるため、どのルートも応答しないパス、キャッチオールが受け取るパス、アプリのルートが配信するパスのいずれもスキャナープローブステージに到達します。プローブは 403 で拒否されて scan_probe として記録され、10 分以内に 3 回目のプローブでクライアントが BAN されます。一方、アプリが配信するパス（AppRoutes）はアプリのハンドラーへ渡されます。](../../images/probes.svg)

ほとんどのプローブは、アプリのどのルートにも一致しません。Shieldon のミドルウェアはすべてのリクエストでルーターより前に実行されるため、それでもプローブを捕捉できます。ミドルウェアは、ルート、静的ファイル、404 ハンドラーよりも前の最初に配置してください。ファイアウォールが受け取らないリクエストは拒否できません。アプリの前段でキャッシュされたページ（CDN や、Web サーバーが配信する静的ファイル）は Node.js に到達せず、Web サーバー自身が応答するプローブも同様です。

## BAN しないヒット {#hits-that-do-not-ban}

その他の動作は[ハニーポット](honeypot.md#hits-that-do-not-ban)と同じです：

- 内部アドレスは拒否されますが、BAN されることはありません。
- 手動 BAN はそのまま維持されます。
- 検証されないまま信頼されたクローラーのユーザーエージェントを名乗るクライアントは、`crawlers` を渡した場合、最大 10 分間の BAN に留められます。
- 他サイト向けにブラウザーが送信したリクエスト（誰かのページ上の `/.env` を指す `<img>`）は拒否されますが、`banCrossSite: true` を渡さない限り BAN されません。このスイッチが何を捕捉し、何を捕捉しないかについては[他サイト向けリクエストの BAN](cross-site-bans.md) を参照してください。

このステージは IP ルール、保存済みルール、信頼されたクローラーよりも下に配置してください。自社のセキュリティスキャナーをサイトに向ける前には、あらかじめそれらを許可してください。

## 関連項目 {#see-also}

- [ハニーポット](honeypot.md)。
- [他サイト向けリクエストの BAN](cross-site-bans.md)。
- [ルールコンポーネント](rule-components.md)：順序チェック。
