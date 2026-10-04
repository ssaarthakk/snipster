// Dark or light. Kept in this window's storage: it's how the app looks to you, not a setting the
// daemon needs.
export type Theme = 'dark' | 'light';

const KEY = 'snipster.theme';

export function readTheme(): Theme {
  try {
    return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark'; // storage unavailable: the default look
  }
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Storage unavailable: the theme still applies until the app restarts.
  }
}
