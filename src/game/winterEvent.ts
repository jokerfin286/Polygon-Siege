export const WINTER_SECONDS = 180;
export const WINTER_OPENS = Date.UTC(2026, 11, 16, 7);
export const WINTER_CLOSES = Date.UTC(2027, 0, 11);

export function winterOpen(now = Date.now()) {
  return now >= WINTER_OPENS && now < WINTER_CLOSES;
}

export function winterCountdown(now: number) {
  const end = now < WINTER_OPENS ? WINTER_OPENS : WINTER_CLOSES;
  const seconds = Math.max(0, Math.ceil((end - now) / 1000));
  const days = Math.floor(seconds / 86400);
  const clock = [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
  return { days, clock };
}
