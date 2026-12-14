import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { deleteSession, errorMessage, getEvents, getReplay, getSession } from '../api';
import type { ReplayResponse, SessionSummary, TimelineEvent } from '../api';
import { useAuth } from '../AuthContext';
import { ReplayPlayer } from '../components/ReplayPlayer';
import { Timeline } from '../components/Timeline';
import { formatDateTime, formatDuration, shortUrl } from '../format';

const TIMELINE_TYPES = 'navigation,click,scroll,error';
const TIMELINE_PAGE = 500;

export function SessionDetailPage() {
  const { id = '' } = useParams();
  const { role } = useAuth();
  const navigate = useNavigate();
  const seekRef = useRef<((offsetMs: number) => void) | null>(null);

  const isAdmin = role === 'admin';
  const [session, setSession] = useState<SessionSummary | null>(null);
  const [replay, setReplay] = useState<ReplayResponse | null>(null);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [replayError, setReplayError] = useState<string | null>(null);
  const [replayLoading, setReplayLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setSession(null);
    setReplay(null);
    setTimeline([]);
    setNextCursor(null);
    setError(null);
    setReplayError(null);
    setReplayLoading(true);

    getSession(id)
      .then((s) => !cancelled && setSession(s))
      .catch((e) => !cancelled && setError(errorMessage(e)));

    getReplay(id)
      .then((r) => !cancelled && setReplay(r))
      .catch((e) => !cancelled && setReplayError(errorMessage(e)))
      .finally(() => !cancelled && setReplayLoading(false));

    getEvents(id, { types: TIMELINE_TYPES, limit: TIMELINE_PAGE })
      .then((p) => {
        if (cancelled) return;
        setTimeline(p.data);
        setNextCursor(p.nextCursor);
      })
      .catch((e) => !cancelled && setError(errorMessage(e)));

    return () => {
      cancelled = true;
    };
  }, [id]);

  const loadMore = async () => {
    if (!nextCursor) return;
    try {
      const p = await getEvents(id, { types: TIMELINE_TYPES, limit: TIMELINE_PAGE, cursor: nextCursor });
      setTimeline((cur) => [...cur, ...p.data]);
      setNextCursor(p.nextCursor);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const remove = async () => {
    const msg = isAdmin
      ? 'Permanently delete this session and all its events from the database? This cannot be undone.'
      : 'Delete this session from your dashboard?';
    if (!window.confirm(msg)) return;
    setDeleting(true);
    try {
      await deleteSession(id);
      navigate(session?.deletedByUserAt ? '/deleted-sessions' : '/sessions');
    } catch (e) {
      setError(errorMessage(e));
      setDeleting(false);
    }
  };

  const baseTs = useMemo(() => {
    if (replay?.meta.firstTimestamp) return replay.meta.firstTimestamp;
    return timeline[0] ? Date.parse(timeline[0].timestamp) : 0;
  }, [replay, timeline]);

  const playable = !!replay && replay.meta.hasFullSnapshot && replay.events.length >= 2;
  const backPath = isAdmin && session?.deletedByUserAt ? '/deleted-sessions' : '/sessions';

  return (
    <>
      <p>
        <Link to={backPath}>
          ← Back to {backPath === '/deleted-sessions' ? 'deleted sessions' : 'sessions'}
        </Link>
      </p>
      <div className="row between">
        <h1>Session</h1>
        <button className="danger" onClick={remove} disabled={deleting}>
          {deleting ? 'Deleting...' : isAdmin ? 'Delete permanently' : 'Delete session'}
        </button>
      </div>
      {error && <p className="error">{error}</p>}

      {session?.deletedByUserAt && (
        <div className="warn">
          <strong>Deleted by user</strong> on {formatDateTime(session.deletedByUserAt)}. This
          recording is hidden from the user's dashboard and remains visible only to admins.
        </div>
      )}

      {session && (
        <section className="card stats">
          <div><span>Project</span>{session.projectName}</div>
          <div><span>Visitor</span>{session.visitorId ?? 'Anonymous'}</div>
          <div><span>Started</span>{formatDateTime(session.startedAt)}</div>
          <div><span>Duration</span>{formatDuration(session.durationMs)}</div>
          <div><span>Status</span><b className={`badge ${session.status}`}>{session.status}</b></div>
          <div><span>Pages</span>{session.pageCount}</div>
          <div><span>Events</span>{session.eventCount}</div>
          <div><span>Browser / OS</span>{session.browser} / {session.os}</div>
          <div><span>Device</span>{session.device}</div>
          <div><span>Entry page</span>{session.entryUrl ? shortUrl(session.entryUrl) : '-'}</div>
        </section>
      )}

      <section className="card">
        <h2>Replay</h2>
        {replayLoading && <p className="muted">Loading recording...</p>}
        {replayError && <p className="error">Could not load the replay: {replayError}</p>}

        {replay && !playable && (
          <div className="warn">
            <strong>This session can't be replayed.</strong>
            <p>
              {replay.meta.hasFullSnapshot
                ? 'Only one recorded event was found, and the player needs at least two.'
                : 'The recording has no full page snapshot. The first batch was probably rejected (too large, wrong key or blocked origin) or never arrived.'}
            </p>
          </div>
        )}

        {replay && playable && (
          <>
            {replay.meta.truncated && (
              <p className="warn">
                Very long session: only the first {replay.meta.eventCount} events are loaded.
              </p>
            )}
            <ReplayPlayer events={replay.events} seekRef={seekRef} />
          </>
        )}
      </section>

      <Timeline
        events={timeline}
        baseTs={baseTs}
        onSeek={(ms) => seekRef.current?.(ms)}
        hasMore={nextCursor !== null}
        onLoadMore={loadMore}
      />
    </>
  );
}
