import { gzipSync } from 'node:zlib';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import process from 'node:process';
import console from 'node:console';
import { fileURLToPath } from 'node:url';

const allowedLicenses = new Set([
  'MIT',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  '0BSD',
]);

export function checkBundle(directory) {
  const files = readdirSync(directory, {
    recursive: true,
    withFileTypes: true,
  });
  const jsFiles = files
    .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
    .map((entry) => join(entry.parentPath, entry.name));
  const initial = jsFiles.filter((file) =>
    /(?:^|[\\/])index-[^\\/]+\.js$/.test(file),
  );
  if (initial.length === 0)
    throw new Error('Initial JavaScript bundle is missing.');
  const bytes = initial.reduce(
    (sum, file) => sum + gzipSync(readFileSync(file)).byteLength,
    0,
  );
  if (bytes > 600 * 1024)
    throw new Error(
      `Initial JavaScript bundle exceeds 600 KB gzip (${bytes} bytes).`,
    );
  for (const entry of files) {
    if (
      entry.isFile() &&
      readFileSync(join(entry.parentPath, entry.name)).includes('__tankforge')
    ) {
      throw new Error(
        `E2E hook found in ${relative(process.cwd(), join(entry.parentPath, entry.name))}`,
      );
    }
  }
}

export function checkLicenses(packageFile) {
  const pkg = JSON.parse(readFileSync(packageFile, 'utf8'));
  const production = new Set(
    Object.keys(pkg.packages?.['']?.dependencies ?? {}),
  );
  const seen = new Set();
  while (production.size > 0) {
    const name = production.values().next().value;
    production.delete(name);
    if (seen.has(name)) continue;
    seen.add(name);
    const metadata = pkg.packages?.[`node_modules/${name}`];
    if (!metadata) continue;
    if (metadata.license) {
      const license =
        typeof metadata.license === 'string'
          ? metadata.license
          : metadata.license.type;
      if (!allowedLicenses.has(license))
        throw new Error(
          `Production dependency ${name} has disallowed licence ${license}.`,
        );
    }
    for (const dependency of Object.keys(metadata.dependencies ?? {}))
      production.add(dependency);
  }
}

export function checkAssetLicenses(assetDirectory, licenseFile) {
  const recorded = readFileSync(licenseFile, 'utf8');
  const files = readdirSync(assetDirectory, {
    recursive: true,
    withFileTypes: true,
  });
  for (const entry of files) {
    if (!entry.isFile()) continue;
    const file = relative(
      assetDirectory,
      join(entry.parentPath, entry.name),
    ).replaceAll('\\', '/');
    if (file !== 'LICENSES.md' && !recorded.includes(file))
      throw new Error(`Asset licence is missing for ${file}.`);
  }
}

export function checkRelease({
  dist = resolve('dist'),
  packageLock = resolve('package-lock.json'),
  assets = resolve('public/assets'),
  licenses = resolve('public/assets/LICENSES.md'),
} = {}) {
  if (
    !statSync(join(dist, 'index.html'), { throwIfNoEntry: false })?.isFile()
  ) {
    throw new Error('Production build is missing. Run npm run build first.');
  }
  checkBundle(dist);
  checkLicenses(packageLock);
  checkAssetLicenses(assets, licenses);
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    checkRelease();
    console.log('Release checks passed.');
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
