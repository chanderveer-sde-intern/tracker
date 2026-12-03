import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { errorMessage, listSessions } from '../api';
import type { SessionList } from '../api';
import { formatDateTime, formatDuration, shortUrl } from '../format';
import { useProjects } from '../ProjectContext';

const PAGE_SIZE = 25;

// Local calendar day -> ISO instant
const startOfDay = (d: string) => new Date(`${d}T00:00:00`).toISOString();
const endOfDay = (d: string) => new Date(`${d}T23:59:59.999`).toISOString();

export function SessionsPage() {
  const { projects, selectedId } = useProjects();
  const navigate = useNavigate();

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  // Cursor stack: the last entry is the current page, so "Previous" is just a pop
  const [cursors, setCursors] = useState<Array<string | undefined>>([undefined]);
  const [list, setList] = useState<SessionList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const currentCursor = cursors[cursors.length - 1];
  const projectName = projects.find((p) => p.id === selectedId)?.name ?? 'All projects';

  // Any filter change goes back to page 1
  useEffect(() => {
    setCursors([undefined]);
  }, [selectedId, from, to]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    listSessions({
      projectId: selectedId || undefined,
      from: from ? startOfDay(from) : undefined,
      to: to ? endOfDay(to) : undefined,
      cursor: currentCursor,
      limit: PAGE_SIZE,
    })
      .then((res) => {
        if (cancelled) return;
        setList(res);
        setError(null);
      })
      .catch((e) => !cancelled && setError(errorMessage(e)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [selectedId, from, to, currentCursor]);

  const page = cursors.length;

  return (
    <>
      <h1>Sessions</h1>
      <p className="muted">
        {projectName}
        {list ? ` · ${list.total} session${list.total === 1 ? '' : 's'}` : ''}
      </p>

      <section className="card">
        <div className="row">
          <label>
            From
            <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            To
            <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </label>
          {(from || to) && (
            <button
              className="link"
              onClick={() => {
                setFrom('');
                setTo('');
              }}
            >
              Clear dates
            </button>
          )}
        </div>
      </section>

      {error && <p className="error">{error}</p>}

      <table className="clickable">
        <thead>
          <tr>
            <th>Started</th>
            {!selectedId && <th>Project</th>}
            <th>Duration</th>
            <th>Status</th>
            <th>Pages</th>
            <th>Events</th>
            <th>Browser / OS</th>
            <th>Device</th>
            <th>Entry page</th>
          </tr>
        </thead>
        <tbody>
          {list?.data.map((s) => (
            <tr key={s.id} onClick={() => navigate(`/sessions/${s.id}`)}>
              <td>{formatDateTime(s.startedAt)}</td>
              {!selectedId && <td>{s.projectName}</td>}
              <td>{formatDuration(s.durationMs)}</td>
              <td>
                <span className={`badge ${s.status}`}>{s.status}</span>
              </td>
              <td>{s.pageCount}</td>
              <td>{s.eventCount}</td>
              <td>
                {s.browser} / {s.os}
              </td>
              <td>{s.device}</td>
              <td title={s.entryUrl ?? ''}>{s.entryUrl ? shortUrl(s.entryUrl) : '-'}</td>
            </tr>
          ))}
          {!loading && list?.data.length === 0 && (
            <tr>
              <td colSpan={9} className="muted">
                No sessions match these filters.
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <div className="pager">
        <button disabled={page === 1 || loading} onClick={() => setCursors((c) => c.slice(0, -1))}>
          Previous
        </button>
        <span>Page {page}</span>
        <button
          disabled={!list?.nextCursor || loading}
          onClick={() => list?.nextCursor && setCursors((c) => [...c, list.nextCursor!])}
        >
          Next
        </button>
        {loading && <span className="muted">Loading...</span>}
      </div>
    </>
  );
}
