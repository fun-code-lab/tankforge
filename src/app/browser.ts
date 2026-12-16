import type { FullscreenControl } from './app';
import type { LinkHost } from './shared-link';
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

/** Full screen for one element, or null when the browser cannot do it. */
export function createFullscreen(
  element: HTMLElement,
  doc: Document,
): FullscreenControl | null {
  if (!doc.fullscreenEnabled || typeof element.requestFullscreen !== 'function')
    return null;
  return {
    active: () => doc.fullscreenElement !== null,
    request: async () => {
      try {
        await element.requestFullscreen();
        return true;
      } catch {
        // Refused: no user gesture (a gamepad press is not one) or a policy.
        return false;
      }
    },
    exit: async () => {
      try {
        if (doc.fullscreenElement !== null) await doc.exitFullscreen();
      } catch {
        // Already out, or the browser lost track: nothing to undo.
      }
    },
    onChange: (callback) => {
      doc.addEventListener('fullscreenchange', callback);
      return () => {
        doc.removeEventListener('fullscreenchange', callback);
      };
    },
  };
}

/** The page's address and clipboard. */
export function createLinkHost(win: Window): LinkHost {
  return {
    href: () => win.location.href,
    hash: () => win.location.hash,
    clearHash: () => {
      try {
        win.history.replaceState(
          win.history.state,
          '',
          win.location.pathname + win.location.search,
        );
      } catch {
        // A sandboxed page may refuse to touch its address: the link then
        // stays, which only means that a reload shows the preview again.
      }
    },
    onHashChange: (callback) => {
      win.addEventListener('hashchange', callback);
      return () => {
        win.removeEventListener('hashchange', callback);
      };
    },
    copy: async (text) => {
      try {
        await win.navigator.clipboard.writeText(text);
        return true;
      } catch {
        // No permission, no secure context or no clipboard at all.
        return false;
      }
    },
  };
}
