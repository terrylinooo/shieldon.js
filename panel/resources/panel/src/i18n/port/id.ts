/*
 * This port's words over the copied messages (PANEL.md, "Intended
 * differences"): the System page and the hints it shows speak of Node.js,
 * the app's options and this port, not of PHP, Laravel, .env or artisan.
 */
import type { PortMessages } from './types';

export default {
  'system.intro': 'Bagaimana instalasi ini diatur dan apakah sehat, tanpa membaca lingkungan atau konfigurasi secara manual. Hanya baca: tidak ada di halaman ini yang mengubah pengaturan.',
  'system.healthIntro': 'Pemeriksaan penyimpanan, pengaturan, dan firewall edge, dijalankan setiap kali halaman ini dimuat, tanpa panggilan jaringan.',
  'system.healthNetworkIntro': 'Pemeriksaan penyimpanan, pengaturan, dan firewall edge: setiap firewall edge diminta daftarnya.',
  'system.envVar': 'Lingkungan:',
  'system.storageIntro': 'Penghitung berumur pendek disimpan di penyimpanan penghitung; aturan, log firewall, dan pengaturan di database, atau di memori proses ini bila tidak ada database. Mengosongkan penyimpanan penghitung hanya memulai ulang penghitung: tidak ada blokir yang dicabut.',
  'system.storage.settings.what': 'Yang diubah di halaman Pengaturan, di atas pengaturan statis yang diberikan aplikasi.',
  'system.storage.hint.single_server': 'Aman di satu server yang menjalankan satu proses. Dengan beberapa proses, atau di belakang load balancer, masing-masing menghitung sendiri, dan permintaan yang tersebar ke banyak server lolos di bawah batas: gunakan server database atau cache bersama.',
  'system.storage.custom': 'Penyimpanan milik aplikasi, diberikan sebagai pengganti milik Shieldon:',
  'mcp.notInstalledHint': 'Server MCP belum tersedia di port ini.',
  'logo.configured': 'Diatur di opsi panel aplikasi',
  'edge.unreadable': 'Status sinkronisasi tidak dapat dibaca. Jalankan "npx shieldon migrate".',
  'secret.hintConfig': 'Berasal dari pengaturan statis yang diberikan aplikasi, tidak disimpan di sini. Nilai yang dimasukkan di sini disimpan terenkripsi dan tidak pernah ditampilkan lagi.',
  'edgePage.proxyNone': 'Tidak ada: proxy tepercaya yang diberikan ke firewall yang menentukan IP klien.',
  'system.storage.hint.uncached': 'Setiap permintaan membaca pengaturan yang tersimpan, tanpa salinan cache: tetap berfungsi, dengan biaya satu pembacaan per permintaan.',
  'system.row.node': 'Node.js',
  'system.state.rest_api.not_installed': 'Belum tersedia di port ini',
  'system.state.mcp.not_installed': 'Belum tersedia di port ini',
} satisfies PortMessages;
