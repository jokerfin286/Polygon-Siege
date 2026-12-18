import { useCallback, useEffect, useMemo, useState } from 'react';
import { PRESTIGE, type PrestigeKind } from '../game/prestige.ts';
import type { Meta } from '../game/meta.ts';

const winterTab = { winterColor2026: 'color', winterArena2026: 'location', winterTrail2026: 'style' } as const;
const resetTab = { skin: 'color', arena: 'location', trail: 'style', upgrade: 'shop' } as const satisfies Record<PrestigeKind, string>;
export type ArmoryNewsTab = typeof winterTab[keyof typeof winterTab] | typeof resetTab[PrestigeKind] | 'cores';
type Seen = { items: string[]; cases: number };
const validItems = new Set([...Object.keys(winterTab), ...PRESTIGE.map(item => item.id)]);
const merge = (a: Seen, b: Seen): Seen => ({
  items: [...new Set([...a.items, ...b.items])],
  cases: Math.max(a.cases, b.cases),
});

function read(key: string): Seen | null {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items) ||
      !Number.isSafeInteger(raw.cases) || raw.cases < 0) return null;
    return { items: raw.items.slice(0, validItems.size).filter((id: string) => validItems.has(id)), cases: raw.cases };
  } catch { return null; }
}

function persist(key: string, value: Seen) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* UX preference only. */ }
}

export function armoryItemTabs(meta: Meta): Map<string, ArmoryNewsTab> {
  const items = new Map<string, ArmoryNewsTab>();
  for (const id of Object.keys(winterTab) as (keyof typeof winterTab)[]) {
    if (meta[id] === true) items.set(id, winterTab[id]);
  }
  for (const item of PRESTIGE) {
    if (meta.resetUnlocks?.includes(item.id)) items.set(item.id, resetTab[item.kind]);
  }
  return items;
}

export function useArmoryNews(owner: string | null, meta: Meta, freeCases: number, earnedCases: number, ready = true) {
  const key = 'polygon-siege-armory-news-v1:' + (owner ? 'account:' + owner : 'guest');
  const items = useMemo(() => armoryItemTabs(meta), [meta]);
  const [stored, setStored] = useState<Seen | null>(() => read(key));
  useEffect(() => {
    if (!ready || stored) return;
    // The feature starts tracking new unlocks, not the existing collection at upgrade time.
    const baseline = read(key) ?? { items: [...items.keys()], cases: 0 };
    persist(key, baseline);
    setStored(baseline);
  }, [items, key, ready, stored]);
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key !== key) return;
      const next = read(key);
      if (next) setStored(previous => previous ? merge(previous, next) : next);
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [key]);
  const unread = new Set<ArmoryNewsTab>();
  if (ready && stored) {
    for (const [id, tab] of items) if (!stored.items.includes(id)) unread.add(tab);
    if (freeCases > 0 && earnedCases > stored.cases) unread.add('cores');
  }
  const markSeen = useCallback((tab: string) => {
    if (!ready || !stored) return;
    const viewed = [...items].filter(([, value]) => value === tab).map(([id]) => id);
    const cases = tab === 'cores' && freeCases > 0 ? earnedCases : 0;
    const latest = read(key);
    const next = merge(merge(stored, latest ?? stored), { items: viewed, cases });
    if (next.items.length === stored.items.length && next.cases === stored.cases) return;
    persist(key, next);
    setStored(next);
  }, [items, key, ready, stored, freeCases, earnedCases]);

  return { unread: [...unread], markSeen };
}
