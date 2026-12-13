declare global {
  interface Window {
    __tankforge?: { ready: true };
  }
}

export function markReady(): void {
  window.__tankforge = { ready: true };
}
