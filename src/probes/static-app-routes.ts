import type { AppRoutes } from '../contracts/app-routes.js';
import type { Visitor } from '../inspection/visitor.js';
import { ProbeCatalogue } from './probe-catalogue.js';

/**
 * The app's routes as a list of the paths it serves, written as
 * ProbePattern writes them ("/info.php", "/admin/", "**\/status.json"), for
 * a platform without a router to ask: ProbeRule lets a path of the list
 * through, whatever a pattern of the catalogue says.
 *
 * It holds a catalogue of one group, so a path is compared as the probes
 * are: decoded, resolved, in lower case.
 *
 * Unlike the catalogue's exceptions, which say a path is never a probe
 * for whatever reason (a page the web server serves without the app, an
 * old link kept alive), this says which paths are the app's own: a
 * ProbeRule built without it takes only the exceptions for those. The
 * effect on a request is the same; keeping the app's paths here leaves
 * the exceptions to say why the others pass.
 */
export class StaticAppRoutes implements AppRoutes {
  private readonly paths: ProbeCatalogue;

  /**
   * @param paths The paths the app serves, as patterns.
   *
   * @throws {InvalidProbePatternError} when a path does not fit the patterns' syntax.
   */
  constructor(paths: Iterable<string>) {
    this.paths = new ProbeCatalogue({ app: [...paths] });
    Object.freeze(this);
  }

  /** The pattern of the list that takes the visitor's path, or null. */
  answering(visitor: Visitor): string | null {
    return this.paths.find(visitor.normalizedPath)?.pattern ?? null;
  }
}
