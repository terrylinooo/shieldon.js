# Bilinen sınırlamalar

[Tüm dokümantasyon](README.md)

Shieldon for JavaScript'in yapmadıkları ya da ona güvenmeden önce
bilmeniz gereken bir ödünleşimle yaptıkları.

- **Yasaklamalar adres başına, sayımlar ağ başınadır.** Geçici
  yasaklamalar ve yükseltme IP adresi başınadır; filtreler ise IPv6
  istemcilerini `/64` başına (`ipv6Prefix`) sayar. Kendi `/64` bloğu
  içinde adres değiştiren bir istemci, sayım paylaşıldığı için filtreleri
  hemen yeniden tetikler, ancak her yeni adres kendi yasaklamasını alır.
- **Güvenlik duvarı kapalı başarısız olur (fail closed).** Bir depo
  çalışmıyorsa, middleware'den geçen istekler denetlenmeden geçmek
  yerine hata verir (500 veya `next(error)`).
- **`node:sqlite` eşzamanlıdır (synchronous).** Bir ifade başka bir
  sürecin kilidini beklerken tüm olay döngüsü de onunla birlikte bekler;
  bkz. [Depolama](storage.md). Birden fazla süreç için MySQL veya
  PostgreSQL kullanın.
- **DNS sorguları çözümleyiciyi bekler.** Güvenilir tarayıcı ve rDNS
  kuralları, istek devam etmeden önce bir yanıt bekler (deneme başına
  `SystemResolver`'ın `timeout` değerine kadar, varsayılan olarak 2
  saniye). Sorgu bütçeleri ve `CachedResolver` bunları sınırlar; zaman
  aşımını kısa tutun veya yerel bir önbellekli çözümleyici çalıştırın.
- **Yönetim paneli, REST API veya MCP sunucusu yoktur.** Bunlar PHP
  paketinin uyarlanmamış Laravel entegrasyonunun parçasıdır. Kullandıkları
  eylemler, ayarlar, sıralama denetimi ve bileşenler ise uyarlanmıştır: bkz.
  [Yapılandırma](configuration.md) ve
  [Kural bileşenleri](rule-components.md).
- **Bileşenler** sorgu dizesini (query string) veya gövdeyi okuyamaz
  (bir `Visitor` ikisini de tutmaz).
- **Sayfalar yerleşiktir.** Middleware'in sayfaları çevrilebilir
  metinlere sahip düz HTML'dir. Kendi sayfalarınız için `Firewall`'u
  doğrudan çağırın ve kararı kendiniz yanıtlayın; bkz.
  [Middleware](middleware.md#answering-the-verdict-yourself).
- **Shieldon sunucunun kendi güvenlik duvarını asla değiştirmez.**
  Node.js root olarak çalışmamalıdır, bu nedenle nftables ve iptables
  tasarım gereği olduğu gibi bırakılır. Yasaklı istemcileri Node.js
  çalışmadan önce düşürmek için [uç güvenlik duvarlarını](edge-firewalls.md)
  ya da doğrudan erişilen tek bir sunucuda [fail2ban](fail2ban.md)
  kullanın.

## Ayrıca bkz. {#see-also}

- [PORTING.md](../../../PORTING.md): PHP'den bilinçli olarak yapılan her fark.
- [CHANGELOG.md](../../../CHANGELOG.md).
