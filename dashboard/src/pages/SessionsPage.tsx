import { useCallback, useEffect, useState } from 'react';
import type { MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { deleteSession, errorMessage, listSessions } from '../api';
import type { SessionList } from '../api';
import { useAuth } from '../AuthContext';
import { formatDateTime, formatDuration, shortUrl } from '../format';
import { useProjects } from '../ProjectContext';

const PAGE_SIZE = 25;

const startOfDay = (d: string) => new Date(`${d}T00:00:00`).toISOString();
const endOfDay = (d: string) => new Date(`${d}T23:59:59.999`).toISOString();

export function SessionsPage({ deletedOnly = false }: { deletedOnly?: boolean }) {
  const { role, projectName: userProjectName } = useAuth();
  const { projects, selectedId } = useProjects();
  const navigate = useNavigate();

  const isAdmin = role === 'admin';
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | 'active' | 'ended'>('');
  const [cursors, setCursors] = useState<Array<string | undefined>>([undefined]);
  const [list, setList] = useState<SessionList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const currentCursor = cursors[cursors.length - 1];
  const projectName = isAdmin
    ? (projects.find((p) => p.id === selectedId)?.name ?? 'All projects')
    : (userProjectName ?? 'My project');

  useEffect(() => {
    setCursors([undefined]);
  }, [selectedId, from, to, search, statusFilter, deletedOnly]);

  const fetchList = useCallback(
    (cancelledRef?: { current: boolean }) => {
      setLoading(true);
      return listSessions({
        projectId: isAdmin ? selectedId || undefined : undefined,
        from: from ? startOfDay(from) : undefined,
        to: to ? endOfDay(to) : undefined,
        search: search.trim() || undefined,
        status: statusFilter || undefined,
        deleted: deletedOnly,
        cursor: currentCursor,
        limit: PAGE_SIZE,
      })
        .then((res) => {
          if (cancelledRef?.current) return;
          setList(res);
          setError(null);
        })
        .catch((e) => {
          if (!cancelledRef?.current) setError(errorMessage(e));
        })
        .finally(() => {
          if (!cancelledRef?.current) setLoading(false);
        });
    },
    [isAdmin, selectedId, from, to, search, statusFilter, deletedOnly, currentCursor],
  );

  useEffect(() => {
    const cancelledRef = { current: false };
    void fetchList(cancelledRef);
    return () => {
      cancelledRef.current = true;
    };
  }, [fetchList]);

  const handleDelete = async (e: MouseEvent, id: string) => {
    e.stopPropagation();
    const msg = isAdmin
      ? 'Permanently delete this session and all its events from the database? This cannot be undone.'
      : 'Delete this session from your dashboard?';
    if (!window.confirm(msg)) return;
    setDeletingId(id);
    try {
      await deleteSession(id);
      await fetchList();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setDeletingId(null);
    }
  };

  const page = cursors.length;
  const colSpan = 10 + (isAdmin && !selectedId ? 1 : 0) + (deletedOnly ? 1 : 0);
  const hasFilters = Boolean(from || to || search || statusFilter);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{deletedOnly ? 'Deleted Sessions' : 'Sessions'}</h1>
          <p className="muted">
            {deletedOnly
              ? `${projectName} · Sessions deleted by project users`
              : projectName}
            {list ? ` · ${list.total} session${list.total === 1 ? '' : 's'}` : ''}
          </p>
        </div>
      </div>

      <section className="card">
        <div className="row">
          <label className="grow">
            Search URL or visitor
            <input
              type="search"
              placeholder="e.g. /pricing or user@example.com"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <label>
            Status
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as '' | 'active' | 'ended')}
            >
              <option value="">All</option>
              <option value="active">Active</option>
              <option value="ended">Ended</option>
            </select>
          </label>
          <label>
            From
            <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            To
            <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </label>
          {hasFilters && (
            <button
              className="link"
              onClick={() => {
                setFrom('');
                setTo('');
                setSearch('');
                setStatusFilter('');
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      </section>

      {error && <p className="error">{error}</p>}

      <div className="table-wrap">
        <table className="clickable">
          <thead>
            <tr>
              <th>Started</th>
              {isAdmin && !selectedId && <th>Project</th>}
              {deletedOnly && <th>Deleted by user</th>}
              <th>Visitor</th>
              <th>Duration</th>
              <th>Status</th>
              <th>Pages</th>
              <th>Events</th>
              <th>Browser / OS</th>
              <th>Device</th>
              <th>Entry page</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list?.data.map((s) => (
              <tr key={s.id} onClick={() => navigate(`/sessions/${s.id}`)}>
                <td>{formatDateTime(s.startedAt)}</td>
                {isAdmin && !selectedId && <td>{s.projectName}</td>}
                {deletedOnly && (
                  <td>{s.deletedByUserAt ? formatDateTime(s.deletedByUserAt) : '-'}</td>
                )}
                <td>{s.visitorId ? (
                  <button
                    className="link strong-link"
                    title="Filter by this visitor"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSearch(s.visitorId ?? '');
                    }}
                  >
                    {s.visitorId}
                  </button>
                ) : (
                  <span className="muted">Anonymous</span>
                )}</td>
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
                <td className="actions-cell">
                  <button
                    className="ghost small"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/sessions/${s.id}`);
                    }}
                  >
                    Replay
                  </button>
                  <button
                    className="danger small"
                    disabled={deletingId === s.id}
                    onClick={(e) => handleDelete(e, s.id)}
                  >
                    {deletingId === s.id ? '...' : isAdmin ? 'Purge' : 'Delete'}
                  </button>
                </td>
              </tr>
            ))}
            {!loading && list?.data.length === 0 && (
              <tr>
                <td colSpan={colSpan} className="muted">
                  {deletedOnly ? 'No user-deleted sessions.' : 'No sessions match these filters.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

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
