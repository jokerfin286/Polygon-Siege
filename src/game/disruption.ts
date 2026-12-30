/** Arena-local, boss-owned suppression. No player weapons or saved stats change. */
export type DisruptionField = { x: number; y: number; radius: number; warning: number; active: number };

export function destroyerField(x: number, y: number, phase2: boolean): DisruptionField {
  return { x, y, radius: phase2 ? 185 : 145, warning: phase2 ? 1.65 : 1.45, active: phase2 ? 3 : 2.4 };
}

export function fieldContains(field: DisruptionField, x: number, y: number, extraRadius = 0): boolean {
  return (x - field.x) ** 2 + (y - field.y) ** 2 <= (field.radius + extraRadius) ** 2;
}

export function isDisrupted(field: DisruptionField | undefined, x: number, y: number): boolean {
  return !!field && field.warning <= 0 && field.active > 0 && fieldContains(field, x, y);
}
