declare module 'rrweb-player' {
  interface PlayerOptions {
    target: HTMLElement;
    props: Record<string, unknown>;
  }
  export default class RrwebPlayer {
    constructor(options: PlayerOptions);
    goto(timeOffset: number, play?: boolean): void;
    play(): void;
    pause(): void;
    toggle(): void;
    $destroy(): void;
  }
}

