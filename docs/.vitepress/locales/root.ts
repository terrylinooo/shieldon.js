/**
 * English, the reference locale: every other locale file (<code>.ts in
 * this directory) must have the same keys, which schema.ts derives from
 * this one. Only strings live here; the links, the sidebar's structure and
 * the code snippets are shared and built in config.mts and ShieldonHome.vue.
 *
 * "{version}" is replaced with the package's version from ../../package.json.
 */
export default {
  label: 'English',
  lang: 'en',
  dir: 'ltr' as 'ltr' | 'rtl',
  title: 'Shieldon for JavaScript',
  description:
    'Application-layer web application firewall for JavaScript / TypeScript (Node.js): the port of Shieldon 3.x Core.',
  themeConfig: {
    nav: {
      gettingStarted: 'Getting Started',
      protection: 'Protection',
      operations: 'Operations',
      documentationIndex: 'Documentation Index',
      changelog: 'Changelog',
      porting: 'Porting notes',
      otherLanguages: 'Shieldon for other languages',
    },
    sidebar: {
      gettingStarted: 'Getting Started',
      protection: 'Protection',
      operations: 'Operations',
      beyond: 'Beyond the Built-in Stages',
    },
    pages: {
      index: 'Overview',
      installation: 'Installation',
      'how-it-works': 'How it works',
      configuration: 'Configuration',
      middleware: 'The middleware',
      frameworks: 'Frameworks',
      'rule-components': 'Rule components',
      honeypot: 'Honeypot',
      'scanner-probes': 'Scanner probes',
      'cross-site-bans': 'Cross-site bans',
      'javascript-cookie': 'The JavaScript cookie',
      captcha: 'CAPTCHA drivers',
      storage: 'Storage',
      alerts: 'Alerts',
      'edge-firewalls': 'Edge firewalls',
      fail2ban: 'Blocking with fail2ban',
      'several-servers': 'Running on several servers',
      'known-limitations': 'Known limitations',
      extending: 'Extending',
    },
    editLink: 'Edit this page on GitHub',
    footer: {
      message: 'Released under the MIT License.',
      copyright: 'Shieldon for JavaScript / TypeScript (Node.js) · Terry Lin (terryl.in)',
    },
    outline: 'On this page',
    docFooter: { prev: 'Previous page', next: 'Next page' },
    darkModeSwitchLabel: 'Appearance',
    lightModeSwitchTitle: 'Switch to light theme',
    darkModeSwitchTitle: 'Switch to dark theme',
    sidebarMenuLabel: 'Menu',
    returnToTopLabel: 'Return to top',
    langMenuLabel: 'Change language',
    notFound: {
      title: 'PAGE NOT FOUND',
      quote: 'This page does not exist, or has not been translated yet.',
      linkText: 'Take me home',
    },
    search: {
      buttonText: 'Search',
      buttonAriaLabel: 'Search',
      noResultsText: 'No results for',
      resetButtonTitle: 'Clear the query',
      backButtonTitle: 'Close search',
      displayDetails: 'Display detailed list',
      selectText: 'to select',
      navigateText: 'to navigate',
      closeText: 'to close',
    },
  },
  home: {
    blogUrl: 'https://terryl.in/en/blog',
    badge: 'v{version} · Node.js 22.13+ · TypeScript · Zero dependencies',
    title: 'Application-Layer WAF for JavaScript / TypeScript (Node.js)',
    subtitle:
      'Ordered defense layers, self-hosted CAPTCHAs, honeypot traps and edge blocklist export, running directly inside your Node.js app with no runtime dependencies and no SaaS.',
    getStarted: 'Get Started',
    readDocs: 'Read Docs',
    copied: 'Copied',
    copy: 'Copy',
    copyInstallLabel: 'Copy the npm install command',
    verdictLabel: 'Verdict',
    triggerLabel: 'Trigger',
    pipelineLabel: 'Defense layers',
    stages: [
      {
        num: '01',
        label: 'IP & Stored Rules',
        inspection: 'Checks client IPs against the allow and deny lists and the stored bans.',
        trigger: 'An allowlist or ban match.',
        verdict: 'Allow / Deny 403',
      },
      {
        num: '02',
        label: 'Behavioral Filters',
        inspection: 'Counts request rates, the JavaScript cookie and sessions per client.',
        trigger: 'A burst of requests or a full visitor queue.',
        verdict: 'Challenge / Queue 503',
      },
      {
        num: '03',
        label: 'Honeypot',
        inspection: 'Checks requests to the decoy URLs hidden in your scripts.',
        trigger: 'A scanner requests a decoy endpoint.',
        verdict: 'Deny 403 + ban',
      },
      {
        num: '04',
        label: 'Probe Traps',
        inspection: 'Checks paths against known scanner probes.',
        trigger: 'A request for /.env, /wp-login.php or a web shell.',
        verdict: 'Deny 403',
      },
      {
        num: '05',
        label: 'CAPTCHA',
        inspection: 'Checks the visitor’s challenge response.',
        trigger: 'A behavioral filter asks for a CAPTCHA.',
        verdict: 'Challenge',
      },
    ],
    capabilitiesTitle: 'Core Capabilities',
    capabilities: [
      {
        title: 'Ordered Inspection Pipeline',
        desc: 'Rules and filters run in a deterministic order, and an order check tells you what is wrong with yours.',
      },
      {
        title: 'Any Node.js Framework',
        desc: 'A node:http handler and a connect middleware, with recipes for Express, Fastify, Koa, Hono, NestJS and Next.js.',
      },
      {
        title: 'Edge Blocklist Sync',
        desc: 'Push permanent bans to Cloudflare, AWS WAF, Google Cloud Armor or Azure WAF, or to fail2ban.',
      },
      {
        title: 'Honeypot & Probe Traps',
        desc: 'Decoy endpoints in your scripts and the paths scanners try catch bots and scanners automatically.',
      },
      {
        title: 'Self-Hosted Storage',
        desc: 'SQLite through node:sqlite, MySQL or PostgreSQL, with the same tables as the PHP package.',
      },
      {
        title: 'Zero Dependencies',
        desc: 'Only node: builtins and fetch, ESM only, written in strict TypeScript with its declarations shipped.',
      },
    ],
    setupTitle: 'Quick Setup',
    setupTabsLabel: 'Setup options',
    setupNodeNote: ['Wrap your node:http listener, ', 'as the installation guide shows', '.'],
    setupExpressNote: ['Put the connect middleware before your routes; ', 'other frameworks', ' work the same way.'],
    setupEdgeNote: ['Configure an edge provider', ', then run the sync from cron.'],
    defaultsTitle: 'What you get',
    defaults: [
      {
        strong: 'Request inspection.',
        text: 'Every request runs through the stages you choose, before your routes and static files.',
      },
      {
        strong: 'Pages built in.',
        text: 'A 403, CAPTCHA or 503 page, or JSON for API clients, in the language you pass.',
      },
      {
        strong: 'Fails closed.',
        text: 'When a store is down, requests fail instead of going through unchecked.',
      },
    ],
    previewTitle: 'Architecture',
    previewTabsLabel: 'Diagrams',
    diagrams: [
      {
        tab: 'Layers',
        alt: 'Shieldon’s layers: the edge blocklist, fail2ban on the server, and the firewall in your Node.js app.',
      },
      {
        tab: 'Pipeline',
        alt: 'The inspection pipeline: the built-in stages in their default order and the verdicts they give.',
      },
      {
        tab: 'Scanner probes',
        alt: 'How a scanner probe reaches the firewall and is denied, while a path your app serves wins.',
      },
      { tab: 'Honeypot', alt: 'The honeypot: decoy URLs in your built scripts that ban the scanners requesting them.' },
    ],
    openDiagram: 'Open the full diagram',
    diagramNote: ['The diagrams group defenses by role. See ', 'how the stages decide', '.'],
    principlesLabel: 'Design principles',
    principles: [
      {
        title: 'Inside your application',
        desc: 'Run checks in your Node.js process, alongside your routes and sessions.',
      },
      {
        title: 'First decisive stage wins',
        desc: 'Follow each blocked request back to the stage and reason that decided it.',
      },
      {
        title: 'Keep your own data',
        desc: 'Keep rules, counters and logs in a database you control, shared with PHP if you like.',
      },
    ],
    faqTitle: 'Frequently Asked Questions',
    faqs: [
      {
        q: 'Which frameworks does it work with?',
        a: 'Any framework that runs on node:http. Express and connect take the middleware as it is; Fastify, Koa, Hono, NestJS and Next.js need a few lines, shown in the Frameworks guide.',
      },
      {
        q: 'Do I need a CDN or reverse proxy?',
        a: 'Shieldon runs in your application. Edge synchronization is optional. If you already use a proxy, tell the visitor factory about it before you protect real traffic, so rules see the real client IP.',
      },
      {
        q: 'Does every visitor see a CAPTCHA?',
        a: 'A CAPTCHA appears only when a stage returns a challenge verdict. Requests that pass inspection go on to your application.',
      },
      {
        q: 'Can a PHP and a Node.js app share one database?',
        a: 'Yes. The SQL stores use the tables of the PHP package, with the same detection, defaults and data formats.',
      },
      {
        q: 'Is there an admin panel?',
        a: 'The admin panel is part of the PHP package’s Laravel integration. This port ships what the panel calls: the actions, the run-time settings, the order check and components built from data, for an admin screen of your own.',
      },
    ],
    footerDocs: 'Documentation',
    footerIntegrations: 'Integrations',
    footerProject: 'Project',
    footerDocIndex: 'Documentation index',
    footerInstall: 'Installation',
    footerConfig: 'Configuration',
    footerFrameworks: 'Frameworks',
    footerEdge: 'Edge firewalls',
    footerFail2ban: 'fail2ban',
    footerChangelog: 'Changelog',
    footerIssues: 'Issues',
    footerNavLabel: 'Footer navigation',
    footerAuthor: 'Author',
    footerBlog: 'Blog',
    footerLicensePrefix: 'Shieldon is released under the ',
    footerLicenseLink: 'MIT License',
    pcdiyEyebrow: 'Also by the Author',
    pcdiyTitle: 'PCDIY — Browser Tools for JavaScript Developers',
    pcdiyDesc:
      'Decode a JWT, test a regex, turn a cURL command into fetch() or run TypeScript in a tab. PCDIY has hundreds more {link} for SVG, images and PDFs, and your files never leave your device.',
    pcdiyLinkText: 'free online tools',
    pcdiyCta: 'Open the toolbox',
  },
};
