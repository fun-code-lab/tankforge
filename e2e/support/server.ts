import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../dist-e2e', import.meta.url));
const mount = '/tankforge/';
const contentTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
]);

async function serve(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  try {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    if (url.pathname.startsWith(mount)) {
      const path = decodeURIComponent(url.pathname.slice(mount.length));
      const filename = resolve(root, path || 'index.html');
      if (filename.startsWith(root + sep)) {
        const content = await readFile(filename);
        const type = contentTypes.get(extname(filename));
        response.writeHead(200, {
          'Content-Type': type ?? 'application/octet-stream',
        });
        response.end(content);
        return;
      }
    }
  } catch {
    // Missing files and invalid URLs get the same 404 response.
  }
  response.writeHead(404).end();
}

createServer((request, response) => {
  void serve(request, response);
}).listen(4173, '127.0.0.1');
