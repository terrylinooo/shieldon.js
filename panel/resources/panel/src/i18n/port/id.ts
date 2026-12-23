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
  'system.storage.hint.uncached': 'Setiap permintaan membaca pengaturan yang tersimpan, tanpa salinan cache: tetap berfungsi, dengan biaya satu pembacaan per permintaan.',
  'system.row.node': 'Node.js',
  'system.state.rest_api.not_installed': 'Belum tersedia di port ini',
  'system.state.mcp.not_installed': 'Belum tersedia di port ini',
  'components.how.config': 'Alur pemeriksaan aplikasi menentukan urutan dan status aktifnya; yang Anda simpan di sini menimpanya per tahap, dan “Kembali ke konfigurasi” menghapusnya. Perubahan berlaku mulai permintaan berikutnya; urutan yang mengandung kesalahan ditolak.',
  'components.fromConfig': 'Urutan yang berlaku adalah urutan di alur pemeriksaan aplikasi sampai Anda menyimpan urutan di sini.',
  'components.resetConfirm': 'Hapus urutan dan status aktif yang disimpan di sini? Alur pemeriksaan aplikasi kembali menentukannya mulai permintaan berikutnya.',
  'components.resetDone': 'Alur pemeriksaan kembali mengikuti konfigurasi aplikasi, mulai permintaan berikutnya.',
  'probes.intro': 'Grup dan polanya disertakan dalam Shieldon; pengaturan statis aplikasi dapat menggantinya (probes.catalogue) atau menambahkannya (probes.extra). Nonaktifkan grup, serta tambahkan pola dan pengecualian Anda sendiri, di opsi di atas; grup yang ditambahkan pada rilis berikutnya dalam keadaan aktif. Route aplikasi Anda selalu mengalahkan pola, tetapi aplikasi satu halaman (SPA) atau route catch-all menjawab semua jalur: daftarkan jalur yang benar-benar dilayaninya sebagai pengecualian.',
  'blocklist.keepBanNote': 'never_block kemudian disimpan di basis data dengan seluruh daftar yang berlaku, sehingga perubahan berikutnya pada pengaturan statis aplikasi baru berlaku setelah “Gunakan nilai konfigurasi” di halaman Firewall edge.',
  'ranges.manualList': '{edge} menerbitkan daftarnya di alamat baru setiap minggu: sunting di bawah.',
} satisfies PortMessages;
