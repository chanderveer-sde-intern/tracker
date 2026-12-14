// rrweb event types we care about
const FULL_SNAPSHOT = 2;
const META = 4;

export interface RrwebEvent {
  type: number;
  timestamp: number;
  data: unknown;
}

// The player needs the recording to START with a full snapshot (preceded by its Meta event).
// Incremental events that arrive before one belong to a snapshot that never reached us
// (for example a batch that was rejected), and can't be replayed, so they are dropped.
export function normalizeRrwebEvents(events: RrwebEvent[]) {
  const snapshotIndex = events.findIndex((e) => e.type === FULL_SNAPSHOT);
  if (snapshotIndex === -1) {
    return { events: [] as RrwebEvent[], hasFullSnapshot: false, dropped: events.length };
  }
  const start =
    snapshotIndex > 0 && events[snapshotIndex - 1].type === META ? snapshotIndex - 1 : snapshotIndex;
  return { events: events.slice(start), hasFullSnapshot: true, dropped: start };
}

