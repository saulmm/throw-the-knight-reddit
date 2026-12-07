/** The field cache's key for a day and its placed objects (fieldCache.ts, fieldEarly.ts). */
export function fieldKey(day: string, placements: readonly { id: string; kind: string; x: number; y?: number }[]): string {
  return `${day}|${placements.map((p) => `${p.id}:${p.kind}:${p.x}:${p.y ?? ''}`).join(',')}`;
}
