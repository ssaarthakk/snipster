import { Button, Loaded } from '../components/ui.tsx';
import { useLiveLoad } from '../lib/use-live.ts';

const fetchAlerts = () => window.api.alerts();

export function Alerts() {
  const { load, set } = useLiveLoad(fetchAlerts, 'alerts');
  const dismiss = async (id: number) => {
    await window.api.dismissAlert(id);
    set((alerts) => alerts.filter((a) => a.id !== id));
  };
  return (
    <Loaded load={load}>
      {(alerts) =>
        alerts.length ? (
          <ul className="max-w-3xl space-y-2">
            {alerts.map((alert) => (
              <li
                key={alert.id}
                className="flex items-start gap-3 rounded-lg border border-neutral-800 p-3"
              >
                <div className="flex-1 space-y-1">
                  <p className="text-sm">{alert.message}</p>
                  <p className="text-neutral-500 text-xs">
                    {new Date(alert.createdAt).toLocaleString()}
                  </p>
                </div>
                <Button onClick={() => void dismiss(alert.id)}>Dismiss</Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-neutral-400">No alerts.</p>
        )
      }
    </Loaded>
  );
}
