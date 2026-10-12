// Temporary (marketing samples via Drive): remove with the rest of the Drive delivery, see
// docs/plans/2026-10-11-marketing-drive-samples.md "Removing Drive later".
// Connecting your Google Drive, where approved Shorts from sources with posting off are uploaded.
import { useRun } from '../../components/toast.tsx';
import { Badge, Button } from '../../components/ui.tsx';
import { Row } from './parts.tsx';

export function DriveRow({ connected }: { readonly connected: boolean }) {
  const run = useRun();
  const connect = () =>
    run(
      async () => window.api.openExternal(await window.api.connectDrive()),
      'Google’s sign-in opened in your browser',
    );
  return (
    <Row
      label="Google Drive (marketing samples)"
      hint="Approved Shorts from sources with posting off are uploaded here."
    >
      <div className="flex items-center gap-3">
        {connected ? (
          <Badge tone="ok" icon="okc">
            Connected
          </Badge>
        ) : (
          <Badge tone="neutral">Not connected</Badge>
        )}
        <Button small onClick={() => void connect()}>
          {connected ? 'Reconnect' : 'Connect'}
        </Button>
      </div>
    </Row>
  );
}
