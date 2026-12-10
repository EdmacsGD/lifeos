export type TimedItem = { key: string; start: Date; end: Date };

export type PositionedItem<T extends TimedItem> = {
  item: T;
  /** Minutes from the start of the day, clipped to the day. */
  top: number;
  height: number;
  /** Fraction of the column width. */
  left: number;
  width: number;
};

/**
 * Lays out timed items for one day column. Overlapping items share the width:
 * items are grouped into clusters of mutual overlap, and each item takes the first
 * free sub-column inside its cluster.
 */
export function layoutDay<T extends TimedItem>(items: readonly T[], dayStart: Date): PositionedItem<T>[] {
  const dayStartMs = dayStart.getTime();
  const dayEndMs = dayStartMs + 24 * 60 * 60 * 1000;
  const toMin = (ms: number) => (Math.min(Math.max(ms, dayStartMs), dayEndMs) - dayStartMs) / 60000;

  const sorted = [...items]
    .filter((i) => i.end.getTime() > dayStartMs && i.start.getTime() < dayEndMs)
    .sort((a, b) => a.start.getTime() - b.start.getTime() || b.end.getTime() - a.end.getTime());

  const result: PositionedItem<T>[] = [];
  let cluster: { item: T; col: number; startMin: number; endMin: number }[] = [];
  let clusterEnd = -1;
  let columnsEnd: number[] = [];

  const flush = () => {
    const cols = columnsEnd.length || 1;
    for (const c of cluster) {
      result.push({
        item: c.item,
        top: c.startMin,
        height: Math.max(c.endMin - c.startMin, 15),
        left: c.col / cols,
        width: 1 / cols,
      });
    }
    cluster = [];
    columnsEnd = [];
    clusterEnd = -1;
  };

  for (const item of sorted) {
    const startMin = toMin(item.start.getTime());
    // Very short items still occupy 15 minutes visually, so treat them that way for overlap.
    const endMin = Math.max(toMin(item.end.getTime()), startMin + 15);
    if (cluster.length > 0 && startMin >= clusterEnd) flush();
    let col = columnsEnd.findIndex((end) => end <= startMin);
    if (col === -1) {
      col = columnsEnd.length;
      columnsEnd.push(endMin);
    } else {
      columnsEnd[col] = endMin;
    }
    cluster.push({ item, col, startMin, endMin });
    clusterEnd = Math.max(clusterEnd, endMin);
  }
  if (cluster.length > 0) flush();
  return result;
}
