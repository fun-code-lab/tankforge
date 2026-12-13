import { expect, test } from 'vitest';
import { PRODUCT_NAME } from './config';

test('exposes the product name', () => {
  expect(PRODUCT_NAME).toBe('TankForge');
});
