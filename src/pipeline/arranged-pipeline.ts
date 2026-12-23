import type { AppRoutes } from '../contracts/app-routes.js';
import type { Clock } from '../contracts/clock.js';
import type { ComponentRepository } from '../contracts/component-repository.js';
import type { CounterStore } from '../contracts/counter-store.js';
import type { HostnameResolver } from '../contracts/hostname-resolver.js';
import type { RuleRepository } from '../contracts/rule-repository.js';
import type { TrapFile } from '../honeypot/trap-file.js';
import type { TrapSet } from '../honeypot/trap-set.js';
import { runStage } from '../inspection/inspection-pipeline.js';
import type { PipelineRunner } from '../inspection/pipeline-runner.js';
import { isResettable } from '../inspection/resettable.js';
import type { Stage } from '../inspection/stage.js';
import { Verdict } from '../inspection/verdict.js';
import type { Visitor } from '../inspection/visitor.js';
import type { Settings } from '../settings/settings.js';
import type { SettingsLoader } from '../settings/settings-loader.js';
import { InMemoryComponentRepository } from '../storage/in-memory-component-repository.js';
import { sha256Hex } from '../support/crypto.js';
import { BuiltinStageFactory } from './builtin-stage-factory.js';
import { PipelineCatalog } from './pipeline-catalog.js';
import type { PipelineLayout } from './pipeline-layout.js';
import { StageRegistry, type StageMap } from './stage-registry.js';

/** What an ArrangedPipeline runs and reads. */
export interface ArrangedPipelineOptions {
  /** Reads the settings in force: the same the admin panel reads. */
  settings: SettingsLoader;
  /** The app's stages by id, in their default order: StageRegistry.DEFAULT (the PHP package's config/shieldon.php) by default. */
  stages?: StageMap;
  /** The components built in the panel: this process's memory by default (InMemoryComponentRepository). */
  components?: ComponentRepository;
  /** The stored rules, for the stored rules' stage. */
  rules: RuleRepository;
  /** The filters' and the trusted crawlers' counters. */
  counters: CounterStore;
  clock: Clock;
  /** The DNS lookups of the reverse-DNS and trusted-crawler stages: a SystemResolver by default. */
  resolver?: HostnameResolver;
  /** The honeypot's traps; without them the honeypot lets every request through. */
  traps?: TrapFile | TrapSet;
  /** The app's routes, which win over a scanner probe's pattern. */
  routes?: AppRoutes;
}

/** The pipeline in force for a request: what it was built from, and its stages. */
export interface ArrangedState {
  /** A stamp of the stored settings and of the components switched on: it changes with any change to them. */
  readonly version: string;
  readonly settings: Settings;
  /** The layout the stages were built for (the components switched on only). */
  readonly layout: PipelineLayout;
  /** The stages switched on, built, in the order they run. */
  readonly stages: readonly Stage[];
}

interface Built extends ArrangedState {
  /** The stamp of the stored settings alone. */
  readonly stored: string;
}

/**
 * The firewall's pipeline as the admin panel arranges it: the app's
 * stages (registered by id, each built only while it is switched on),
 * Shieldon's own stages built from the settings, and the components built
 * in the panel, in the order and with the switches the Rule components
 * page stored (PipelineCatalog, PipelineLayout).
 *
 * Each request reads the stored settings (one read of the settings store)
 * and, when a component is switched on, the components' version. The
 * stages are built again only when either has changed since the last
 * build, so a change made on the panel, by this process or any other
 * sharing the store, is in force from the next request, without a
 * restart, and the stages are reused while nothing changes. Requests that
 * arrive while a build runs wait for that build rather than starting
 * their own; a build that fails is not kept, and the next request tries
 * again. A build from a read older than the one in place is used for its
 * own request but not kept, so a slow read cannot bring back an older
 * pipeline.
 */
export class ArrangedPipeline implements PipelineRunner {
  readonly settings: SettingsLoader;

  readonly catalog: PipelineCatalog;

  private built: Built | null = null;

  /** The read each current() call starts with, numbered in order: a build from an older read never replaces one from a newer read. */
  private reads = 0;

  /** The number of the read `built` comes from. */
  private builtRead = 0;

  private pending: { readonly version: string; readonly promise: Promise<Built> } | null = null;

  /**
   * @throws {InvalidArgumentError} when `stages` does not fit (StageRegistry.from()).
   */
  constructor(options: ArrangedPipelineOptions) {
    this.settings = options.settings;
    this.catalog = new PipelineCatalog(
      StageRegistry.from(options.stages ?? StageRegistry.DEFAULT),
      options.components ?? new InMemoryComponentRepository(),
      new BuiltinStageFactory({
        rules: options.rules,
        counters: options.counters,
        clock: options.clock,
        ...(options.resolver === undefined ? {} : { resolver: options.resolver }),
        ...(options.traps === undefined ? {} : { traps: options.traps }),
        ...(options.routes === undefined ? {} : { routes: options.routes }),
      }),
    );
  }

  /**
   * The pipeline in force now: built again when the stored settings or
   * the components switched on changed since the last build.
   *
   * @throws {InvalidArgumentError} (rejects) when a setting does not fit.
   * @throws {InvalidComponentError} (rejects) when a component switched on does not fit.
   */
  async current(): Promise<ArrangedState> {
    const read = ++this.reads;
    const stored = await this.settings.stored();
    const stamp = sha256Hex(JSON.stringify([...stored]));
    const last = this.built;
    const settings = last?.stored === stamp ? last.settings : this.settings.resolve(stored);
    const components =
      PipelineCatalog.componentsOn(settings).length === 0 ? '' : await this.catalog.components.version();
    const version = sha256Hex(`${stamp}|${components}`).slice(0, 32);

    if (last?.version === version) {
      return last;
    }

    if (this.pending?.version === version) {
      return this.pending.promise;
    }

    const promise = this.build(version, stamp, settings);
    const pending = { version, promise };
    this.pending = pending;

    try {
      const built = await promise;

      // A request that read the store before a change may build after a
      // newer build: only the build from the newer read is kept.
      if (read > this.builtRead) {
        this.built = built;
        this.builtRead = read;
      }

      return built;
    } finally {
      if (this.pending === pending) {
        this.pending = null;
      }
    }
  }

  /**
   * The verdict of the first stage in force that decides, or
   * Verdict.undecided() when every stage passes (InspectionPipeline.inspect()).
   *
   * @throws {TypeError} (rejects) when a stage returns something other than a Verdict or null.
   */
  async inspect(visitor: Visitor): Promise<Verdict> {
    for (const stage of (await this.current()).stages) {
      const verdict = await runStage(stage, visitor);

      if (verdict !== null) {
        return verdict;
      }
    }

    return Verdict.undecided();
  }

  /** Reset the counts every Resettable stage in force keeps for the visitor, after they passed a challenge. */
  async reset(visitor: Visitor): Promise<void> {
    for (const stage of (await this.current()).stages) {
      if (isResettable(stage)) {
        await stage.reset(visitor);
      }
    }
  }

  private async build(version: string, stored: string, settings: Settings): Promise<Built> {
    const layout = await this.catalog.running(settings);
    const stages = Object.freeze(await this.catalog.stages(layout, settings));

    return Object.freeze({ version, stored, settings, layout, stages });
  }
}
