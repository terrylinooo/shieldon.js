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
  'system.storage.settings.what': '在「設定」頁改過的內容，蓋過應用程式給的靜態設定。',
  'system.storage.hint.single_server': '只跑一個行程的單一伺服器沒問題。有多個行程或在負載平衡器後面時，每個各算各的，分散到各伺服器的請求就能躲過限制：請改用資料庫伺服器或共用的快取。',
  'system.storage.custom': '應用程式自己提供、取代 Shieldon 預設的儲存區：',
  'mcp.notInstalledHint': '這個移植版本還沒有 MCP 伺服器。',
  'logo.configured': '在應用程式的後台選項中設定',
  'edge.unreadable': '無法讀取同步狀態。請執行「npx shieldon migrate」。',
  'secret.hintConfig': '來自應用程式給的靜態設定，沒有存在這裡。在這裡輸入的新值會加密儲存，之後不會再顯示。',
  'system.storage.hint.uncached': '每個請求都會讀取儲存的設定，沒有快取副本：可以運作，代價是每個請求多讀一次。',
  'system.row.node': 'Node.js',
  'system.state.rest_api.not_installed': '這個移植版本還沒有',
  'system.state.mcp.not_installed': '這個移植版本還沒有',
  'components.how.config': '應用程式的檢查流程決定順序與開關；在這裡儲存的內容會逐一蓋過它，按「回到設定檔」即可清除。變更從下一個請求開始生效；有錯誤的順序會被拒絕。',
  'components.fromConfig': '在這裡儲存順序之前，使用的是應用程式檢查流程的順序。',
  'components.resetConfirm': '要清除在這裡儲存的順序與開關嗎？從下一個請求起改由應用程式的檢查流程決定。',
  'components.resetDone': '檢查流程已回到應用程式的設定，從下一個請求起生效。',
  'probes.intro': '群組和其中的樣式隨 Shieldon 提供；應用程式的靜態設定可以整份換掉（probes.catalogue），或另外加上（probes.extra）。要關閉群組、加上自己的樣式和例外，請在上面的選項設定；之後版本新增的群組預設開啟。網站自己的路由優先於樣式，但單頁應用程式或接住所有路徑的路由會回應每個路徑：它真正提供的路徑請列為例外。',
  'blocklist.keepBanNote': '之後 never_block 會把目前生效的整份清單存進資料庫，所以日後改應用程式的靜態設定，要到邊緣防火牆頁按「使用設定檔的值」才會生效。',
  'ranges.manualList': '{edge} 每週都在新的網址發布清單：請在下方編輯。',
} satisfies PortMessages;
