import type { Channel, CredentialsStatus } from '@snipster/shared';
import { useState } from 'react';
import { Button, ErrorText, Field, inputClass, Loaded } from '../components/ui.tsx';
import { useLiveLoad } from '../lib/use-live.ts';
import { errorText } from '../lib/use-load.ts';

type Data = { niches: string[]; channels: Channel[]; credentials: CredentialsStatus };

const fetchData = async (): Promise<Data> => ({
  niches: await window.api.niches(),
  channels: await window.api.channels(),
  credentials: await window.api.credentials(),
});

// Runs an action, showing its error (or a note) under the section.
function useAction() {
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const run = async (action: () => Promise<string | null>) => {
    try {
      const note = await action();
      setMessage(note ? { text: note, error: false } : null);
    } catch (e) {
      setMessage({ text: errorText(e), error: true });
    }
  };
  const view = message?.error ? (
    <ErrorText message={message.text} />
  ) : message ? (
    <p className="text-sky-300 text-sm">{message.text}</p>
  ) : null;
  return { run, view };
}

function GoogleClient({ has, onSaved }: { readonly has: boolean; readonly onSaved: () => void }) {
  const { run, view } = useAction();
  const pick = () =>
    run(async () => {
      const saved = await window.api.pickGoogleClient();
      if (saved) {
        onSaved();
      }
      return saved ? 'Saved the Google client.' : null;
    });
  return (
    <section className="space-y-2 rounded-lg border border-neutral-800 p-4">
      <h3 className="font-medium">Google API client {has ? '✓' : '✕'}</h3>
      <p className="text-neutral-400 text-sm">
        The JSON file of your Desktop OAuth client from Google Cloud (docs/guides/youtube-setup.md,
        step 2). It stays on this PC.
      </p>
      <Button onClick={() => void pick()}>
        {has ? 'Replace client file…' : 'Choose client file…'}
      </Button>
      {view}
    </section>
  );
}

function ChannelRow({
  niche,
  channel,
}: {
  readonly niche: string;
  readonly channel: Channel | undefined;
}) {
  const { run, view } = useAction();
  const connect = () =>
    run(async () => {
      await window.api.openExternal(await window.api.connectChannel(niche));
      return `Google's sign-in opened in your browser: pick the channel for ${niche}. The result shows here and in Alerts.`;
    });
  const disconnect = () =>
    run(async () => {
      await window.api.disconnectChannel(niche);
      return null;
    });
  const broken = channel?.status === 'needs_reconnect';
  return (
    <li className="space-y-2 rounded-lg border border-neutral-800 p-4">
      <div className="flex items-center gap-3">
        <span className="w-28 font-medium">{niche}</span>
        <span className={`text-sm ${broken ? 'text-amber-300' : 'text-neutral-300'}`}>
          {channel
            ? `${channel.title}${broken ? ' (login expired: reconnect)' : ''}`
            : 'not connected'}
        </span>
        {channel?.pausedUntil && (
          <span className="text-amber-300 text-xs">
            paused until {new Date(channel.pausedUntil).toLocaleString()} (YouTube's upload limit)
          </span>
        )}
        <div className="ml-auto flex gap-2">
          <Button tone="primary" onClick={() => void connect()}>
            {channel ? 'Reconnect' : 'Connect'}
          </Button>
          {channel && <Button onClick={() => void disconnect()}>Disconnect</Button>}
        </div>
      </div>
      {view}
    </li>
  );
}

function TwitchApp({ has, onSaved }: { readonly has: boolean; readonly onSaved: () => void }) {
  const [client, setClient] = useState({ clientId: '', clientSecret: '' });
  const { run, view } = useAction();
  const save = () =>
    run(async () => {
      await window.api.saveTwitchClient(client);
      setClient({ clientId: '', clientSecret: '' });
      onSaved();
      return 'Saved the Twitch app.';
    });
  return (
    <section className="space-y-3 rounded-lg border border-neutral-800 p-4">
      <h3 className="font-medium">Twitch app {has ? '✓' : '✕'}</h3>
      <p className="text-neutral-400 text-sm">
        For finding new Twitch VODs automatically (setup guide, step 4).
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Client ID">
          <input
            className={inputClass}
            value={client.clientId}
            onChange={(e) => setClient({ ...client, clientId: e.target.value })}
          />
        </Field>
        <Field label="Client secret">
          <input
            className={inputClass}
            type="password"
            value={client.clientSecret}
            onChange={(e) => setClient({ ...client, clientSecret: e.target.value })}
          />
        </Field>
      </div>
      <Button disabled={!client.clientId || !client.clientSecret} onClick={() => void save()}>
        Save Twitch app
      </Button>
      {view}
    </section>
  );
}

export function Channels() {
  const { load, reload } = useLiveLoad(fetchData, 'channels');
  return (
    <Loaded load={load}>
      {({ niches, channels, credentials }) => (
        <div className="max-w-3xl space-y-6">
          <GoogleClient has={credentials.google} onSaved={() => void reload()} />
          <section className="space-y-2">
            <h3 className="font-medium">YouTube channel per niche</h3>
            <ul className="space-y-2">
              {niches.map((niche) => (
                <ChannelRow
                  key={niche}
                  niche={niche}
                  channel={channels.find((c) => c.niche === niche)}
                />
              ))}
            </ul>
          </section>
          <TwitchApp has={credentials.twitch} onSaved={() => void reload()} />
        </div>
      )}
    </Loaded>
  );
}
