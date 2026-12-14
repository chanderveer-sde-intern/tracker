import { useMemo, useState } from 'react';
import type { TimelineEvent } from '../api';
import { formatOffset, shortUrl } from '../format';

type Kind = 'navigation' | 'click' | 'scroll' | 'error';
const KINDS: Kind[] = ['navigation', 'click', 'scroll', 'error'];

interface Props {
  events: TimelineEvent[];
  baseTs: number; // timestamp (ms) that 00:00 refers to; the same one the player starts at
  onSeek: (offsetMs: number) => void;
  hasMore: boolean;
  onLoadMore: () => void;
}

function describe(e: TimelineEvent): string {
  const d = e.data;
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  switch (e.type) {
    case 'navigation':
      return d.from
        ? `${shortUrl(str(d.from))} → ${shortUrl(str(d.to))}`
        : `Opened ${shortUrl(str(d.to))}`;
    case 'click':
      return `${str(d.target) || 'element'} at (${String(d.x)}, ${String(d.y)})`;
    case 'scroll':
      return `${String(d.depthPct)}% down ${shortUrl(str(d.url))}`;
    case 'error':
      if (d.kind === 'fetch') {
        return `${str(d.method)} ${shortUrl(str(d.targetUrl))} → ${d.status ? String(d.status) : str(d.message)}`;
      }
      return `[${str(d.kind) || 'error'}] ${str(d.message)}`;
    default:
      return e.type;
  }
}

export function Timeline({ events, baseTs, onSeek, hasMore, onLoadMore }: Props) {
  const [enabled, setEnabled] = useState<Record<Kind, boolean>>({
    navigation: true,
    click: true,
    scroll: true,
    error: true,
  });

  const visible = useMemo(
    () => events.filter((e) => enabled[e.type as Kind] ?? false),
    [events, enabled],
  );

  return (
    <section className="card timeline">
      <h2>Timeline</h2>
      <div className="row chips">
        {KINDS.map((k) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={enabled[k]}
              onChange={(e) => setEnabled((cur) => ({ ...cur, [k]: e.target.checked }))}
            />
            {k}
          </label>
        ))}
      </div>

      <ul>
        {visible.map((e) => {
          const offset = Date.parse(e.timestamp) - baseTs;
          return (
            <li key={e.id}>
              <button onClick={() => onSeek(offset)} title="Jump to this moment in the replay">
                <span className="offset">{formatOffset(offset)}</span>
                <span className={`kind ${e.type}`}>{e.type}</span>
                <span className="desc">{describe(e)}</span>
              </button>
            </li>
          );
        })}
        {visible.length === 0 && <li className="muted">No events to show.</li>}
      </ul>

      {hasMore && <button onClick={onLoadMore}>Load more</button>}
    </section>
  );
}
