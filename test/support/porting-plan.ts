/**
 * The stage plan and naming rules of PORTING.md, as code.
 *
 * test/porting.test.ts checks every checklist row against these rules, so
 * the checklist cannot drift from the stage plan or the naming conventions.
 * Paths are PHP paths relative to the PHP repository root
 * (`src/Core/...`, `tests/Core/...`).
 */

/** Stage of each top-level PHP folder (or root file) under src/Core. */
const FOLDER_STAGES: Readonly<Record<string, number>> = {
  Enums: 1,
  Net: 1,
  Clock: 1,
  Dns: 1,
  Dispatch: 1,
  Access: 1,
  Auth: 1,
  Branding: 1,
  Http: 2,
  Rules: 2,
  Inspection: 2,
  Probes: 2,
  Honeypot: 2,
  Components: 3,
  Pipeline: 3,
  'Firewall.php': 3,
  Logs: 4,
  Storage: 4,
  Queries: 4,
  Captcha: 5,
  Alerts: 6,
  // Settings import Captcha (5) and Alerts\Secret (6); the actions and
  // the events they dispatch need Settings. Stage 6 is ported in two
  // parts (PORTING.md): (a) the alerts, (b) settings, actions and their
  // events, SecretBox and ComponentRepository, before stage 7.
  Settings: 6,
  Actions: 6,
  Events: 6,
  Edge: 7,
};

/**
 * Files whose stage differs from their folder's: they belong to a later
 * feature (or import a later module), or are needed earlier.
 */
const FILE_STAGES: Readonly<Record<string, number>> = {
  // Enums that import a later module.
  'src/Core/Enums/Dialect.php': 4,
  'src/Core/Enums/AlertKind.php': 6,
  // Contracts that import nothing later are ported in stage 1; the others
  // in the first stage that needs them.
  'src/Core/Contracts/Clock.php': 1,
  'src/Core/Contracts/CounterStore.php': 1,
  'src/Core/Contracts/FormPoster.php': 1,
  'src/Core/Contracts/HostnameResolver.php': 1,
  'src/Core/Contracts/SettingsRepository.php': 1,
  'src/Core/Contracts/RuleRepository.php': 2,
  'src/Core/Contracts/AppRoutes.php': 2,
  'src/Core/Contracts/LogRepository.php': 4,
  'src/Core/Contracts/SecretBox.php': 6,
  'src/Core/Contracts/ComponentRepository.php': 6,
  'src/Core/Contracts/AlertSender.php': 6,
  'src/Core/Contracts/AlertWriter.php': 6,
  'src/Core/Contracts/WebhookPoster.php': 6,
  'src/Core/Contracts/EdgeBlocklist.php': 7,
  'src/Core/Contracts/EdgeHttp.php': 7,
  'src/Core/Contracts/EdgeStateRepository.php': 7,
  // Events that import nothing later.
  'src/Core/Events/CountersReset.php': 1,
  'src/Core/Events/ExpiredPruned.php': 1,
  'src/Core/Events/SettingsUpdated.php': 1,
  // The events the Firewall dispatches come with it.
  'src/Core/Events/BanEscalated.php': 3,
  'src/Core/Events/IpBanned.php': 3,
  'src/Core/Events/VisitorBlocked.php': 3,
  // Challenge and edge actions and their events.
  'src/Core/Actions/ResolveChallenge.php': 5,
  'src/Core/Events/CaptchaPassed.php': 5,
  'src/Core/Actions/SyncEdge.php': 7,
  'src/Core/Actions/KeepOffEdge.php': 7,
  'src/Core/Events/EdgeSynced.php': 7,
  // What the detection stages (stage 2) need from the components (3) and
  // storage (4) stages: the in-memory stores their tests run on, and the
  // helpers those import.
  'src/Core/Components/Glob.php': 2,
  'src/Core/Storage/InMemoryCounterStore.php': 2,
  'src/Core/Storage/InMemoryRuleRepository.php': 2,
  'src/Core/Storage/Paging.php': 2,
  'src/Core/Storage/Pool.php': 2,
  // Edge state stores.
  'src/Core/Storage/EdgeStateValues.php': 7,
  'src/Core/Storage/InMemoryEdgeStateRepository.php': 7,
  'src/Core/Storage/Pdo/PdoEdgeStateRepository.php': 7,
  // Tests without a single subject.
  'tests/Core/Alerts/SendersTest.php': 6,
  'tests/Core/Edge/EdgeValuesTest.php': 7,
  'tests/Core/Storage/InMemoryStoresTest.php': 4,
  'tests/Core/Storage/PdoStoresTest.php': 4,
  'tests/Core/PlainPhpAlertsTest.php': 8,
  'tests/Core/PlainPhpEdgeTest.php': 8,
  'tests/Core/PlainPhpSetupTest.php': 8,
  'tests/Core/ReleaseTest.php': 8,
  'tests/Core/CoverageEdgesTest.php': 8,
  // Fakes: the earliest stage of the tests that use them.
  'tests/Core/Fakes/ArrayCache.php': 1,
  'tests/Core/Fakes/FakeResolver.php': 1,
  'tests/Core/Fakes/LogoFiles.php': 1,
  'tests/Core/Fakes/RecordingDispatcher.php': 2,
  'tests/Core/Fakes/ReversingSecretBox.php': 6,
  'tests/Core/Fakes/TestDatabases.php': 4,
  'tests/Core/Fakes/Pipelines.php': 3,
  'tests/Core/Fakes/FakeCaptcha.php': 5,
  'tests/Core/Fakes/FakeFormPoster.php': 5,
  'tests/Core/Fakes/FakeHttpClient.php': 6,
  'tests/Core/Fakes/RecordingSender.php': 6,
  'tests/Core/Fakes/FakeAwsWaf.php': 7,
  'tests/Core/Fakes/FakeAzure.php': 7,
  'tests/Core/Fakes/FakeCloudflare.php': 7,
  'tests/Core/Fakes/FakeEdge.php': 7,
  'tests/Core/Fakes/FakeGoogleCloud.php': 7,
  'tests/Core/Fakes/ReadCountingRules.php': 7,
  'tests/Core/Fakes/ScriptedEdgeHttp.php': 7,
};

/** PHP class names that change in TypeScript (see PORTING.md). */
const RENAMES: Readonly<Record<string, string>> = {
  Psr18FormPoster: 'FetchFormPoster',
  Psr18WebhookPoster: 'FetchWebhookPoster',
  Psr18EdgeHttp: 'FetchEdgeHttp',
  PdoCounterStore: 'SqlCounterStore',
  PdoEdgeStateRepository: 'SqlEdgeStateRepository',
  PdoLogRepository: 'SqlLogRepository',
  PdoRuleRepository: 'SqlRuleRepository',
  PdoSchema: 'SqlSchema',
  PdoSettingsRepository: 'SqlSettingsRepository',
  PdoStores: 'SqlStores',
  SimpleCacheCounterStore: 'CacheCounterStore',
  PlainPhpAlerts: 'PlainNodeAlerts',
  PlainPhpEdge: 'PlainNodeEdge',
  PlainPhpSetup: 'PlainNodeSetup',
};

/** Targets that the general rules below would place elsewhere. */
const TARGETS: Readonly<Record<string, string>> = {
  // Tests the SQL stores, so it sits next to them.
  'tests/Core/Storage/PdoStoresTest.php': 'test/storage/sql/sql-stores.test.ts',
};

/** PHP folder names that change in TypeScript. */
const FOLDER_RENAMES: Readonly<Record<string, string>> = {
  Pdo: 'sql',
  SimpleCache: 'cache',
};

/** `BarBaz` -> `bar-baz`, `AwsSigV4` -> `aws-sig-v4`, `proof-of-work` stays. */
export function kebab(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();
}

function folderOf(segments: readonly string[]): string {
  return segments.map((segment) => FOLDER_RENAMES[segment] ?? kebab(segment)).join('/');
}

function splitName(file: string): { base: string; extension: string } {
  const dot = file.lastIndexOf('.');

  return { base: file.slice(0, dot), extension: file.slice(dot + 1) };
}

/** The src/Core file a PHP test file tests, or null when it has no single subject. */
export function subjectOf(testPath: string, phpPaths: readonly string[]): string | null {
  const match = /\/([A-Za-z0-9]+)Test\.php$/.exec(testPath);

  if (match === null) {
    return null;
  }

  const subjects = phpPaths.filter((path) => path.startsWith('src/Core/') && path.endsWith(`/${String(match[1])}.php`));

  return subjects.length === 1 ? (subjects[0] ?? null) : null;
}

/** The planned TypeScript path for a PHP file. */
export function targetOf(phpPath: string, phpPaths: readonly string[]): string {
  const fixed = TARGETS[phpPath];

  if (fixed !== undefined) {
    return fixed;
  }

  const segments = phpPath.split('/');
  const file = segments.pop() ?? '';
  const { base, extension } = splitName(file);
  const name = kebab(RENAMES[base] ?? base);

  if (phpPath.startsWith('src/Core/')) {
    const folder = folderOf(segments.slice(2));
    const prefix = folder === '' ? 'src' : `src/${folder}`;

    // Browser assets (.js / .css) become string-constant modules.
    return extension === 'php' ? `${prefix}/${name}.ts` : `${prefix}/${kebab(base)}.ts`;
  }

  if (segments[2] === 'Fakes') {
    return `test/fakes/${name}.ts`;
  }

  // A test mirrors its subject's place in src/; otherwise its PHP folder.
  const subject = subjectOf(phpPath, phpPaths);
  const bare = base.replace(/Test$/, '');
  const testName = kebab(RENAMES[bare] ?? bare);

  if (subject !== null) {
    return targetOf(subject, phpPaths)
      .replace(/^src\//, 'test/')
      .replace(/\.ts$/, '.test.ts');
  }

  const folder = folderOf(segments.slice(2));

  return folder === '' ? `test/${testName}.test.ts` : `test/${folder}/${testName}.test.ts`;
}

/** The stage of a PHP file according to the stage plan. */
export function stageOf(phpPath: string, phpPaths: readonly string[]): number {
  const override = FILE_STAGES[phpPath];

  if (override !== undefined) {
    return override;
  }

  if (phpPath.startsWith('tests/Core/')) {
    const subject = subjectOf(phpPath, phpPaths);

    if (subject === null) {
      throw new Error(`No stage for ${phpPath}: it has no single subject and no entry in FILE_STAGES`);
    }

    return stageOf(subject, phpPaths);
  }

  const stage = FOLDER_STAGES[phpPath.split('/')[2] ?? ''];

  if (stage === undefined) {
    throw new Error(`No stage for ${phpPath}: add its folder to FOLDER_STAGES or the file to FILE_STAGES`);
  }

  return stage;
}
