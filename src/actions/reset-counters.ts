import type { EventDispatcherInterface } from '../contracts/event-dispatcher.js';
import { CountersReset } from '../events/counters-reset.js';
import type { InspectionPipeline } from '../inspection/inspection-pipeline.js';
import { Visitor } from '../inspection/visitor.js';

/**
 * An administrator starts the filter counts of an IP address over, as a
 * solved challenge does (ResolveChallenge): every Resettable stage forgets
 * what it counted for the address's client (the address, or its IPv6
 * network) in its current windows.
 *
 * Stored rules are not touched; UnbanIp lifts a ban.
 */
export class ResetCounters {
  constructor(
    private readonly pipeline: InspectionPipeline,
    private readonly events: EventDispatcherInterface | null = null,
  ) {
    Object.freeze(this);
  }

  /**
   * @throws {InvalidArgumentError} (rejects) when the IP is not valid.
   */
  async run(ip: string): Promise<void> {
    const visitor = new Visitor(ip);

    await this.pipeline.reset(visitor);
    await this.events?.dispatch(new CountersReset(visitor.ip));
  }
}
