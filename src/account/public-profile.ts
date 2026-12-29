import { useEffect, useState } from 'react';
import { SHAPES } from '../game/defs';
import { readRankedBuild, type RankedBuild } from '../ranking/public-build';
import type { PublicProfileMedal } from '../ProfileAwards';
import { request } from './api';

const MEDALS = new Set<string>(['owner-admin', 'owner-creator', 'owner-beta', 'bot', 'winter', 'trail', 'common', 'rare', 'epic', 'legendary']);

export type PublicBoard = 'build' | 'archive';

export interface PublicProfileDetails {
  title: 'admin' | 'creator' | 'beta' | 'winter' | null;
  medals: PublicProfileMedal[];
  rankedBuild?: RankedBuild;
  runs: { score: number; shape: string; level: number; ms: number; date: number }[];
}

function readPublicDetails(value: unknown): PublicProfileDetails | null {
  if (!value || typeof value !== 'object' || !('profile' in value)) throw new Error('Invalid public profile');
  const wire = value.profile;
  if (wire === null) return null;
  if (!wire || typeof wire !== 'object') throw new Error('Invalid public profile');
  const { title, medals, runs, rankedBuild } = wire as Partial<PublicProfileDetails>;
  if (title !== null && title !== 'admin' && title !== 'creator' && title !== 'beta' && title !== 'winter' ||
      !Array.isArray(medals) || medals.length > 10 || !Array.isArray(runs) || runs.length > 3) {
    throw new Error('Invalid public profile');
  }
  const build = readRankedBuild(rankedBuild);
  return {
    title,
    ...(build ? { rankedBuild: build } : {}),
    medals: medals.map(item => {
      if (!item || !MEDALS.has(item.kind)) throw new Error('Invalid public medal');
      return { kind: item.kind };
    }),
    runs: runs.map(run => {
      if (!run || typeof run.shape !== 'string' || !Object.prototype.hasOwnProperty.call(SHAPES, run.shape) ||
          ![run.score, run.level, run.ms, run.date].every(n => Number.isSafeInteger(n) && n >= 0) ||
          run.level < 1 || run.date > 8_640_000_000_000_000 || run.date % 86_400_000 !== 0) {
        throw new Error('Invalid public run');
      }
      const { score, shape, level, ms, date } = run;
      return { score, shape, level, ms, date };
    }),
  };
}

interface DetailsState {
  key: object;
  board: PublicBoard;
  generation: number;
  details: PublicProfileDetails | null;
  error: boolean;
}

// Hold extended details only in this open dialog, never in the browser's
// persistent storage. Recheck visibility even when the leaderboard is idle.
export function usePublicProfileDetails(key: object | null, name: string | null, generation: number, board: PublicBoard | null) {
  const [loaded, setLoaded] = useState<DetailsState | null>(null);
  useEffect(() => {
    if (!key || !name || !board) {
      setLoaded(null);
      return;
    }
    const selected = key;
    const playerName = name;
    const selectedBoard = board;
    let active = true;
    let pending = false;
    let current = 0;
    let expiry: number | undefined;
    let aborter: AbortController | undefined;

    function clear() {
      ++current;
      pending = false;
      aborter?.abort();
      aborter = undefined;
      window.clearTimeout(expiry);
      setLoaded(null);
    }

    async function check() {
      if (!active || document.hidden || pending) return;
      pending = true;
      const sequence = ++current;
      const controller = new AbortController();
      aborter = controller;
      try {
        const data = await request('profile/public', { name: playerName, board: selectedBoard }, controller.signal);
        const details = readPublicDetails(data);
        if (!active || sequence !== current || document.hidden) return;
        window.clearTimeout(expiry);
        setLoaded({ key: selected, board: selectedBoard, generation, details, error: false });
        // Do not continue to display details if we stop receiving fresh
        // validation, e.g. while a subsequent request stalls.
        if (details) expiry = window.setTimeout(() => {
          if (active) setLoaded({ key: selected, board: selectedBoard, generation, details: null, error: true });
        }, 8000);
      } catch {
        if (active && sequence === current && !document.hidden) {
          window.clearTimeout(expiry);
          setLoaded({ key: selected, board: selectedBoard, generation, details: null, error: true });
        }
      } finally {
        if (sequence === current) {
          pending = false;
          aborter = undefined;
        }
      }
    }

    function revalidate() { clear(); if (!document.hidden) void check(); }
    revalidate();
    const timer = window.setInterval(check, 5000);
    document.addEventListener('visibilitychange', revalidate);
    window.addEventListener('focus', revalidate);
    window.addEventListener('offline', clear);
    window.addEventListener('online', revalidate);
    return () => {
      active = false;
      aborter?.abort();
      window.clearTimeout(expiry);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', revalidate);
      window.removeEventListener('focus', revalidate);
      window.removeEventListener('offline', clear);
      window.removeEventListener('online', revalidate);
    };
  }, [key, name, generation, board]);

  const result = key && name && board && loaded?.key === key && loaded.board === board && loaded.generation === generation ? loaded : null;
  return { details: result?.details ?? null, loadingDetails: !!key && !!name && !!board && !result, detailsError: result?.error ?? false };
}
