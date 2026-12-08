import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { deleteSession, errorMessage, getEvents, getReplay, getScreenshots, getSession } from '../api';
import type { ReplayResponse, ScreenshotItem, SessionSummary, TimelineEvent } from '../api';
import { ReplayPlayer } from '../components/ReplayPlayer';
import { ScreenshotGallery } from '../components/ScreenshotGallery';
import { Timeline } from '../components/Timeline';
import { formatDateTime, formatDuration, shortUrl } from '../format';

const TIMELINE_TYPES = 'navigation,click,scroll';
const TIMELINE_PAGE = 500;

export function SessionDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const seekRef = useRef<((offsetMs: number) => void) | null>(null);

  const [session, setSession] = useState<SessionSummary | null>(null);
  const [replay, setReplay] = useState<ReplayResponse | null>(null);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [shots, setShots] = useState<ScreenshotItem[]>([]);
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
    setShots([]);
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

    getScreenshots(id)
      .then((s) => !cancelled && setShots(s))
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
    const ok = window.confirm(
      'Delete this session with all its events and screenshots? This cannot be undone.',
    );
    if (!ok) return;
    setDeleting(true);
    try {
      await deleteSession(id);
      navigate('/sessions');
    } catch (e) {
      setError(errorMessage(e));
      setDeleting(false);
    }
  };

  // 00:00 on the timeline = first replay event, so "jump to" lines up with the player
  const baseTs = useMemo(() => {
    if (replay?.meta.firstTimestamp) return replay.meta.firstTimestamp;
    return timeline[0] ? Date.parse(timeline[0].timestamp) : 0;
  }, [replay, timeline]);

  const playable = !!replay && replay.meta.hasFullSnapshot && replay.events.length >= 2;

  return (
    <>
      <p>
        <Link to="/sessions">← Back to sessions</Link>
      </p>
      <div className="row between">
        <h1>Session</h1>
        <button className="danger" onClick={remove} disabled={deleting}>
          {deleting ? 'Deleting...' : 'Delete session'}
        </button>
      </div>
      {error && <p className="error">{error}</p>}

      {session && (
        <section className="card stats">
          <div><span>Project</span>{session.projectName}</div>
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
                : 'The recording has no full page snapshot. The first batch was probably rejected (too large, wrong key or blocked origin) or never arrived. Open the test site in a new tab to create a fresh session.'}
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

      <ScreenshotGallery shots={shots} baseTs={baseTs} onSeek={(ms) => seekRef.current?.(ms)} />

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
