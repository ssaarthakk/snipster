import { useState } from 'react';
import { Alerts } from './screens/Alerts.tsx';
import { Channels } from './screens/Channels.tsx';
import { Checks } from './screens/Checks.tsx';
import { Clips } from './screens/Clips.tsx';
import { Home } from './screens/Home.tsx';
import { Posts } from './screens/Posts.tsx';
import { Queue } from './screens/Queue.tsx';
import { Settings } from './screens/Settings.tsx';
import { Sources } from './screens/Sources.tsx';
import { Stats } from './screens/Stats.tsx';

const SCREENS = [
  ['home', 'Home'],
  ['queue', 'Queue'],
  ['clips', 'Clips'],
  ['posts', 'Posts'],
  ['stats', 'Stats'],
  ['sources', 'Sources'],
  ['channels', 'Channels'],
  ['alerts', 'Alerts'],
  ['settings', 'Settings'],
  ['checks', 'Startup checks'],
] as const;

type Screen = (typeof SCREENS)[number][0];

export function App() {
  const [screen, setScreen] = useState<Screen>('home');
  return (
    <div className="flex min-h-screen bg-neutral-950 text-neutral-100">
      <nav className="w-48 shrink-0 space-y-1 border-neutral-800 border-r p-4">
        <h1 className="mb-6 font-semibold text-xl">Snipster</h1>
        {SCREENS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setScreen(key)}
            className={`block w-full rounded-md px-3 py-2 text-left text-sm ${screen === key ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:bg-neutral-900'}`}
          >
            {label}
          </button>
        ))}
      </nav>
      <main className="min-w-0 flex-1 p-8">
        <h2 className="mb-6 font-semibold text-2xl">
          {SCREENS.find(([key]) => key === screen)?.[1]}
        </h2>
        {screen === 'home' && <Home onQueued={() => setScreen('queue')} />}
        {screen === 'queue' && <Queue />}
        {screen === 'clips' && <Clips />}
        {screen === 'posts' && <Posts />}
        {screen === 'stats' && <Stats />}
        {screen === 'sources' && <Sources />}
        {screen === 'channels' && <Channels />}
        {screen === 'alerts' && <Alerts />}
        {screen === 'settings' && <Settings />}
        {screen === 'checks' && <Checks />}
      </main>
    </div>
  );
}
