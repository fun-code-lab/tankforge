// ZzFX ships without types. Only the part used by `output.ts` is declared.
declare module 'zzfx' {
  export const ZZFX: {
    volume: number;
    audioContext: AudioContext;
    play(...parameters: number[]): unknown;
  };
}
