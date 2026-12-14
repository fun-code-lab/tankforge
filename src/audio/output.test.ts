import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ZzfxPlayer } from './output';

const zzfx = vi.hoisted(() => ({
  volume: 0,
  audioContext: { state: 'suspended', resume: vi.fn() },
  play: vi.fn(),
}));

vi.mock('zzfx', () => ({ ZZFX: zzfx }));

describe('ZzfxPlayer', () => {
  beforeEach(() => {
    zzfx.audioContext.state = 'suspended';
    zzfx.audioContext.resume.mockReset();
    zzfx.play.mockReset();
  });

  it('tries to start the audio again on a later gesture', async () => {
    // The browser does not count the first key, so the context stays suspended.
    zzfx.audioContext.resume.mockReturnValueOnce(new Promise(() => undefined));
    zzfx.audioContext.resume.mockImplementation(() => {
      zzfx.audioContext.state = 'running';
      return Promise.resolve();
    });
    const player = new ZzfxPlayer();

    player.unlock();
    await vi.waitFor(() => {
      expect(zzfx.audioContext.resume).toHaveBeenCalledTimes(1);
    });
    player.play([1]);
    expect(zzfx.play).not.toHaveBeenCalled();

    player.unlock();
    player.play([1]);
    expect(zzfx.play).toHaveBeenCalledWith(1);
  });
});
