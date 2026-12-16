export const WINTER_SECONDS = 180;
export const WINTER_OPENS = Date.UTC(2026, 11, 20);
export const WINTER_CLOSES = Date.UTC(2027, 0, 11);

export function winterOpen(now = Date.now()) {
  return now >= WINTER_OPENS && now < WINTER_CLOSES;
}
