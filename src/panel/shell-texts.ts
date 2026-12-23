/** The words of the shell the panel's HTML holds before its frontend runs. */
export interface ShellTexts {
  loading: string;
  noscript: string;
}

const EN: ShellTexts = {
  loading: 'Loading the Shieldon panel…',
  noscript: 'The Shieldon panel needs JavaScript. Turn it on and reload the page.',
};

/**
 * The shell's words in the languages the panel speaks, as the PHP
 * package words them (`resources/lang/<locale>/panel.php`: `loading` and
 * `noscript`). The title is "Shieldon" in every language.
 */
const TEXTS: Readonly<Record<string, ShellTexts>> = {
  en: EN,
  ar: {
    loading: 'جارٍ تحميل لوحة تحكم Shieldon…',
    noscript: 'تتطلب لوحة تحكم Shieldon تفعيل JavaScript. فعّله ثم أعِد تحميل الصفحة.',
  },
  de: {
    loading: 'Shieldon-Panel wird geladen…',
    noscript: 'Das Shieldon-Panel benötigt JavaScript. Aktivieren Sie es und laden Sie die Seite neu.',
  },
  es: {
    loading: 'Cargando el panel de Shieldon…',
    noscript: 'El panel de Shieldon necesita JavaScript. Actívelo y recargue la página.',
  },
  fr: {
    loading: 'Chargement du panneau Shieldon…',
    noscript: 'Le panneau Shieldon nécessite JavaScript. Activez-le et rechargez la page.',
  },
  id: {
    loading: 'Memuat panel Shieldon…',
    noscript: 'Panel Shieldon memerlukan JavaScript. Aktifkan JavaScript, lalu muat ulang halaman.',
  },
  it: {
    loading: 'Caricamento del pannello di Shieldon…',
    noscript: 'Il pannello di Shieldon richiede JavaScript. Attivalo e ricarica la pagina.',
  },
  ja: {
    loading: 'Shieldon 管理パネルを読み込んでいます…',
    noscript: 'Shieldon 管理パネルには JavaScript が必要です。有効にしてからページを再読み込みしてください。',
  },
  ko: {
    loading: 'Shieldon 패널을 불러오는 중…',
    noscript: 'Shieldon 패널을 사용하려면 JavaScript가 필요합니다. JavaScript를 켠 뒤 페이지를 새로고침하세요.',
  },
  pt_BR: {
    loading: 'Carregando o painel do Shieldon…',
    noscript: 'O painel do Shieldon precisa de JavaScript. Ative-o e recarregue a página.',
  },
  ru: {
    loading: 'Загрузка панели Shieldon…',
    noscript: 'Для панели Shieldon нужен JavaScript. Включите его и перезагрузите страницу.',
  },
  tr: {
    loading: 'Shieldon paneli yükleniyor…',
    noscript: "Shieldon paneli için JavaScript gerekir. JavaScript'i açıp sayfayı yeniden yükleyin.",
  },
  vi: {
    loading: 'Đang tải bảng quản trị Shieldon…',
    noscript: 'Bảng quản trị Shieldon cần JavaScript. Hãy bật JavaScript và tải lại trang.',
  },
  zh_CN: {
    loading: '正在加载 Shieldon 管理面板…',
    noscript: 'Shieldon 管理面板需要 JavaScript。请启用后重新加载页面。',
  },
  zh_TW: {
    loading: '正在載入 Shieldon 管理面板…',
    noscript: 'Shieldon 管理面板需要 JavaScript。請開啟後重新載入頁面。',
  },
};

/**
 * The shell's words for a locale ("zh_TW", "zh-TW", "de_AT"): the exact
 * locale, else its language, else English.
 *
 * @internal Not exported from the package root.
 */
export function shellTexts(locale: string): ShellTexts {
  const [language = '', region = ''] = locale.replaceAll('-', '_').split('_');
  const exact = region === '' ? language.toLowerCase() : `${language.toLowerCase()}_${region.toUpperCase()}`;

  return TEXTS[exact] ?? TEXTS[language.toLowerCase()] ?? EN;
}
