import type { EdgeBlocklist } from '../../src/contracts/edge-blocklist.js';
import { EdgeEntry } from '../../src/edge/edge-entry.js';
import { EdgeSet } from '../../src/edge/edge-set.js';
import { RuntimeError } from '../../src/errors.js';

/** One apply() call a FakeEdge was given. */
export interface FakeBatch {
  add: string[];
  remove: string[];
  duplicates?: string[];
}

/**
 * An edge firewall in memory, for EdgeSync: keeps its entries, counts the
 * batches, and can fail on a given apply() call or on read() (PHP
 * FakeEdge).
 */
export class FakeEdge implements EdgeBlocklist {
  readonly entries = new Map<string, EdgeEntry>();

  readonly batches: FakeBatch[] = [];

  /** Ids of items held twice, as read() reports them. */
  duplicates: string[] = [];

  failOnApply: number | null = null;

  failOnRead: unknown = null;

  constructor(
    private readonly size = 100,
    private readonly normalizer: ((entry: EdgeEntry) => EdgeEntry | null) | null = null,
  ) {}

  seed(ranges: readonly string[]): void {
    for (const range of ranges) {
      const entry = new EdgeEntry(range);
      this.entries.set(entry.cidr, entry);
    }
  }

  cidrs(): string[] {
    return [...this.entries.keys()];
  }

  provider(): string {
    return 'Fake';
  }

  batchSize(): number {
    return this.size;
  }

  normalize(entry: EdgeEntry): EdgeEntry | null {
    return this.normalizer === null ? entry : this.normalizer(entry);
  }

  read(): Promise<EdgeSet> {
    if (this.failOnRead !== null) {
      return Promise.reject(this.failOnRead as Error);
    }

    return Promise.resolve(
      new EdgeSet(this.entries.values(), { versions: { list: 'v1' }, duplicates: this.duplicates }),
    );
  }

  apply(current: EdgeSet, add: readonly EdgeEntry[], remove: readonly EdgeEntry[]): Promise<EdgeSet> {
    if (this.failOnApply === this.batches.length + 1) {
      return Promise.reject(new RuntimeError('apply failed'));
    }

    const batch: FakeBatch = { add: add.map((entry) => entry.cidr), remove: remove.map((entry) => entry.cidr) };

    if (current.duplicates().length > 0) {
      batch.duplicates = [...current.duplicates()];
      this.duplicates = this.duplicates.filter((id) => !current.duplicates().includes(id));
    }

    this.batches.push(batch);

    for (const entry of remove) {
      this.entries.delete(entry.cidr);
    }

    for (const entry of add) {
      this.entries.set(entry.cidr, entry);
    }

    return Promise.resolve(current.with(add, remove));
  }
}
