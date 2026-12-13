import type { FocusSource, FrameSource } from './session';

/** One shared animation-frame loop that runs only while someone listens. */
export function createFrames(win: Window): FrameSource {
  const listeners = new Set<(elapsedMs: number) => void>();
  let handle = 0;
  let last: number | null = null;

  const tick = (now: number): void => {
    const elapsed = last === null ? 0 : Math.max(0, now - last);
    last = now;
    for (const listener of [...listeners]) listener(elapsed);
    if (listeners.size > 0) {
      handle = win.requestAnimationFrame(tick);
    } else {
      handle = 0;
      last = null;
    }
  };

  return {
    subscribe(onFrame) {
      listeners.add(onFrame);
      if (handle === 0) {
        last = null;
        handle = win.requestAnimationFrame(tick);
      }
      return () => {
        listeners.delete(onFrame);
      };
    },
  };
}

/** The window blurring or the tab being hidden. */
export function createFocus(win: Window, doc: Document): FocusSource {
  return {
    onLost(callback) {
      const onBlur = (): void => {
        callback();
      };
      const onVisibility = (): void => {
        if (doc.hidden) callback();
      };
      win.addEventListener('blur', onBlur);
      doc.addEventListener('visibilitychange', onVisibility);
      return () => {
        win.removeEventListener('blur', onBlur);
        doc.removeEventListener('visibilitychange', onVisibility);
      };
    },
  };
}
