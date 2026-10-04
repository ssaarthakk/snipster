// The alerts drawer (the bell in the sidebar): reconnect requests, failed jobs, Shorts to publish
// in Studio, learned styles. Each links to the screen that deals with it.
import type { Alert } from '@snipster/shared';
import { ago, alertLook } from '../lib/alerts.ts';
import type { Go } from '../lib/screens.ts';
import { fetches, useLiveLoad } from '../lib/use-live.ts';
import { loaded } from '../lib/use-load.ts';
import { Icon } from './icons.tsx';
import { Overlay } from './overlay.tsx';
import { Button } from './ui.tsx';

const TEXT = {
  ok: 'text-ok',
  warn: 'text-warn',
  bad: 'text-bad',
  accent: 'text-accent-ink',
  neutral: 'text-fg2',
};

function AlertRow({
  alert,
  onDismiss,
  go,
}: {
  readonly alert: Alert;
  readonly onDismiss: () => void;
  readonly go: Go;
}) {
  const look = alertLook(alert.kind);
  return (
    <div className="flex gap-3.5 border-line border-b px-6 py-4">
      <span className={`mt-0.5 ${TEXT[look.tone]}`}>
        <Icon name={look.icon} className="size-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium leading-snug">{alert.message}</p>
        <div className="mt-2.5 flex items-center gap-1">
          {look.action && (
            <Button
              small
              onClick={() => look.action && go(look.action.screen, look.action.section)}
            >
              {look.action.label}
            </Button>
          )}
          <Button variant="ghost" small onClick={onDismiss}>
            Dismiss
          </Button>
          <span className="ml-auto text-[12px] text-fg3">{ago(alert.createdAt, new Date())}</span>
        </div>
      </div>
    </div>
  );
}

const NoAlerts = () => (
  <div className="px-6 py-16 text-center text-fg2">
    <Icon name="bell" className="mx-auto size-6 text-fg3" />
    <p className="mt-3">
      No alerts. You'll see reconnect requests, failed jobs and new learned styles here.
    </p>
  </div>
);

export function AlertsDrawer({ onClose, go }: { readonly onClose: () => void; readonly go: Go }) {
  const { load, set } = useLiveLoad(fetches.alerts, 'alerts');
  const alerts = loaded(load) ?? [];
  const dismiss = async (ids: readonly number[]) => {
    await Promise.all(ids.map((id) => window.api.dismissAlert(id)));
    set((current) => current.filter((a) => !ids.includes(a.id)));
  };
  const open: Go = (to, section) => {
    onClose();
    go(to, section);
  };
  return (
    <Overlay kind="drawer" label="Alerts" onClose={onClose}>
      <div className="flex h-16 shrink-0 items-center justify-between border-line border-b px-6">
        <h2 className="font-semibold text-[16px]">Alerts</h2>
        <div className="flex items-center gap-1">
          {alerts.length > 0 && (
            <Button variant="ghost" small onClick={() => void dismiss(alerts.map((a) => a.id))}>
              Dismiss all
            </Button>
          )}
          <Button variant="icon" icon="x" aria-label="Close" onClick={onClose} />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        {alerts.length ? (
          alerts.map((alert) => (
            <AlertRow
              key={alert.id}
              alert={alert}
              go={open}
              onDismiss={() => void dismiss([alert.id])}
            />
          ))
        ) : (
          <NoAlerts />
        )}
      </div>
    </Overlay>
  );
}
