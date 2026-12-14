import { useEffect, useRef } from 'react';
import type { MutableRefObject } from 'react';
import rrwebPlayer from 'rrweb-player';
import 'rrweb-player/dist/style.css';

interface Props {
  events: unknown[];
  // The parent calls seekRef.current(ms) to jump the player to an offset from the start
  seekRef: MutableRefObject<((offsetMs: number) => void) | null>;
}

// rrweb-player brings its own controller: play / pause, speed, skip inactivity and a seek bar.
export function ReplayPlayer({ events, seekRef }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    // The replayer needs at least two events
    if (!host || events.length < 2) return;

    host.innerHTML = '';
    const width = host.clientWidth || 800;
    const player = new rrwebPlayer({
      target: host,
      props: {
        events,
        width,
        height: Math.round(width * 0.6),
        autoPlay: false,
        showController: true,
        skipInactive: true,
        speedOption: [1, 2, 4, 8],
        mouseTail: true,
      },
    });

    seekRef.current = (offsetMs) => {
      try {
        player.goto(Math.max(0, offsetMs), false);
      } catch {
        /* player not ready yet */
      }
    };

    return () => {
      seekRef.current = null;
      try {
        player.$destroy();
      } catch {
        /* already gone */
      }
      host.innerHTML = '';
    };
  }, [events, seekRef]);

  return <div ref={hostRef} className="player-host" />;
}

