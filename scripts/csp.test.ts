import { expect, test } from 'vitest';
import { buildPolicy } from './csp';

test('builds a policy without unsafe script sources', () => {
  expect(buildPolicy().split('; ')).toEqual([
    "default-src 'self'",
    "img-src 'self' data: blob:",
    "style-src 'self'",
    "script-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
  ]);
});
