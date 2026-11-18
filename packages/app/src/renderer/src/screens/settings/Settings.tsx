// Settings: one page with a section menu. The posting switch, autonomous mode, accounts and the
// theme apply at once; the rest is saved with the bar at the bottom (or Ctrl+S).
import type { Settings as AppSettings } from '@snipster/shared';
import { useEffect, useState } from 'react';
import { Page } from '../../components/page.tsx';
import { useToast } from '../../components/toast.tsx';
import { Button, Loaded } from '../../components/ui.tsx';
import { SECTIONS, type SectionId } from '../../lib/screens.ts';
import { announce, fetches, useLiveLoad } from '../../lib/use-live.ts';
import { errorText, updateSettings } from '../../lib/use-load.ts';
import { AccountsSection } from './AccountsSection.tsx';
import { AppSection, AutomationSection, ModelsSection, OutputSection } from './FormSections.tsx';
import { NarratorSection } from './NarratorSection.tsx';
import { PostingSection, tidy } from './PostingSection.tsx';
import { StorageSection } from './StorageSection.tsx';
import { SystemSection } from './SystemSection.tsx';

// What the form changes: everything but the two switches that save at once.
const formPart = (s: AppSettings) =>
  JSON.stringify({
    ...s,
    posting: { ...s.posting, paused: null },
    autonomy: { ...s.autonomy, enabled: null },
    clippingPaused: null,
  });

const scrollTo = (id: SectionId) =>
  document.getElementById(`set-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

function SectionMenu() {
  return (
    <nav
      aria-label="Settings sections"
      className="sticky top-[72px] w-[180px] shrink-0 self-start max-[1100px]:hidden"
    >
      {SECTIONS.map(([id, label]) => (
        <button
          key={id}
          type="button"
          onClick={() => scrollTo(id)}
          className="block h-[30px] w-full rounded-[7px] px-2.5 text-left text-[13px] text-fg2 transition-colors hover:bg-fg/5 hover:text-fg"
        >
          {label}
        </button>
      ))}
    </nav>
  );
}

function SaveBar({
  onSave,
  onDiscard,
}: {
  readonly onSave: () => void;
  readonly onDiscard: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        onSave();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSave]);
  return (
    <div className="sheet-in hud sticky bottom-5 z-10 mx-auto mt-2 flex w-[min(560px,100%)] items-center gap-3 rounded-[12px] py-2 pr-2 pl-4">
      <span className="size-1.5 rounded-full bg-warn" />
      <span className="font-medium text-[13px]">Unsaved changes</span>
      <Button variant="ghost" className="ml-auto" onClick={onDiscard}>
        Discard
      </Button>
      <Button variant="primary" onClick={onSave}>
        Save changes
      </Button>
    </div>
  );
}

function SettingsForm({ saved }: { readonly saved: AppSettings }) {
  const [draft, setDraft] = useState(saved);
  const toast = useToast();
  const edit = { draft, change: setDraft };
  const save = async () => {
    try {
      // The switches save at once elsewhere: keep their latest values.
      const result = await updateSettings((current) => ({
        ...draft,
        posting: {
          ...draft.posting,
          slots: tidy(draft.posting.slots),
          paused: current.posting.paused,
        },
        autonomy: { ...draft.autonomy, enabled: current.autonomy.enabled },
        clippingPaused: current.clippingPaused,
      }));
      setDraft(result);
      announce('settings');
      toast('Settings saved');
    } catch (e) {
      toast(errorText(e));
    }
  };
  return (
    <div className="min-w-0 max-w-[820px] flex-1">
      <PostingSection paused={saved.posting.paused} edit={edit} />
      <AutomationSection enabled={saved.autonomy.enabled} edit={edit} />
      <ModelsSection {...edit} />
      <OutputSection {...edit} />
      <NarratorSection {...edit} />
      <AccountsSection />
      <SystemSection />
      <StorageSection />
      <AppSection {...edit} />
      {formPart(draft) !== formPart(saved) && (
        <SaveBar onSave={() => void save()} onDiscard={() => setDraft(saved)} />
      )}
    </div>
  );
}

export function Settings({ section }: { readonly section: SectionId | null }) {
  const { load, reload } = useLiveLoad(fetches.settings, 'settings');
  const ready = load.kind === 'ready';
  useEffect(() => {
    if (ready && section) {
      scrollTo(section);
    }
  }, [ready, section]);
  return (
    <Page title="Settings" wide>
      <div className="flex gap-8">
        <SectionMenu />
        <Loaded load={load} onRetry={() => void reload()}>
          {(saved) => <SettingsForm saved={saved} />}
        </Loaded>
      </div>
    </Page>
  );
}
