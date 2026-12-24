import { afterEach, describe, expect, test, vi } from 'vitest';
import { CAMPAIGN } from '../../../tests/support/campaign';
import { aLevel } from '../../../tests/support/level-builder';
import type { Level } from '../level/types';
import { Rng } from '../rng';
import {
  decodeLevel,
  encodeLevel,
  MAX_LEVEL_BYTES,
  MAX_LINK_CHARS,
} from './codec';
import type { CodecError, DecodeResult } from './codec';

const RealDecompressionStream = globalThis.DecompressionStream;

afterEach(() => {
  vi.unstubAllGlobals();
});

async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([new Uint8Array(bytes)])
    .stream()
    .pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function base64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

function fromBase64Url(text: string): Uint8Array {
  return new Uint8Array(Buffer.from(text, 'base64url'));
}

async function linkOf(bytes: Uint8Array, version = 1): Promise<string> {
  return `${String(version)}.${base64Url(await deflateRaw(bytes))}`;
}

async function linkOfText(text: string): Promise<string> {
  return linkOf(new TextEncoder().encode(text));
}

function expectError(result: DecodeResult, error: CodecError): void {
  expect(result).toMatchObject({ ok: false, error });
}

const KNOWN_ERRORS: CodecError[] = [
  'tooLarge',
  'corrupt',
  'unsupportedVersion',
  'invalidLevel',
];

describe('codec', () => {
  test('round-trips every campaign level', async () => {
    expect(CAMPAIGN).toHaveLength(18);
    for (const level of CAMPAIGN) {
      const link = await encodeLevel(level);
      expect(link).toMatch(/^1\.[A-Za-z0-9_-]+$/);
      expect(await decodeLevel(link)).toEqual({
        ok: true,
        level,
        warnings: [],
      });
    }
  });

  test('round-trips names with accents, emoji and quotes', async () => {
    const names = [
      'Ñandú «Café» à la crème',
      'Tank 🐢🚀 Party 👩‍👩‍👧',
      `"Double" and 'single' quotes \\ slash`,
      '<b>not html</b> & </script>',
      '日本語のレベル',
      'x'.repeat(39) + '🐢',
    ];
    for (const name of names) {
      const level = aLevel({ name });
      const result = await decodeLevel(await encodeLevel(level));
      expect(result).toEqual({ ok: true, level, warnings: [] });
    }
  });

  test('keeps campaign links under 1500 characters', async () => {
    for (const level of CAMPAIGN) {
      const fragment = `#map=${await encodeLevel(level)}`;
      expect(fragment.length, level.name).toBeLessThan(1500);
    }
  });

  test('stops a decompression bomb at the limit', async () => {
    const zeros = new Uint8Array(5 * 1024 * 1024);
    const compressed = await deflateRaw(zeros);
    const link = `1.${base64Url(compressed)}`;
    // Small enough to pass the first filter.
    expect(link.length).toBeLessThan(MAX_LINK_CHARS);

    const stats = { chunks: [] as number[], cancelled: false };
    class CountingDecompressionStream {
      readonly readable: { getReader(): unknown };
      readonly writable: { getWriter(): unknown };

      constructor(format: CompressionFormat) {
        const real = new RealDecompressionStream(format);
        this.readable = {
          getReader: () => {
            const reader = real.readable.getReader();
            return {
              read: async () => {
                const result = await reader.read();
                if (!result.done) stats.chunks.push(result.value.length);
                return result;
              },
              cancel: (reason?: unknown) => {
                stats.cancelled = true;
                return reader.cancel(reason);
              },
            };
          },
        };
        this.writable = real.writable;
      }
    }
    vi.stubGlobal('DecompressionStream', CountingDecompressionStream);

    expectError(await decodeLevel(link), 'tooLarge');

    const read = stats.chunks.reduce((sum, size) => sum + size, 0);
    const lastChunk = stats.chunks.at(-1) ?? 0;
    expect(read).toBeGreaterThan(MAX_LEVEL_BYTES);
    // Reading stopped at the limit plus the one chunk that crossed it.
    expect(read - lastChunk).toBeLessThanOrEqual(MAX_LEVEL_BYTES);
    expect(read).toBeLessThanOrEqual(
      MAX_LEVEL_BYTES + Math.max(...stats.chunks),
    );
    expect(read).toBeLessThan(zeros.length / 10);
    expect(stats.cancelled).toBe(true);
  });

  test('reports each error type', async () => {
    const level = aLevel();
    const json = JSON.stringify(level);
    const valid = await encodeLevel(level);
    const payload = valid.slice(2);

    // tooLarge: before decoding, and while decompressing.
    expectError(await decodeLevel('x'.repeat(MAX_LINK_CHARS + 1)), 'tooLarge');
    expectError(
      await decodeLevel(`1.${'A'.repeat(MAX_LINK_CHARS - 1)}`),
      'tooLarge',
    );
    expectError(
      await decodeLevel(await linkOfText(json + ' '.repeat(MAX_LEVEL_BYTES))),
      'tooLarge',
    );
    const atLimit = json + ' '.repeat(MAX_LEVEL_BYTES - json.length);
    expect(await decodeLevel(await linkOfText(atLimit))).toMatchObject({
      ok: true,
    });

    // corrupt: anything but canonical base64url of raw DEFLATE of JSON text.
    const corrupt = [
      '',
      payload,
      `1${payload}`,
      `01.${payload}`,
      `+1.${payload}`,
      `1.${payload}=`,
      `1.${payload.slice(0, 10)} ${payload.slice(10)}`,
      `1.${payload}\n`,
      `1.${payload.replace(/[A-Za-z]/, '+')}`,
      `1.${payload.replace(/[A-Za-z]/, '/')}`,
      '1.AAAAA', // a length that no byte sequence has
      '1.',
      '1.A',
      '1.AB', // canonical would be "AA": the last character has stray bits
      `1.${base64Url(new Uint8Array([0xff, 0x00, 0x13, 0x37]))}`,
      `1.${valid.slice(2, -4)}`,
      `1.${base64Url(new Uint8Array([...fromBase64Url(payload), 1, 2, 3]))}`,
      await linkOf(new Uint8Array([0x7b, 0xff, 0xfe, 0x7d])),
      await linkOfText('{"format": "tankforge-level",'),
      await linkOfText('not json'),
    ];
    // Non-canonical spelling of a valid payload: stray bits in the tail.
    const tail = payload.length % 4;
    if (tail !== 0) {
      const last = payload.at(-1) ?? 'A';
      const alphabet =
        'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
      const stray = alphabet[alphabet.indexOf(last) + 1];
      corrupt.push(`1.${payload.slice(0, -1)}${stray}`);
    }
    for (const text of corrupt) {
      expectError(await decodeLevel(text), 'corrupt');
    }

    // unsupportedVersion: a version this build does not know.
    for (const version of ['0', '2', '17', '999999999']) {
      expectError(
        await decodeLevel(`${version}.${payload}`),
        'unsupportedVersion',
      );
    }
    expectError(await decodeLevel('2.!any*payload~'), 'unsupportedVersion');

    // invalidLevel: valid JSON that is not a valid level.
    const invalid: unknown[] = [
      null,
      [],
      { format: 'tankforge-level' },
      { ...level, extra: true },
      { ...level, version: 2 },
      JSON.parse(`{"__proto__": {"x": 1}, ${json.slice(1)}`) as unknown,
      { ...level, roster: [] },
    ];
    for (const document of invalid) {
      const result = await decodeLevel(
        await linkOfText(JSON.stringify(document)),
      );
      expectError(result, 'invalidLevel');
      if (!result.ok && result.error === 'invalidLevel') {
        expect(result.problems.length).toBeGreaterThan(0);
      }
    }
  });

  test('never throws or rejects', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);

    try {
      const sources = await Promise.all(
        [...CAMPAIGN, aLevel({ name: 'Ñandú 🐢' })].map(encodeLevel),
      );
      const rng = new Rng(2026);
      const seen = new Set<string>();
      const chars =
        'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.=+/ %#';

      for (let index = 0; index < 1000; index += 1) {
        const source = rng.pick(sources);
        let text: string;
        if (rng.chance(3, 4)) {
          // Mutate the compressed bytes and spell them canonically, so the
          // mutation reaches the decompressor and the parser.
          const bytes = [...fromBase64Url(source.slice(2))];
          const at = rng.int(bytes.length);
          const kind = rng.int(3);
          if (kind === 0) {
            const count = 1 + rng.int(4);
            for (let n = 0; n < count; n += 1) {
              bytes[rng.int(bytes.length)] = rng.int(256);
            }
          } else if (kind === 1) {
            bytes.splice(at, 1 + rng.int(bytes.length - at));
          } else {
            const length = 1 + rng.int(Math.min(64, bytes.length - at));
            const copy = bytes.slice(at, at + length);
            for (let n = 0, times = 1 + rng.int(20); n < times; n += 1) {
              bytes.splice(at, 0, ...copy);
            }
          }
          text = `1.${base64Url(new Uint8Array(bytes))}`;
        } else {
          // Mutate the link text itself.
          const at = rng.int(source.length);
          const kind = rng.int(3);
          if (kind === 0) {
            text =
              source.slice(0, at) +
              chars.charAt(rng.int(chars.length)) +
              source.slice(at + 1);
          } else if (kind === 1) {
            text = source.slice(0, at);
          } else {
            const piece = source.slice(at, at + 1 + rng.int(200));
            text =
              source.slice(0, at) +
              piece.repeat(1 + rng.int(60)) +
              source.slice(at);
          }
        }

        let result: DecodeResult;
        try {
          result = await decodeLevel(text);
        } catch (error) {
          throw new Error(`decodeLevel rejected on mutation ${String(index)}`, {
            cause: error,
          });
        }
        if (result.ok) {
          expect(result.level.format).toBe('tankforge-level');
        } else {
          expect(KNOWN_ERRORS).toContain(result.error);
          seen.add(result.error);
        }
      }
      expect(seen).toContain('corrupt');
      // Compression runs on Node's thread pool, so this lets the event loop
      // turn and report any rejection left by the last decode.
      await encodeLevel(aLevel());
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  test('still opens a version 1 link', async () => {
    // Produced by encodeLevel when the format was introduced. Never change it:
    // links already shared must keep opening.
    const link =
      '1.7ZOxSsRAEIZf5fjrUXJRFLczB4Grt0hxpBi5iYZLNmF3jReOvIM-gWAnvoF2lxfyEWSjhXZ2ijjN_MP3MUwzOxSNrdlDwbPZFI29lINKOqlA6MS6sjFQc4LhWqAw3rFZj8-z_dOCi_Fx_zJ7vb99AMGLtVwaqBUOv1Ggn9OSJEm01jrkLMuy0NM0TX_Dbf_aX9JywgU7gdphC3UUEXqos4HQVtyL1S3fGAe1mnB8OuGTgT6P83jICWKk7r_q78uiQG3jvNjwepbLtVgQrq6Nn4IzZTuFD5QTat6eV2UnUDHBhaXLIHdcaS-tg4qPo-EN';
    const terrain = aLevel().terrain;
    terrain[4] = '....BBBBSSSS....WWWW....FFFF........';
    const expected: Level = aLevel({
      name: 'Ñandú «Café» 🐢',
      terrain,
      roster: ['raider', 'hunter', 'sniper', 'raider'],
      maxAlive: 2,
      spawnIntervalSteps: 240,
    });
    expect(await decodeLevel(link)).toEqual({
      ok: true,
      level: expected,
      warnings: [],
    });
  });
});
