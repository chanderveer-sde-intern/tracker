export type TrackerEventType = 'rrweb' | 'click' | 'scroll' | 'navigation' | 'error';

export interface TrackerEvent {
  type: TrackerEventType;
  timestamp: number;
  data: unknown;
}

// What is sent to POST /events/batch. batchId makes retries safe (server stores it once).
export interface Batch {
  batchId: string;
  projectKey: string;
  sessionId: string;
  events: TrackerEvent[];
}
