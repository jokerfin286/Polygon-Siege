export const LEADERBOARD_REFRESH_MS = 5_000;
type Browser = {
  window: Pick<Window, 'addEventListener' | 'removeEventListener' | 'setInterval' | 'clearInterval' | 'setTimeout' | 'clearTimeout'>;
  document: Pick<Document, 'addEventListener' | 'removeEventListener' | 'hidden'>;
  navigator: Pick<Navigator, 'onLine'>;
};
type Updates<T> = {
  loading: (value: boolean) => void; loaded: (snapshot: T) => boolean;
  failed: () => void; clearTones: () => void;
};
export function watchLeaderboard<T>(load: (signal: AbortSignal) => Promise<T>, update: Updates<T>,
  browser: Browser = { window, document, navigator }) {
  const { window: win, document: doc, navigator: nav } = browser;
  let active = true;
  let connected = nav.onLine !== false;
  let controller: AbortController | undefined;
  let expiry: number | undefined;
  function cancel() {
    const pending = controller;
    controller = undefined;
    pending?.abort();
    win.clearTimeout(expiry);
  }
  async function check(visibleFeedback = false) {
    if (!active || !connected || doc.hidden || controller) return;
    const pending = new AbortController();
    controller = pending;
    if (visibleFeedback) update.loading(true);
    function current() { return active && connected && !doc.hidden && controller === pending; }
    try {
      const snapshot = await load(pending.signal);
      if (!current()) return;
      win.clearTimeout(expiry);
      if (update.loaded(snapshot)) expiry = win.setTimeout(update.clearTones, 8_000);
    } catch {
      if (!current()) return;
      win.clearTimeout(expiry);
      update.clearTones();
      update.failed();
    } finally {
      if (controller === pending) {
        controller = undefined;
        update.loading(false);
      }
    }
  }
  function focus() {
    if (!active || !connected || doc.hidden) return;
    update.clearTones();
    if (controller) return;
    void check(true);
  }
  function visibility() {
    if (doc.hidden) { cancel(); update.clearTones(); update.loading(false); }
    else focus();
  }
  function offline() {
    connected = false;
    cancel(); update.clearTones(); update.failed(); update.loading(false);
  }
  function online() { connected = true; focus(); }
  if (connected) focus();
  else offline();
  const timer = win.setInterval(() => { void check(); }, LEADERBOARD_REFRESH_MS);
  doc.addEventListener('visibilitychange', visibility);
  win.addEventListener('focus', focus);
  win.addEventListener('offline', offline);
  win.addEventListener('online', online);
  return () => {
    active = false;
    cancel();
    win.clearInterval(timer);
    doc.removeEventListener('visibilitychange', visibility);
    win.removeEventListener('focus', focus);
    win.removeEventListener('offline', offline);
    win.removeEventListener('online', online);
  };
}
