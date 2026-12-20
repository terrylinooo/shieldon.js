import type { Alert } from '../../src/alerts/alert.js';
import type { AlertSender } from '../../src/contracts/alert-sender.js';

/** Keeps every alert, or rejects with what it is given (PHP RecordingSender). */
export class RecordingSender implements AlertSender {
  readonly alerts: Alert[] = [];

  constructor(private readonly failure: Error | null = null) {}

  send(alert: Alert): Promise<void> {
    if (this.failure !== null) {
      return Promise.reject(this.failure);
    }

    this.alerts.push(alert);

    return Promise.resolve();
  }

  subjects(): string[] {
    return this.alerts.map((alert) => alert.subject);
  }
}
