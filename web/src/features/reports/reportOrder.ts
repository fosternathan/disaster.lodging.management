/**
 * Ids after dragging `fromId` onto `toId`: the dragged item takes the target's position and the items between
 * shift by one. Returns the input unchanged when either id is missing or they are the same.
 */
export function moveReport(ids: number[], fromId: number, toId: number): number[] {
  const from = ids.indexOf(fromId);
  const to = ids.indexOf(toId);
  if (from < 0 || to < 0 || from === to) return ids;
  const next = ids.slice();
  next.splice(from, 1);
  next.splice(to, 0, fromId);
  return next;
}
