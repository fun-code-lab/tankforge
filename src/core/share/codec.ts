import type { Level, Problem } from '../level/types';
import { validateLevel } from '../level/validate';

/** Version of the link format: the number before the dot (SPEC §7.3). */
export const LINK_VERSION = 1;
/** Longest link text accepted, checked before anything else. */
export const MAX_LINK_CHARS = 8_192;
/** Most bytes of JSON a link may expand to. */
export const MAX_LEVEL_BYTES = 65_536;
/**
 * Compressed bytes handed to the decompressor at a time. Raw DEFLATE expands
 * at most about 1,032 times, so one slice yields at most about 130 KB even if
 * an implementation inflates a whole input chunk before it is read.
 */
const INPUT_SLICE_BYTES = 128;

export type CodecError =
  'tooLarge' | 'corrupt' | 'unsupportedVersion' | 'invalidLevel';

export type DecodeResult =
  | { ok: true; level: Level; warnings: Problem[] }
  | { ok: false; error: 'invalidLevel'; problems: Problem[] }
  | { ok: false; error: Exclude<CodecError, 'invalidLevel'> };

type Failure = { ok: false; error: 'tooLarge' | 'corrupt' };
type Inflated = { ok: true; bytes: Uint8Array<ArrayBuffer> } | Failure;

/** The parts of a web stream reader that the codec uses. */
interface ByteReader {
  read(): Promise<
    { done: false; value: Uint8Array<ArrayBuffer> } | { done: true }
  >;
  cancel(): Promise<void>;
}

const ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** A version number, written without leading zeros, then a dot. */
const LINK = /^(0|[1-9][0-9]{0,8})\.(.*)$/s;

function ignore(): void {
  // A settled promise whose outcome is already handled elsewhere.
}

function base64UrlEncode(bytes: Uint8Array): string {
  let text = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index];
    const b = index + 1 < bytes.length ? bytes[index + 1] : 0;
    const c = index + 2 < bytes.length ? bytes[index + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    const chars = Math.min(4, Math.ceil(((bytes.length - index) * 8) / 6));
    for (let char = 0; char < chars; char += 1) {
      text += ALPHABET[(triple >>> (18 - 6 * char)) & 63];
    }
  }
  return text;
}

/** Decodes canonical base64url only: no padding and no stray bits. */
function base64UrlDecode(text: string): Uint8Array<ArrayBuffer> | undefined {
  const tail = text.length % 4;
  if (tail === 1) return undefined;
  const bytes = new Uint8Array(Math.floor((text.length * 6) / 8));
  let buffer = 0;
  let bits = 0;
  let out = 0;
  for (const char of text) {
    const value = ALPHABET.indexOf(char);
    if (value < 0) return undefined;
    buffer = ((buffer << 6) | value) & 0xffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[out] = (buffer >>> bits) & 0xff;
      out += 1;
    }
  }
  // Bits left over after the last whole byte must be zero, so that each byte
  // sequence has exactly one spelling.
  return (buffer & ((1 << bits) - 1)) === 0 ? bytes : undefined;
}

async function readAll(reader: ByteReader, limit: number): Promise<Inflated> {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let total = 0;
  for (;;) {
    const result = await reader.read();
    if (result.done) break;
    total += result.value.length;
    if (total > limit) {
      reader.cancel().catch(ignore);
      return { ok: false, error: 'tooLarge' };
    }
    chunks.push(result.value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return { ok: true, bytes };
}

/**
 * Inflates raw DEFLATE, counting output bytes as they arrive and cancelling
 * the stream once they pass `limit`. Never rejects.
 */
async function inflate(
  input: Uint8Array<ArrayBuffer>,
  limit: number,
): Promise<Inflated> {
  let stream: DecompressionStream;
  try {
    stream = new DecompressionStream('deflate-raw');
  } catch {
    return { ok: false, error: 'corrupt' };
  }
  const reader: ByteReader = stream.readable.getReader();
  const writer = stream.writable.getWriter();

  // Changed by the read side while the write side is suspended.
  const reading = { stopped: false };
  const writing = (async () => {
    for (let at = 0; at < input.length; at += INPUT_SLICE_BYTES) {
      if (reading.stopped) return;
      await writer.write(input.slice(at, at + INPUT_SLICE_BYTES));
    }
    if (!reading.stopped) await writer.close();
  })();
  // Write and read errors are handled together: a failed write cancels the
  // read side, so a pending read cannot wait forever, and the rejection is
  // observed here, so it is never unhandled.
  const written = writing.then(
    () => true,
    () => {
      reader.cancel().catch(ignore);
      return false;
    },
  );

  let result: Inflated;
  try {
    result = await readAll(reader, limit);
  } catch {
    result = { ok: false, error: 'corrupt' };
  }
  reading.stopped = true;
  if (!result.ok) {
    writer.abort().catch(ignore);
    return result;
  }
  // The read side ended, so the write side has settled too; if it failed,
  // the read side ended early because of the cancel above.
  return (await written) ? result : { ok: false, error: 'corrupt' };
}

/**
 * True when bytes follow the end of the DEFLATE data. Some runtimes (Node 22)
 * ignore them silently, so the codec checks: a stream that is really complete
 * cannot lose its last byte and still inflate to the same bytes.
 */
async function hasTrailingBytes(
  compressed: Uint8Array<ArrayBuffer>,
  inflated: Uint8Array<ArrayBuffer>,
): Promise<boolean> {
  const shorter = await inflate(compressed.slice(0, -1), MAX_LEVEL_BYTES);
  return (
    shorter.ok &&
    shorter.bytes.length === inflated.length &&
    shorter.bytes.every((byte, index) => byte === inflated[index])
  );
}

async function deflate(input: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new CompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  // Promise.all observes both sides, so neither can reject unhandled.
  const [read] = await Promise.all([
    readAll(stream.readable.getReader(), Infinity),
    writer.write(input).then(() => writer.close()),
  ]);
  if (!read.ok) throw new Error('Compression failed');
  return read.bytes;
}

/** Copies the level field by field, so nothing else reaches the link. */
function minimalJson(level: Level): string {
  return JSON.stringify({
    format: level.format,
    version: level.version,
    name: level.name,
    terrain: level.terrain,
    base: { x: level.base.x, y: level.base.y },
    playerSpawns: level.playerSpawns.map(({ x, y }) => ({ x, y })),
    enemySpawns: level.enemySpawns.map(({ x, y }) => ({ x, y })),
    roster: level.roster,
    maxAlive: level.maxAlive,
    spawnIntervalSteps: level.spawnIntervalSteps,
  });
}

/**
 * Turns a level into the value of a link's `map` parameter: `1.<payload>`,
 * the payload being base64url of raw DEFLATE of the minified JSON (SPEC §7.3).
 */
export async function encodeLevel(level: Level): Promise<string> {
  const bytes = await deflate(new TextEncoder().encode(minimalJson(level)));
  return `${String(LINK_VERSION)}.${base64UrlEncode(bytes)}`;
}

async function decode(text: string): Promise<DecodeResult> {
  if (text.length > MAX_LINK_CHARS) return { ok: false, error: 'tooLarge' };
  const match = LINK.exec(text);
  if (!match) return { ok: false, error: 'corrupt' };
  if (Number(match[1]) !== LINK_VERSION) {
    return { ok: false, error: 'unsupportedVersion' };
  }
  const compressed = base64UrlDecode(match[2]);
  if (!compressed || compressed.length === 0) {
    return { ok: false, error: 'corrupt' };
  }

  const inflated = await inflate(compressed, MAX_LEVEL_BYTES);
  if (!inflated.ok) return inflated;
  if (await hasTrailingBytes(compressed, inflated.bytes)) {
    return { ok: false, error: 'corrupt' };
  }

  let document: unknown;
  try {
    const json = new TextDecoder('utf-8', { fatal: true }).decode(
      inflated.bytes,
    );
    document = JSON.parse(json);
  } catch {
    return { ok: false, error: 'corrupt' };
  }

  const validation = validateLevel(document);
  return validation.ok
    ? { ok: true, level: validation.level, warnings: validation.warnings }
    : { ok: false, error: 'invalidLevel', problems: validation.problems };
}

/**
 * Reads the value of a link's `map` parameter back into a validated level.
 * Links are untrusted (NFR-5): this never throws and never rejects.
 */
export async function decodeLevel(text: string): Promise<DecodeResult> {
  try {
    return await decode(text);
  } catch {
    return { ok: false, error: 'corrupt' };
  }
}
