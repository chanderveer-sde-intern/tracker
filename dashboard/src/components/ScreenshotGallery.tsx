import { useEffect, useState } from 'react';
import { fetchScreenshotBlob } from '../api';
import type { ScreenshotItem } from '../api';
import { formatDateTime, formatOffset, shortUrl } from '../format';

// Images are protected, so they are downloaded with the login token and shown from memory
function AuthImage({ id, alt, onClick }: { id: string; alt: string; onClick?: () => void }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let objectUrl: string | undefined;
    let cancelled = false;
    setSrc(null);
    setFailed(false);
    fetchScreenshotBlob(id)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);

  if (failed) return <div className="shot-placeholder">Image unavailable</div>;
  if (!src) return <div className="shot-placeholder">Loading...</div>;
  return <img src={src} alt={alt} onClick={onClick} />;
}

interface Props {
  shots: ScreenshotItem[];
  baseTs: number; // same 00:00 as the timeline and the player
  onSeek: (offsetMs: number) => void;
}

export function ScreenshotGallery({ shots, baseTs, onSeek }: Props) {
  const [open, setOpen] = useState<ScreenshotItem | null>(null);

  return (
    <section className="card">
      <h2>Screenshots ({shots.length})</h2>
      {shots.length === 0 && (
        <p className="muted">
          No screenshots in this session. The website can take one with tracker.captureScreenshot().
        </p>
      )}

      <div className="shot-grid">
        {shots.map((s) => {
          const offset = Date.parse(s.capturedAt) - baseTs;
          return (
            <figure key={s.id} className="shot">
              <AuthImage id={s.id} alt={s.label ?? 'Screenshot'} onClick={() => setOpen(s)} />
              <figcaption>
                <strong>{s.label ?? 'Screenshot'}</strong>
                <span className="muted">{shortUrl(s.url)}</span>
                <span className="muted">
                  {formatDateTime(s.capturedAt)} · {Math.round(s.sizeBytes / 1024)} KB
                </span>
                <button className="link" onClick={() => onSeek(offset)}>
                  Jump to {formatOffset(offset)} in replay
                </button>
              </figcaption>
            </figure>
          );
        })}
      </div>

      {open && (
        <div className="lightbox" onClick={() => setOpen(null)}>
          <AuthImage id={open.id} alt={open.label ?? 'Screenshot'} />
        </div>
      )}
    </section>
  );
}
