# 掃描器探測

[所有文件](README.md)

弱點掃描器會在每個網站上嘗試相同的路徑：`/.env`、`/.git/config`、`/wp-login.php`、`/phpmyadmin/`、`/backup.sql`、`/vendor/phpunit/.../eval-stdin.php`，或某個 web shell 的檔名。`ProbeRule` 階段會拒絕這些請求，並封鎖持續嘗試的用戶端。本頁說明封鎖機制、路徑目錄、如何選擇群組與撰寫匹配樣式、為什麼您自己的路由永遠優先，以及這個階段如何看到沒有任何路由回應的請求。

## 運作方式 {#what-it-does}

`ProbeRule` 會拒絕對探測路徑發出的請求（不論使用何種方法），原因為 `scan_probe`；當用戶端在 `banWindow` 秒內發出 `banAfter` 次這類請求時（預設為 10 分鐘內 3 次），就會將其封鎖 `banSeconds` 秒（一天；設為 `null` 則為永久封鎖，並同步推送至[邊緣防火牆](edge-firewalls.md)）。不論是否封鎖，每次探測都會被拒絕：計數只是為了放過點到一個過時連結的真人，掃描器則會嘗試數十個路徑。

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

- 這個階段負責要求封鎖；由 `Firewall` 的 `RequestedBans` 儲存封鎖，並在您提供的計數器儲存區中計算探測次數。沒有 `counters` 時，第一次探測就會觸發封鎖；沒有 `requestedBans` 時則不會封鎖任何人。
- 計數保存在計數器儲存區中，因此只要儲存區是共用的，您的各個行程與伺服器就會共用這個計數。
- 和頻率過濾器一樣，IPv6 用戶端會依其網段計數（`RequestedBans` 的 `ipv6Prefix`，預設為 /64）；計數所涵蓋的每個位址都會被封鎖。
- 該次封鎖會以 `probe_ban` 發出[警報](alerts.md)，但它不在警報的預設類型之中，因為探測是任何公開網站的背景雜訊。

## 目錄清單 {#the-catalogue}

路徑依群組區分，保存在 `DefaultCatalogue.GROUPS` 中，並隨套件更新：

| 群組           | 範例                                                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `dotfiles`     | `.env`、`.env.*`、`.git/`、`.svn/`、`.aws/`、`.ssh/`、`.htpasswd`、`.DS_Store`、`.idea/`，位於任何深度                          |
| `wordpress`    | `wp-login.php`、`xmlrpc.php`、`wp-config.php*`、`wp-admin/`、`wp-includes/`、`wp-content/plugins/`（不含 `wp-content/uploads`） |
| `db_admin`     | 任何深度的 `phpmyadmin*/`、`adminer*.php`；從根目錄起的 `/pma/`、`/adminer/`                                                    |
| `server_info`  | `phpinfo.php`、`info.php`、`server-status`                                                                                      |
| `cms`          | Drupal、Joomla、Magento、TYPO3 與其他 CMS 的路徑                                                                                |
| `frameworks`   | `_ignition/`、`telescope/`、`horizon/`、`_debugbar/`、`vendor/phpunit/`；從根目錄起的 `/actuator/`                              |
| `config_files` | `config.json`、`config.php.bak`、`web.config`、`docker-compose.yml`、`composer.json`                                            |
| `backups`      | `*.sql` 及其壓縮檔、`backup.zip`、`site.tar.gz`、`*.php.bak` 與其他編輯器副本；從根目錄起的 `/backup/`、`/backups/`             |
| `webshells`    | `shell*.php`、`c99.php`、`wso*.php`、`alfa*.php`                                                                                |
| `devices`      | 路由器、VPN 閘道、Exchange、Tomcat、WebLogic 與 Solr 的路徑                                                                     |
| `php_files`    | 任何 `.php`、`.asp`、`.aspx` 或 `.jsp` 的 URL；預設關閉，適用於完全不提供這類檔案的應用程式                                     |

一般單字的匹配樣式（`backups`、`adminer`、`actuator`）只會從根目錄起比對，因此 `/settings/backups` 仍屬於您的應用程式。

## 選擇群組與匹配樣式 {#choosing-groups-and-patterns}

- `DefaultCatalogue.groups()` 包含除了 `DefaultCatalogue.OFF`（`php_files`）以外的所有群組。也可以像上例一樣，改為傳入要排除的群組名稱。請以它為基礎建構，而不要複製清單，這樣更新套件時就能帶入掃描器之後開始嘗試的路徑。
- Node.js 應用程式不會提供 `.php` 檔案，因此通常值得開啟 `php_files`：`DefaultCatalogue.groups([])` 會保留所有群組。
- 您可以在物件中加入自己的群組，放在目錄的群組之前或之後皆可：群組會依序嘗試，比對成功時會標示所屬的群組。
- `ProbeCatalogue` 的第二個參數列出例外：永遠不算探測的路徑，例如您的網站不經由應用程式就直接提供的路徑，或以前曾經提供的路徑（從 WordPress 搬家的網站，仍會有指向 `/wp-content/...` 的舊連結）。

想知道目錄對某個路徑的判斷，直接詢問它即可：

```ts
const match = probes.find('/.env');

console.log(match?.group, match?.pattern, match?.isProbe()); // dotfiles **/.env true
```

## 撰寫匹配樣式 {#writing-a-pattern}

匹配樣式的寫法與目錄中的相同，不使用正規表示式：

| 匹配樣式        | 比對對象                                                                                  |
| --------------- | ----------------------------------------------------------------------------------------- |
| `/wp-login.php` | 從根目錄起的該路徑。                                                                      |
| `/wp-admin/`    | 結尾為 `/`：該路徑及其下所有路徑。                                                        |
| `/*.sql`        | `*` 代表單一區段內的任意字元。                                                            |
| `**/.env`       | 第一個區段為 `**` 時可比對任何深度：`/.env`、`/api/.env` 與 `/laravel/core/.env` 皆符合。 |

比對時不分大小寫。匹配樣式除了 `*` 與 `/` 以外至少需要 3 個字元，且最多只能有 8 個星號，因此沒有任何樣式能涵蓋所有路徑。匹配樣式的區段不能以句點結尾，因為比對時的路徑都不會保留結尾的句點。不符合規定的匹配樣式會在建立目錄時拋出 `InvalidProbePatternError`。

路徑會在解碼並解析後才比對，`\` 視為 `/`，每個區段在 NUL 位元組處截斷，並去除結尾的句點與空白，因此 `/%2eenv`、`//.env`、`/x/../.env`、`/.ENV` 與 `/.env.` 全都等同於 `/.env`。

## 應用程式的路由永遠優先 {#a-route-of-your-app-always-wins}

不論匹配樣式怎麼寫，您的應用程式提供的路徑永遠不算探測：提供 `/info.php` 的應用程式可以保有它。請以 `routes` 告訴這個階段哪些路徑屬於您，它是一個 `AppRoutes`：只有一個方法 `answering(visitor)`，用來指出應用程式中由哪個部分回應訪客的路徑，或傳回 `null`。

- `StaticAppRoutes` 接受您的應用程式所提供的路徑清單，以匹配樣式撰寫（`'/info.php'`、`'/admin/'`、`'**/status.json'`）。
- 若使用您自己的路由器，請依據路由器的比對結果實作 `answering()`。它必須立即回答（這個階段在記憶體中做出決定），且絕不能拋出例外：無法對應的路徑就不屬於應用程式。
- Catch-all 路由（單頁應用程式的 fallback、`app.get('*')`）會回應每個路徑，因此不能算數：請對它傳回 `null`，否則 catch-all 會讓所有探測都通過。

## 攔截沒有路由回應的探測 {#reaching-the-probes-no-route-answers}

![掃描器探測如何抵達防火牆：中介軟體在每個請求都會先於您的路由器執行，因此沒有路由回應的路徑、被 catch-all 接手的路徑，以及由您的路由提供的路徑，全都會到達掃描器探測階段；探測會以 403 拒絕並記錄為 scan_probe，用戶端在 10 分鐘內第三次探測時遭到封鎖，而您的應用程式提供的路徑（AppRoutes）則交給您的處理器。](../../images/probes.svg)

大多數探測都不會對應到應用程式的任何路由。Shieldon 的中介軟體在每個請求都會先於您的路由器執行，因此仍然看得到這些請求：請把它放在最前面，位於路由、靜態檔案與 404 處理器之前。防火牆看不到的請求就無法拒絕：快取在應用程式前方的頁面（CDN、由網頁伺服器直接提供的靜態檔案）永遠不會到達 Node.js，網頁伺服器自行回應的探測也是如此。

## 不會觸發封鎖的命中 {#hits-that-do-not-ban}

其餘行為與[蜜罐陷阱](honeypot.md#hits-that-do-not-ban)相同：

- 內部位址會被拒絕，但永遠不會被封鎖。
- 手動封鎖會維持原狀。
- 宣稱使用受信任爬蟲的 User-Agent 卻未通過驗證的用戶端，在您傳入 `crawlers` 時，最多只會被封鎖 10 分鐘。
- 瀏覽器為其他網站發出的請求（某人頁面上指向 `/.env` 的 `<img>`）會被拒絕，但除非您傳入 `banCrossSite: true`，否則不會被封鎖；這個開關能攔下什麼、攔不下什麼，請參閱[封鎖為其他網站發出的請求](cross-site-bans.md)。

請將這個階段放在 IP 規則、已儲存的規則與受信任爬蟲的下方；在讓您自己的資安掃描器造訪網站之前，請先將它們加入允許名單。

## 延伸閱讀 {#see-also}

- [蜜罐陷阱](honeypot.md)。
- [封鎖為其他網站發出的請求](cross-site-bans.md)。
- [規則元件](rule-components.md)：順序檢查。
