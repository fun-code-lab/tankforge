import console from 'node:console';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import process from 'node:process';

const dist = resolve('dist');

try {
  if (
    !statSync(join(dist, 'index.html'), { throwIfNoEntry: false })?.isFile()
  ) {
    throw new Error('Production build is missing. Run npm run build first.');
  }

  for (const entry of readdirSync(dist, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    if (readFileSync(file).includes('__tankforge')) {
      throw new Error(`E2E hook found in ${relative(process.cwd(), file)}`);
    }
  }

  console.log('Production build is free of the E2E hook.');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
