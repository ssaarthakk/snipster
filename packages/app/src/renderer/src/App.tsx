import { useCallback, useEffect, useState } from 'react';
import { AlertsDrawer } from './components/alerts-drawer.tsx';
import { ClipSheet } from './components/clip-sheet.tsx';
import { ScreenBoundary } from './components/error-boundary.tsx';
import { SetupScreen, showsSetup, useSetup } from './components/setup-screen.tsx';
import { ShortcutsSheet, useScreenKeys } from './components/shortcuts.tsx';
import { Sidebar } from './components/sidebar.tsx';
import type { Go, Screen, SectionId } from './lib/screens.ts';
import { dialogOpen, inField } from './lib/shortcuts.ts';
import { Home } from './screens/home/Home.tsx';
import { Posts } from './screens/posts/Posts.tsx';
import { Queue } from './screens/queue/Queue.tsx';
import { Research } from './screens/research/Research.tsx';
import { Review } from './screens/review/Review.tsx';
import { Settings } from './screens/settings/Settings.tsx';
import { Sources } from './screens/sources/Sources.tsx';
import { Stats } from './screens/stats/Stats.tsx';

type ContentProps = {
  readonly screen: Screen;
  readonly section: SectionId | null;
  readonly go: Go;
  readonly onClip: () => void;
};

function Content({ screen, section, go, onClip }: ContentProps) {
  switch (screen) {
    case 'home':
      return <Home go={go} onClip={onClip} />;
    case 'review':
      return <Review go={go} />;
    case 'queue':
      return <Queue onClip={onClip} />;
    case 'posts':
      return <Posts go={go} />;
    case 'stats':
      return <Stats go={go} />;
    case 'research':
      return <Research />;
    case 'sources':
      return <Sources />;
    case 'settings':
      return <Settings section={section} />;
  }
}

// Ctrl+V outside a text field opens "Clip a stream" with the pasted link.
function usePastedLink(open: (link: string) => void) {
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const text = event.clipboardData?.getData('text').trim() ?? '';
      if (text && !inField(event.target) && !dialogOpen()) {
        event.preventDefault();
        open(text);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [open]);
}

export function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [section, setSection] = useState<SectionId | null>(null);
  const go = useCallback<Go>((to, at) => {
    setScreen(to);
    setSection(at ?? null);
  }, []);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const showShortcuts = useCallback(() => setShortcutsOpen(true), []);
  useScreenKeys(go, showShortcuts);
  // The clip sheet's link (empty: opened from Home), or null while it's closed.
  const [clipLink, setClipLink] = useState<string | null>(null);
  usePastedLink(setClipLink);
  const setup = useSetup();
  if (showsSetup(setup)) {
    return <SetupScreen state={setup} />;
  }
  return (
    <div className="flex h-full">
      <Sidebar
        screen={screen}
        go={go}
        onAlerts={() => setAlertsOpen(true)}
        onShortcuts={showShortcuts}
      />
      <main key={screen} className="relative min-w-0 flex-1 overflow-y-auto">
        <ScreenBoundary>
          <Content screen={screen} section={section} go={go} onClip={() => setClipLink('')} />
        </ScreenBoundary>
      </main>
      {alertsOpen && <AlertsDrawer onClose={() => setAlertsOpen(false)} go={go} />}
      {shortcutsOpen && <ShortcutsSheet onClose={() => setShortcutsOpen(false)} />}
      {clipLink !== null && <ClipSheet link={clipLink} onClose={() => setClipLink(null)} />}
    </div>
  );
}
