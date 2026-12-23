/*
 * This port's words over the copied messages (PANEL.md, "Intended
 * differences"): the System page and the hints it shows speak of Node.js,
 * the app's options and this port, not of PHP, Laravel, .env or artisan.
 */
import type { PortMessages } from './types';

export default {
  'system.intro': 'Bu kurulumun nasıl ayarlandığı ve sağlıklı olup olmadığı; ortamı veya yapılandırmayı elle okumadan. Salt okunur: bu sayfadaki hiçbir şey bir ayarı değiştirmez.',
  'system.healthIntro': 'Depoların, ayarların ve uç güvenlik duvarlarının denetimleri; bu sayfa her yüklendiğinde ağ çağrısı yapılmadan çalışır.',
  'system.healthNetworkIntro': 'Depoların, ayarların ve uç güvenlik duvarlarının denetimleri: her uç güvenlik duvarından listesi istendi.',
  'system.envVar': 'Ortam:',
  'system.storageIntro': 'Kısa ömürlü sayaçlar sayaç deposunda; kurallar, güvenlik duvarı günlüğü ve ayarlar veritabanında, veritabanı yoksa bu işlemin belleğinde tutulur. Sayaç deposunu boşaltmak yalnızca sayaçları baştan başlatır: hiçbir engel kaldırılmaz.',
  'system.storage.settings.what': 'Ayarlar sayfasında değiştirilenler; uygulamanın verdiği statik ayarların üzerine.',
  'system.storage.hint.single_server': 'Tek süreç çalıştıran tek bir sunucuda sorun yok. Birden çok süreçle ya da bir yük dengeleyicinin arkasında her biri kendi başına sayar ve sunuculara dağılan istekler sınırların altında kalır: bir veritabanı sunucusu ya da paylaşılan bir önbellek kullanın.',
  'system.storage.custom': 'Uygulamanın Shieldon\'ınki yerine verdiği kendi deposu:',
  'mcp.notInstalledHint': 'MCP sunucusu bu sürümde henüz yok.',
  'logo.configured': 'Uygulamanın panel seçeneklerinde ayarlandı',
  'edge.unreadable': 'Eşitleme durumu okunamıyor. "npx shieldon migrate" komutunu çalıştırın.',
  'secret.hintConfig': 'Uygulamanın verdiği sabit ayarlardan gelir, burada saklanmaz. Buraya girilen bir değer şifrelenerek saklanır ve bir daha gösterilmez.',
  'edgePage.proxyNone': 'Yok: istemci IP\'sini güvenlik duvarına verilen güvenilir proxy\'ler belirler.',
  'system.storage.hint.uncached': 'Her istek kayıtlı ayarları önbellekteki bir kopya olmadan okur: çalışır, ancak her istekte bir okuma maliyeti vardır.',
  'system.row.node': 'Node.js',
  'system.state.rest_api.not_installed': 'Bu sürümde henüz yok',
  'system.state.mcp.not_installed': 'Bu sürümde henüz yok',
} satisfies PortMessages;
