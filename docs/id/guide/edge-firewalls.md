# Firewall edge

[Semua dokumentasi](README.md)

Shieldon menentukan siapa yang diblokir; firewall edge (Cloudflare, AWS WAF,
Google Cloud Armor, Azure WAF) dapat menjatuhkan klien tersebut sebelum mereka
mencapai server. Halaman ini membahas apa saja yang didorong dan yang tidak
pernah didorong, cara menyiapkan sinkronisasi, pengaturan serta batas
masing-masing penyedia, dan cara membaca alamat asli klien di balik edge.

- [Yang didorong](#what-is-pushed)
- [Yang tidak pernah didorong](#what-is-never-pushed)
- [Cara kerja sinkronisasi](#how-the-sync-works)
- [Menyiapkannya](#setting-it-up)
- [Penyedia](#providers)
- [IP klien asli di balik edge](#the-real-client-ip-behind-an-edge)

## Yang didorong {#what-is-pushed}

- **Pemblokiran permanen dan pemblokiran manual**: setiap pemblokiran manual
  (dengan atau tanpa masa kedaluwarsa), pemblokiran sementara yang mengalami
  eskalasi menjadi permanen, dan pemblokiran permanen yang diminta oleh sebuah
  tahap (milik [honeypot](honeypot.md), milik
  [probe pemindai](scanner-probes.md)). Pemblokiran yang diminta oleh
  tahap dengan masa kedaluwarsa tidak didorong: hal itu akan membuat daftar
  edge sering berubah-ubah dan dapat mendorong pemblokiran manual melewati
  batas kapasitas.
- **Pemblokiran sementara tetap berada di aplikasi.** Firewall menantang
  pengunjung tersebut, dan menyelesaikan CAPTCHA akan mengangkat pemblokiran,
  hal yang tidak pernah bisa dilakukan klien jika sudah dijatuhkan di edge.
- **Pemblokiran manual didahulukan, lalu yang terbaru, hingga batas
  kapasitas** (`maxEntries`, 1.000), sehingga pemblokiran otomatis tidak
  pernah menggantikan pemblokiran manual. Pemblokiran lama di luar batas tetap
  berada di firewall, yang masih tetap menolaknya. Pastikan batas kapasitas
  ini berada di bawah batas penyedia (lihat masing-masing
  [penyedia](#providers)).

`DesiredBlocklist.pushes(rule)` adalah pemeriksaan tersebut, untuk satu aturan
yang tersimpan.

## Yang tidak pernah didorong {#what-is-never-pushed}

Sebuah entri tidak pernah didorong jika entri tersebut memiliki alamat yang
sama dengan:

- rentang untuk keperluan khusus: ruang private, loopback, link-local, CGNAT,
  dokumentasi, benchmarking, multicast, dan reserved;
- `neverBlock`: alamat dan rentang yang Anda cantumkan, seperti alamat server
  itu sendiri, load balancer-nya, dan kantor;
- `allowed`: daftar izin IP yang digunakan oleh `IpRule` Anda;
- crawler yang diverifikasi oleh `TrustedBotRule`, jika Anda memberikan
  `isTrustedBot`.

## Cara kerja sinkronisasi {#how-the-sync-works}

Setiap kali dijalankan, sinkronisasi membaca daftar milik penyedia,
membandingkannya dengan pemblokiran yang seharusnya ada di sana, lalu
menerapkan perbedaannya, sehingga pemblokiran yang dicabut dan yang sudah
kedaluwarsa keluar dari daftar, dan proses yang gagal, gangguan di sisi
penyedia, atau perubahan manual akan diperbaiki oleh proses berikutnya.
Shieldon menghapus apa pun yang tidak ditaruhnya sendiri di sana, jadi
**berikan Shieldon daftar khusus miliknya sendiri**, yang diblokir oleh satu
aturan WAF. Penyedia yang sedang down tidak pernah memperlambat permintaan:
tidak ada bagian dari proses ini yang berjalan di jalur permintaan. Tidak
diperlukan SDK cloud: driver memanggil REST API penyedia melalui `fetch`
global.

## Menyiapkannya {#setting-it-up}

Jalankan sinkronisasi dari cron, misalnya setiap lima menit, dengan
konfigurasi dan store aturan yang sama dengan server Anda:

<!-- test/plain-node-edge.test.ts runs this example. -->

```ts
import { DesiredBlocklist, EdgeProviders, EdgeSafety, EdgeSync, FetchEdgeHttp } from 'shieldon';

const http = new FetchEdgeHttp({ timeout: 10_000 });

const sync = new EdgeSync(
  new DesiredBlocklist(rules, {
    // Never pushed: your own servers and load balancers, and the list IpRule allows.
    safety: new EdgeSafety({ neverBlock: ['198.51.100.10', '2001:db8::10'], allowed: config.ipAllow }),
    maxEntries: 5000, // the most recent bans first; keep it within your plan's list limit
  }),
  await EdgeProviders.fromSettings(http, {
    cloudflare_api_token: process.env['SHIELDON_CLOUDFLARE_API_TOKEN'] ?? null,
    cloudflare_account_id: process.env['SHIELDON_CLOUDFLARE_ACCOUNT_ID'] ?? null,
    cloudflare_list_id: process.env['SHIELDON_CLOUDFLARE_LIST_ID'] ?? null,
  }),
);

// node shieldon-edge.js --dry-run shows the difference and changes nothing.
for (const result of (await sync.run(process.argv.includes('--dry-run'))).values()) {
  console.log(result.summary());
}
```

- Kunci pengaturan untuk penyedia lain mengikuti pola yang sama, `aws_*`,
  `google_*`, dan `azure_*`, dan dicantumkan di bagian
  [Penyedia](#providers). Penyedia yang semua pengaturannya kosong diabaikan
  tanpa pemberitahuan; penyedia yang diatur tetapi formatnya keliru atau tidak
  lengkap akan diabaikan dan dilaporkan (ke standard error, atau ke argumen
  ketiga `fromSettings()`, sebuah callback `report`), dengan menyebutkan
  pengaturan yang bermasalah, dan penyedia lain tetap disinkronkan.
- Jalankan dengan `--dry-run` terlebih dahulu: ini membuktikan kredensial dan
  izinnya, serta menunjukkan apa yang akan diubah oleh sinkronisasi, tanpa
  mengubah apa pun.
- `run()` tidak pernah reject: hasil setiap penyedia menyebutkan apa yang
  berubah dan, jika gagal, alasannya, dengan kredensial yang disamarkan.
- Jalankan hanya satu sinkronisasi pada satu waktu untuk setiap daftar: dari
  satu server, atau di bawah lock milik Anda sendiri.
- `SyncEdge` menjalankan sinkronisasi dan menyimpan apa yang dilakukan setiap
  proses di sebuah `EdgeStateRepository` (`SqlEdgeStateRepository`), untuk
  dashboard milik Anda sendiri. `KeepOffEdge` menambahkan alamat ke
  pengaturan runtime `edge.never_block`, sehingga sinkronisasi berikutnya
  menghapusnya.
- Berikan `isTrustedBot: (ip) => trustedBotRule.isVerified(ip)` kepada
  `EdgeSafety` agar crawler yang diverifikasi oleh `TrustedBotRule` Anda juga
  tidak masuk ke daftar.

## Penyedia {#providers}

Nama penyedianya adalah `cloudflare`, `aws`, `google`, dan `azure`. Setiap
bagian memberikan cara penyiapan dengan izin paling minimal, pengaturannya,
serta batas yang harus dipatuhi oleh `maxEntries`.

### Cloudflare {#cloudflare}

Satu **IP list** di tingkat akun, yang digunakan oleh satu **WAF custom rule**
di setiap zona yang harus menjatuhkan klien.

1. Buat custom list bertipe IP di akun (Manage Account >
   Configurations > Lists), misalnya `shieldon_bans`. Jangan gunakan untuk
   keperluan lain: sinkronisasi menghapus apa pun yang tidak ditaruhnya
   sendiri di sana.
2. Tambahkan WAF custom rule ke zona, dengan ekspresi
   `ip.src in $shieldon_bans`, action Block
   ([menggunakan list dalam ekspresi](https://developers.cloudflare.com/waf/tools/lists/use-in-expressions/)).
3. Buat API token dengan satu-satunya izin **Account Filter Lists
   Edit** untuk akun tersebut
   ([izin endpoint items](https://developers.cloudflare.com/api/resources/rules/subresources/lists/subresources/items/methods/list/)).
4. Atur `cloudflare_api_token`, `cloudflare_account_id`, dan
   `cloudflare_list_id` (masing-masing 32 karakter heksadesimal untuk id; id
   list ada di URL list tersebut pada dashboard, atau dari
   `GET /accounts/{account_id}/rules/lists`).

Batas ([custom list](https://developers.cloudflare.com/waf/tools/lists/custom-lists/),
[ketersediaan](https://developers.cloudflare.com/waf/tools/lists/#availability),
[Lists API](https://developers.cloudflare.com/waf/tools/lists/lists-api/)):

- IP list menerima alamat dan rentang IPv4 dari /8 hingga /32 serta alamat dan
  rentang IPv6 dari /12 hingga /128; rentang yang lebih lebar ditolak.
- Item list di seluruh custom list: 10.000 pada Free, Pro, dan Business,
  500.000 pada Enterprise; satu custom list pada Free. Atur `maxEntries` di
  bawah batas paket Anda dikurangi isi list lainnya.
- Paling banyak 1.000.000 perubahan item, dan paling banyak 30.000 permintaan
  API yang mengubah item, dalam 12 jam. Setiap batch adalah satu permintaan,
  jadi pertahankan ukuran batch yang besar: dengan nilai bawaan 1000 dan satu
  kali sinkronisasi setiap lima menit, kedua batas itu masih jauh.
- Cloudflare tidak mendokumentasikan jumlah maksimum item per permintaan;
  ukuran batch (`batchSize` milik `CloudflareIpList`, secara bawaan 1000,
  paling banyak 10.000) adalah pilihan driver itu sendiri.

### AWS WAF {#aws-waf}

Dua **IP set**, satu `IPV4` dan satu `IPV6` (sebuah IP set hanya menampung
satu versi alamat), masing-masing dirujuk oleh IP set reference statement di
sebuah rule Block pada web ACL. Satu driver mengelola keduanya; jika Anda
hanya memberikan satu set, pemblokiran untuk versi lainnya diabaikan karena
tidak didukung.

1. Buat IP set di Region milik web ACL (untuk CloudFront, scope
   `CLOUDFRONT` di `us-east-1`), misalnya `shieldon-v4` (IPv4) dan
   `shieldon-v6` (IPv6), dalam keadaan kosong. Jangan gunakan untuk keperluan
   lain.
2. Tambahkan rule ke web ACL: pencocokan "IP set" pada setiap set, action
   Block (atau satu rule dengan OR statement atas keduanya).
3. Buat identitas IAM untuk sinkronisasi dengan hanya policy ini (kedua ARN
   ada di halaman masing-masing IP set):

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": ["wafv2:GetIPSet", "wafv2:UpdateIPSet"],
         "Resource": [
           "arn:aws:wafv2:us-east-1:123456789012:regional/ipset/shieldon-v4/a1b2c3d4-...",
           "arn:aws:wafv2:us-east-1:123456789012:regional/ipset/shieldon-v6/a1b2c3d4-..."
         ]
       }
     ]
   }
   ```

   Dengan `aws_scope` `CLOUDFRONT`, set bersifat global, sehingga ARN-nya
   berbunyi `arn:aws:wafv2:us-east-1:123456789012:global/ipset/shieldon-v4/...`
   ([action, resource, dan condition key untuk AWS WAF V2](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awswafv2.html)).

4. Atur `aws_access_key_id`, `aws_secret_access_key`, `aws_region`,
   `aws_ipv4_set_name` bersama `aws_ipv4_set_id`, `aws_ipv6_set_name` bersama
   `aws_ipv6_set_id`, serta `aws_scope` (`REGIONAL`, nilai bawaan, atau
   `CLOUDFRONT`). Dengan kredensial sementara, atur juga `aws_session_token`;
   kredensial tersebut kedaluwarsa, jadi apa pun yang menjalankan
   sinkronisasi harus memperbaruinya.

Region komersial dan GovCloud (`us-gov-*`) didukung
([endpoint AWS WAF](https://docs.aws.amazon.com/general/latest/gr/waf.html));
Region China (`cn-*`) dan isolated (`*-iso*-*`) ditolak sebagai kesalahan
pengaturan `aws_region`. Alamat didorong dalam notasi CIDR
(`192.0.2.44/32`).

Batas ([kuota AWS WAF](https://docs.aws.amazon.com/waf/latest/developerguide/limits.html)):
10.000 alamat dalam notasi CIDR per IP set (tetap; driver menolak menulis
lebih dari itu, jadi pertahankan `maxEntries` dalam 10.000 per versi); secara
bawaan 100 IP set per akun dan Region; satu panggilan per detik ke action
Update dan lima per detik ke action Get, per akun dan Region, yang dengan
ukuran batch 10.000 (nilai bawaan sekaligus maksimum) membuat satu kali
sinkronisasi tetap jauh di bawah batas.

### Google Cloud Armor {#google-cloud-armor}

Sebuah rule security policy Cloud Armor hanya menampung sepuluh rentang
([kuota](https://docs.cloud.google.com/armor/quotas)), sehingga pemblokiran
didorong ke **address group** Network Security yang dirujuk oleh satu deny
rule. Sebuah grup bersifat IPv4 atau IPv6, ditetapkan saat dibuat, begitu pula
kapasitasnya
([ikhtisar](https://docs.cloud.google.com/armor/docs/address-groups-overview)),
sehingga driver mengelola dua grup, satu per versi (salah satunya boleh tidak
digunakan). Address group memerlukan **Cloud Armor Enterprise** dan hanya
berfungsi dengan backend security policy global. Driver masuk dengan kunci
service account melalui `node:crypto`.

Penyiapan ([mengonfigurasi address group](https://docs.cloud.google.com/armor/docs/address-groups-using)):

1. Aktifkan Network Security API (`networksecurity.googleapis.com`).
2. Buat grupnya, misalnya:

   ```sh
   gcloud network-security address-groups create shieldon-v4 \
       --location global --type IPv4 --capacity 10000 --purpose CLOUD_ARMOR
   gcloud network-security address-groups create shieldon-v6 \
       --location global --type IPv6 --capacity 10000 --purpose CLOUD_ARMOR
   ```

3. Tambahkan deny rule ke backend security policy, dengan ekspresi
   `evaluateAddressGroup('shieldon-v4', origin.ip) || evaluateAddressGroup('shieldon-v6', origin.ip)`.
4. Buat service account dan kunci JSON untuknya, lalu berikan kepadanya, di
   tingkat project, sebuah custom role yang hanya berisi
   `networksecurity.addressGroups.get`,
   `networksecurity.addressGroups.update`, dan
   `networksecurity.operations.get` (izin yang disebutkan oleh referensi
   [get](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/get),
   [addItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/addItems),
   dan [removeItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/removeItems),
   serta untuk membaca operasi yang dimulainya). Role bawaan Compute Network
   Admin juga berfungsi, tetapi memberikan izin yang jauh lebih banyak.
5. Atur `google_credentials` (kunci JSON itu sendiri, atau jalur berkas yang
   menyimpannya, yang hanya dapat dibaca oleh sinkronisasi),
   `google_ipv4_group` dan/atau `google_ipv6_group`, serta secara opsional
   `google_project_id` (secara bawaan `project_id` milik kunci) dan
   `google_location` (`global`).

Batas ([kuota](https://docs.cloud.google.com/armor/quotas)): sebuah grup
menampung hingga kapasitas yang ditetapkan saat dibuat, paling banyak 150.000
rentang IPv4 atau 50.000 rentang IPv6; satu panggilan mengubah paling banyak
50.000 rentang IPv4 atau 20.000 rentang IPv6, sehingga ukuran batch (secara
bawaan 1000) paling banyak 20.000. Kapasitas semua grup ber-scope project juga
dihitung terhadap kuota per project dan per organisasi, dengan rentang IPv6
dihitung tiga kali. Pertahankan `maxEntries` dalam kapasitas grup; jika
melewatinya, Google menolak perubahan dan hasilnya akan menyebutkan hal itu.

### Azure WAF {#azure-waf}

Custom rule dengan kondisi `IPMatch` di WAF policy **Front Door** atau
**Application Gateway**. Driver mengelola rule bernama `{prefix}1`,
`{prefix}2`, ... (secara bawaan `ShieldonBans1`, ...) dengan prioritas mulai
dari `azure_first_priority` ke atas (secara bawaan 90 hingga 99), dan
membiarkan setiap rule dan pengaturan lain di policy apa adanya seperti saat
dibaca. Satu rule menampung paling banyak 600 rentang, sehingga pemblokiran
dibagi ke sebanyak mungkin rule yang diperlukan, hingga `azure_max_rules`
(secara bawaan 10).

1. Buat (atau pilih) WAF policy yang terkait dengan endpoint Front Door
   atau Application Gateway. Biarkan prioritas
   `azure_first_priority` hingga `azure_first_priority + azure_max_rules - 1`
   tetap kosong: sinkronisasi menolak berjalan selama ada rule lain yang
   memakai salah satunya.
2. Daftarkan sebuah app di Entra ID, buat client secret untuknya, lalu berikan
   kepada service principal-nya, hanya pada policy tersebut, sebuah custom
   role dengan:
   - Front Door: `Microsoft.Network/frontDoorWebApplicationFirewallPolicies/read`
     dan `/write`;
   - Application Gateway: `Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies/read`
     dan `/write`
     ([izin networking](https://learn.microsoft.com/en-us/azure/role-based-access-control/permissions/networking)).
3. Atur `azure_tenant_id`, `azure_client_id`, `azure_client_secret`,
   `azure_subscription_id`, `azure_resource_group`, `azure_policy_name`,
   `azure_policy_type` (`front_door`, nilai bawaan, atau
   `application_gateway`), dan secara opsional `azure_rule_prefix`,
   `azure_first_priority`, `azure_max_rules`, `azure_values_per_rule`,
   `azure_match_variable`, serta `azure_ipv6` (lihat di bawah).

Alamat yang dibandingkan oleh sebuah rule:

- Front Door memiliki `SocketAddr`, alamat yang terhubung ke Front Door, dan
  `RemoteAddr`, alamat klien asli, biasanya dari `X-Forwarded-For`, yang dapat
  ditulis oleh klien
  ([aturan pembatasan IP](https://learn.microsoft.com/en-us/azure/web-application-firewall/afds/waf-front-door-configure-ip-restriction)).
  Driver menggunakan `SocketAddr` secara bawaan, yang tidak dapat diubah oleh
  klien yang diblokir. `azure_match_variable` harus sesuai dengan header yang
  dibaca Shieldon untuk mendapatkan IP klien: dengan `SocketAddr`, baca
  `X-Azure-SocketIP`, jangan pernah `X-Azure-ClientIP`, karena jika tidak,
  Shieldon akan memblokir alamat yang ditulis oleh klien sementara rule edge
  membandingkan alamat lain. `TrustedEdge.Azure` membaca `X-Azure-SocketIP`.
  Atur `RemoteAddr` hanya jika ada proxy tepercaya di depan Front Door dan
  Shieldon membaca alamat yang diteruskannya.
- Rule Application Gateway membandingkan `RemoteAddr`, alamat koneksi, dan
  `IPMatch`-nya hanya menerima IPv4
  ([custom rule](https://learn.microsoft.com/en-us/azure/web-application-firewall/ag/custom-waf-rules-overview));
  pemblokiran IPv6 diabaikan karena tidak didukung.
- Referensi Front Door tidak menyebutkan apakah `IPMatch` menerima IPv6,
  sehingga pemblokiran IPv6 juga diabaikan di sana kecuali `azure_ipv6`
  diatur; cobalah pada policy Anda sebelum mengaturnya, karena penulisan yang
  ditolak juga akan menghentikan pemblokiran IPv4.

Batas ([Front Door](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-front-door-standard-and-premium-service-limits),
[Application Gateway](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-application-gateway-limits)):
100 custom rule per policy pada keduanya, dibagi dengan rule milik Anda
sendiri; 600 rentang IP per custom rule (Front Door classic) atau per match
condition (Front Door Standard dan Premium); 540 rentang IP per match
condition di Application Gateway, 600 dengan CRS 3.2 atau DRS.
`azure_values_per_rule` secara bawaan bernilai 600 di Front Door dan 540 di
Application Gateway (paling banyak 600), dan prioritas Application Gateway
berkisar dari 1 hingga 100. Driver menolak menulis lebih dari
`azure_max_rules × azure_values_per_rule` entri (secara bawaan 6.000 atau
5.400); pertahankan `maxEntries` dalam batas tersebut.

## IP klien asli di balik edge {#the-real-client-ip-behind-an-edge}

Di balik edge, koneksi datang dari edge: setiap pemblokiran akan jatuh pada
alamat edge. Bangun visitor dengan
`VisitorFactory.forEdge(edge, { proxies: [...] })` dan berikan kepada
middleware sebagai `visitors`:

```ts
import { TrustedEdge, VisitorFactory, shieldonMiddleware } from 'shieldon';

const middleware = shieldonMiddleware({
  firewall,
  // The edge, and the load balancer between it and your servers.
  visitors: VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] }),
});
```

Shieldon kemudian membaca klien dari header edge, hanya jika koneksi datang
dari rentang yang dipublikasikan edge tersebut (atau dari `proxies` yang Anda
cantumkan), dengan menelusuri `X-Forwarded-For` dari kanan. Satu edge pada
satu waktu: setiap edge mengirim header yang berbeda.

| Edge                     | Header                                                    | Rentang yang dipercaya                                               | Sumber                                                                                                                                                                                                                                                                         |
| ------------------------ | --------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `TrustedEdge.Cloudflare` | `CF-Connecting-IP`                                        | Rentang IP Cloudflare                                                | [HTTP header](https://developers.cloudflare.com/fundamentals/reference/http-headers/), [IP list API](https://developers.cloudflare.com/api/resources/ips/methods/list/)                                                                                                        |
| `TrustedEdge.Aws`        | `X-Forwarded-For`                                         | Server CloudFront yang menghadap origin (`CLOUDFRONT_ORIGIN_FACING`) | [Perilaku custom origin](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/RequestAndResponseBehaviorCustomOrigin.html), [sintaks ip-ranges.json](https://docs.aws.amazon.com/vpc/latest/userguide/aws-ip-syntax.html)                                        |
| `TrustedEdge.Google`     | `X-Forwarded-For`, tanpa alamat load balancer itu sendiri | `130.211.0.0/22`, `35.191.0.0/16`, `2600:2d00:1:1::/64`              | [External Application Load Balancer](https://docs.cloud.google.com/load-balancing/docs/https)                                                                                                                                                                                  |
| `TrustedEdge.Azure`      | `X-Azure-SocketIP`                                        | service tag `AzureFrontDoor.Backend`                                 | [Header Front Door](https://learn.microsoft.com/en-us/azure/frontdoor/front-door-http-headers-protocol), [keamanan origin](https://learn.microsoft.com/en-us/azure/frontdoor/origin-security), [unduhan service tag](https://www.microsoft.com/download/details.aspx?id=56519) |

- Load balancer Google menambahkan `client, load-balancer` ke
  `X-Forwarded-For`, sehingga factory melewati satu entri setelah setiap hop
  dari rentang Google, dan hanya dalam kasus itu; reverse proxy milik Anda
  sendiri di depan Node.js tidak menggeser posisi klien.
- `X-Azure-SocketIP` adalah alamat yang dibandingkan oleh rule `SocketAddr`
  Front Door; `X-Azure-ClientIP` yang dapat ditulis oleh klien tidak pernah
  dibaca.
- AWS Application Load Balancer tidak memiliki rentang yang dipublikasikan:
  tambahkan subnet-nya ke `proxies`. Di balik CloudFront dan ALB, factory
  memercayai keduanya.
- Rentang tersebut disertakan bersama Shieldon, beserta tanggal publikasinya.
  Google hanya mendokumentasikan rentangnya dalam bentuk prosa, sehingga
  rentang tersebut berubah seiring rilis Shieldon; rentang Cloudflare dan AWS
  dapat diperbarui (lihat di bawah).

Untuk menggunakan rentang yang lebih baru daripada yang disertakan, ambil
daftar milik penyedia dari tugas terjadwal, setiap minggu, di setiap server
(atau ke direktori yang mereka bagikan), lalu muat saat server dimulai:

```ts
import { EdgeRanges, TrustedEdge, VisitorFactory } from 'shieldon';

const directory = '/var/lib/myapp/edge-ranges';

// Weekly, from a scheduled job:
const source = EdgeRanges.SOURCES[TrustedEdge.Cloudflare] ?? '';
const ranges = EdgeRanges.parse(TrustedEdge.Cloudflare, await (await fetch(source)).text());
await EdgeRanges.write(TrustedEdge.Cloudflare, ranges, new Date().toISOString().slice(0, 10), source, directory);

// At start-up: the refreshed file when it can be read, the shipped ranges otherwise.
const visitors = VisitorFactory.forEdge(TrustedEdge.Cloudflare, {
  ranges: await EdgeRanges.load(TrustedEdge.Cloudflare, directory),
});
```

Berkas milik Azure berpindah lokasi setiap minggu, jadi unduh secara manual dari
`EdgeRanges.AZURE_DOWNLOAD` dan berikan isinya kepada `parse()`.
`EdgeRanges.toArray()` dan `fromArray()` menyimpan rentang tersebut di store
milik Anda sendiri alih-alih di berkas.

Ini hanya berlaku untuk `Visitor` milik Shieldon sendiri: `trust proxy` dan
`req.ip` milik Express tidak disentuh, jadi konfigurasikan juga keduanya untuk
bagian lain aplikasi. Jika ada load balancer di antara edge dan Node.js,
lihat
[Berjalan di beberapa server](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge).

## Lihat juga {#see-also}

- [fail2ban](fail2ban.md): pemblokiran pada satu server yang diakses
  langsung, tanpa edge.
- [Konfigurasi](configuration.md#run-time-settings): penyiapan edge sebagai
  pengaturan runtime, dengan kredensialnya disegel.
