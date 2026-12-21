# Shieldon for JavaScript dokümantasyonu

Shieldon 3.x Core web uygulama güvenlik duvarının JavaScript / TypeScript
(Node.js) uyarlaması olan Shieldon for JavaScript'in kurulumu,
yapılandırılması ve çalıştırılması için kılavuzlar. İşe
[Kurulum](installation.md) ve [Nasıl çalışır](how-it-works.md) ile
başlayın; geri kalanlar herhangi bir sırayla okunabilir. Projenin ana
sayfası [README](../../../readmes/README.tr.md) dosyasıdır.

Aşağıdaki kılavuzlar Shieldon'u kuran ve çalıştıranlar içindir. 400
satırdan uzun bir kılavuz, bölümlerinin bir listesiyle başlar.

## Başlarken {#getting-started}

| Belge                            | Kapsadığı konular                                                                                                                               |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| [Kurulum](installation.md)       | Gereksinimler, paket, tablolar, middleware, bir CDN veya yük dengeleyici arkasında istemcinin adresi, zamanlanmış işler, Shieldon'u güncelleme. |
| [Nasıl çalışır](how-it-works.md) | Terimler, katmanlar, denetim hattı, kararlar, kurallar, filtreler, yasaklamalar ve olaylar.                                                     |
| [Yapılandırma](configuration.md) | Her aşamanın seçenekleri, çalışma zamanı ayarları, yasaklayan ve izin veren eylemler, ziyaretçiye gösterilen sayfalar ve çevirileri.            |
| [Middleware](middleware.md)      | `shieldonHandler`, `shieldonMiddleware` ve `Shield`: her seçenek, doğrulama formu, hatalar ve geçmesine izin verilen bir isteğin kararı.        |
| [Framework'ler](frameworks.md)   | Express, Fastify, Koa, Hono, NestJS ve Next.js.                                                                                                 |

## Koruma {#protection}

| Belge                                                                | Kapsadığı konular                                                                                                             |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| [Kural bileşenleri](rule-components.md)                              | Aşamaların sırası ve sıralama denetimi, kod yazmadan veriden oluşturulan bileşenler, bir isteği deneme.                       |
| [Honeypot](honeypot.md)                                              | JavaScript kodunuza gizlenen ve birini isteyen herkesi yasaklayan tuzak URL'ler.                                              |
| [Tarayıcı yoklamaları](scanner-probes.md)                            | Zafiyet tarayıcılarının denediği yolları reddetme ve denemeyi sürdürenleri yasaklama.                                         |
| [Başka siteler için yapılan istekleri yasaklama](cross-site-bans.md) | Bir tarayıcının başka bir site için yaptığı bir isteğin neden varsayılan olarak yasaklanmadığı ve bunu yasaklayan anahtar.    |
| [JavaScript çerezi](javascript-cookie.md)                            | JavaScript çalıştırmayan istemcileri doğrulamaya yönlendirme ve AJAX ile API istemcilerinin çalışmaya devam etmesini sağlama. |
| [CAPTCHA sürücüleri](captcha.md)                                     | Görsel, iş kanıtı, kaydırmalı bulmaca, reCAPTCHA ve Turnstile: her birinin neyi kanıtladığı ve maliyeti.                      |

## Operasyonlar {#operations}

| Belge                                                  | Kapsadığı konular                                                                                                                              |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| [Depolama](storage.md)                                 | SQLite, MySQL, PostgreSQL ve önbellekler: depolar, tabloları ve işlemleri (transaction).                                                       |
| [Uyarılar](alerts.md)                                  | Slack, Discord ve Telegram üzerinden yasaklama uyarıları ve taşma koruması.                                                                    |
| [Uç güvenlik duvarları](edge-firewalls.md)             | Kalıcı yasaklamaları Cloudflare, AWS WAF, Google Cloud Armor veya Azure WAF'a gönderme ve bir uç katmanın arkasında istemcinin adresini okuma. |
| [fail2ban ile sunucuda engelleme](fail2ban.md)         | Doğrudan erişilen tek bir sunucuda yasaklı adresleri düşürme.                                                                                  |
| [Birden fazla sunucuda çalıştırma](several-servers.md) | Hangi durumun nerede tutulduğu ve her sürecin ve sunucunun neyi paylaşması gerektiği.                                                          |
| [Bilinen sınırlamalar](known-limitations.md)           | Bilinmesi gereken ödünleşimler.                                                                                                                |

## Yerleşik aşamaların ötesinde {#beyond-the-built-in-stages}

| Belge                      | Kapsadığı konular                                                      |
| -------------------------- | ---------------------------------------------------------------------- |
| [Genişletme](extending.md) | Kendi aşamalarınız, CAPTCHA sürücüleriniz, ayarlarınız ve depolarınız. |

## Katkıda bulunanlar için {#for-contributors}

[PORTING.md](../../../PORTING.md) her PHP dosyasını TypeScript karşılığıyla
eşleştirir ve PHP paketinden bilinçli olarak yapılan her farkı listeler;
[CHANGELOG.md](../../../CHANGELOG.md) sürüm başına değişiklikleri listeler.
