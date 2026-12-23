/*
 * This port's words over the copied messages (PANEL.md, "Intended
 * differences"): the System page and the hints it shows speak of Node.js,
 * the app's options and this port, not of PHP, Laravel, .env or artisan.
 */
import type { PortMessages } from './types';

export default {
  'system.intro': '這套網站怎麼設定、運作是否正常，不用自己翻環境變數或設定就看得到。這一頁只能看：不會改動任何設定。',
  'system.healthIntro': '檢查各個儲存區、設定和邊緣防火牆，每次載入這一頁都會執行，不會連上網路。',
  'system.healthNetworkIntro': '檢查各個儲存區、設定和邊緣防火牆：已向每個邊緣防火牆要了它的清單。',
  'system.envVar': '環境變數：',
  'system.storageIntro': '短期的計數存在計數儲存區；規則、防火牆紀錄和設定存在資料庫，沒有資料庫時存在這個行程的記憶體。清空計數儲存區只會讓計數重來：不會解除任何封鎖。',
  'system.storage.settings.what': '在「設定」頁改過的內容，蓋過 app 給的靜態設定。',
  'system.storage.hint.single_server': '只跑一個行程的單一伺服器沒問題。有多個行程或在負載平衡器後面時，每個各算各的，分散到各伺服器的請求就能躲過限制：請改用資料庫伺服器或共用的快取。',
  'system.storage.custom': 'app 自己提供、取代 Shieldon 預設的儲存區：',
  'mcp.notInstalledHint': '這個移植版本還沒有 MCP 伺服器。',
  'logo.configured': '在 app 的後台選項中設定',
  'edge.unreadable': '無法讀取同步狀態。請執行「npx shieldon migrate」。',
  'secret.hintConfig': '來自 app 給的靜態設定，沒有存在這裡。在這裡輸入的新值會加密儲存，之後不會再顯示。',
  'edgePage.proxyNone': '無：由交給防火牆的信任代理決定用戶端 IP。',
  'system.storage.hint.uncached': '每個請求都會讀取儲存的設定，沒有快取副本：可以運作，代價是每個請求多讀一次。',
  'system.row.node': 'Node.js',
  'system.state.rest_api.not_installed': '這個移植版本還沒有',
  'system.state.mcp.not_installed': '這個移植版本還沒有',
} satisfies PortMessages;
