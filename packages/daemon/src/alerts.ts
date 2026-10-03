// Raising an alert: stored (at most once an hour each), then sent to the app for a desktop
// notification and to refresh its Alerts screen.
import type { DatabaseSync } from 'node:sqlite';
import { addAlert } from '@snipster/core';
import type { DaemonEvent } from '@snipster/shared';

export type Notify = {
  readonly db: DatabaseSync;
  readonly now: () => Date;
  readonly publish: (event: DaemonEvent) => void;
};

export function raise(deps: Notify, kind: string, message: string): void {
  const alert = addAlert(deps.db, { kind, message }, deps.now());
  if (alert) {
    deps.publish({ type: 'alert', alert });
    deps.publish({ type: 'changed', what: 'alerts' });
  }
}
