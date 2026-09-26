import { useEffect, useState } from 'react';

export function App() {
  const [reply, setReply] = useState('…');

  useEffect(() => {
    window.api.ping().then(setReply, (error: unknown) => setReply(`error: ${String(error)}`));
  }, []);

  return (
    <main className="flex h-screen flex-col items-center justify-center gap-2 bg-neutral-950 text-neutral-100">
      <h1 className="font-semibold text-2xl">Snipster</h1>
      <p className="text-neutral-400">
        ping → <span data-testid="ping-reply">{reply}</span>
      </p>
    </main>
  );
}
