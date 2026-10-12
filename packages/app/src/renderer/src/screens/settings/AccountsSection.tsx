// Accounts: each niche's YouTube channel (connect, reconnect, disconnect), the Google client file,
// and the Twitch app. Secrets never come back to the app: it only shows whether they're saved.
import type { Channel } from '@snipster/shared';
import { useState } from 'react';
import { Icon } from '../../components/icons.tsx';
import { Confirm } from '../../components/overlay.tsx';
import { useRun } from '../../components/toast.tsx';
import { Badge, Button } from '../../components/ui.tsx';
import { capital } from '../../lib/text.ts';
import { useLiveLoad } from '../../lib/use-live.ts';
import { loaded } from '../../lib/use-load.ts';
import { DriveRow } from './DriveRow.tsx';
import { Row, Section } from './parts.tsx';

const fetchData = async () => ({
  niches: await window.api.niches(),
  channels: await window.api.channels(),
  credentials: await window.api.credentials(),
});

function ChannelState({ channel }: { readonly channel: Channel | undefined }) {
  if (!channel) {
    return <Badge tone="neutral">Not connected</Badge>;
  }
  return channel.status === 'needs_reconnect' ? (
    <Badge tone="warn" icon="warn">
      Needs reconnect
    </Badge>
  ) : (
    <Badge tone="ok" icon="okc">
      Connected
    </Badge>
  );
}

function ChannelButtons({
  niche,
  channel,
  title,
}: {
  readonly niche: string;
  readonly channel: Channel | undefined;
  readonly title: string;
}) {
  const run = useRun();
  const [asking, setAsking] = useState(false);
  const broken = channel?.status === 'needs_reconnect';
  const connect = () =>
    run(
      async () => window.api.openExternal(await window.api.connectChannel(niche)),
      'Google’s sign-in opened in your browser',
    );
  const disconnect = () =>
    run(() => window.api.disconnectChannel(niche), `${title} disconnected`, 'channels');
  return (
    <div className="mt-5 flex gap-2">
      {(!channel || broken) && (
        <Button variant="primary" small onClick={() => void connect()}>
          {channel ? 'Reconnect' : 'Connect'}
        </Button>
      )}
      {channel && (
        <Button variant={broken ? 'ghost' : 'secondary'} small onClick={() => setAsking(true)}>
          Disconnect
        </Button>
      )}
      {asking && (
        <Confirm
          title={`Disconnect ${title}?`}
          ok="Disconnect"
          danger
          onConfirm={() => void disconnect()}
          onClose={() => setAsking(false)}
        >
          Snipster stops uploading to this channel and reading its stats. Scheduled Shorts for it
          stay in the schedule.
        </Confirm>
      )}
    </div>
  );
}

function ChannelCard({
  niche,
  channel,
}: {
  readonly niche: string;
  readonly channel: Channel | undefined;
}) {
  const title = channel?.title ?? `${capital(niche)} channel`;
  return (
    <div className="card p-5">
      <div className="flex items-center gap-3">
        <span className="inline-flex size-9 items-center justify-center rounded-lg bg-fg/5 text-fg2">
          <Icon name="youtube" className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{title}</div>
          <div className="text-[12.5px] text-fg3">For the {niche} Shorts</div>
        </div>
        <ChannelState channel={channel} />
      </div>
      {channel?.pausedUntil && (
        <p className="mt-3 text-[12.5px] text-warn">
          Waiting out the YouTube upload limit until{' '}
          {new Date(channel.pausedUntil).toLocaleString()}.
        </p>
      )}
      <ChannelButtons niche={niche} channel={channel} title={title} />
    </div>
  );
}

function TwitchForm({ onSaved }: { readonly onSaved: () => void }) {
  const [client, setClient] = useState({ clientId: '', clientSecret: '' });
  const run = useRun();
  const save = () =>
    run(async () => window.api.saveTwitchClient(client).then(onSaved), 'Saved the Twitch app');
  return (
    <div className="mt-4 grid grid-cols-[1fr_1fr_auto] items-end gap-3">
      <input
        className="field font-mono !text-[13px]"
        placeholder="Client ID"
        aria-label="Client ID"
        value={client.clientId}
        onChange={(e) => setClient({ ...client, clientId: e.target.value })}
      />
      <input
        className="field font-mono !text-[13px]"
        type="password"
        placeholder="Client secret"
        aria-label="Client secret"
        value={client.clientSecret}
        onChange={(e) => setClient({ ...client, clientSecret: e.target.value })}
      />
      <Button
        variant="primary"
        small
        disabled={!client.clientId || !client.clientSecret}
        onClick={() => void save()}
      >
        Save
      </Button>
    </div>
  );
}

function TwitchApp({ saved, onSaved }: { readonly saved: boolean; readonly onSaved: () => void }) {
  const [editing, setEditing] = useState(!saved);
  return (
    <div className="px-5 py-4">
      <div className="flex items-center justify-between gap-6">
        <div>
          <div className="font-medium">Twitch app credentials</div>
          <div className="mt-0.5 text-[13px] text-fg2">
            From dev.twitch.tv. Used to find new Twitch streams.
          </div>
        </div>
        {saved && !editing && (
          <div className="flex items-center gap-3">
            <Badge tone="ok" icon="okc">
              Saved
            </Badge>
            <Button small onClick={() => setEditing(true)}>
              Replace
            </Button>
          </div>
        )}
      </div>
      {editing && (
        <TwitchForm
          onSaved={() => {
            setEditing(false);
            onSaved();
          }}
        />
      )}
    </div>
  );
}

function GoogleClient({
  saved,
  onSaved,
}: {
  readonly saved: boolean;
  readonly onSaved: () => void;
}) {
  const run = useRun();
  const pick = () =>
    run(async () => {
      if (await window.api.pickGoogleClient()) {
        onSaved();
      }
    }, 'Google client saved');
  return (
    <Row
      label="Google client file"
      hint="The OAuth client JSON from Google Cloud. Needed to connect channels. It stays on this PC."
    >
      <div className="flex items-center gap-3">
        {saved ? (
          <Badge tone="ok" icon="okc">
            Saved
          </Badge>
        ) : (
          <Badge tone="warn">Missing</Badge>
        )}
        <Button small onClick={() => void pick()}>
          {saved ? 'Replace' : 'Choose file'}
        </Button>
      </div>
    </Row>
  );
}

export function AccountsSection() {
  const { load, reload } = useLiveLoad(fetchData, 'channels');
  const data = loaded(load);
  if (!data) {
    return null;
  }
  return (
    <Section id="accounts" title="Accounts">
      <div className="grid grid-cols-2 gap-4">
        {data.niches.map((niche) => (
          <ChannelCard
            key={niche}
            niche={niche}
            channel={data.channels.find((c) => c.niche === niche)}
          />
        ))}
      </div>
      <div className="card mt-4">
        <GoogleClient saved={data.credentials.google} onSaved={() => void reload()} />
        <TwitchApp saved={data.credentials.twitch} onSaved={() => void reload()} />
        <DriveRow connected={data.credentials.drive} />
      </div>
    </Section>
  );
}
