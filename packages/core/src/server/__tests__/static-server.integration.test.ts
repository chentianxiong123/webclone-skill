import { createServer, request as httpRequest, type Server } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { startSnapshotServer } from '../static-server.js';

const servers: Server[] = [];
const directories: string[] = [];
const externalFiles: string[] = [];

async function start(server: Server) {
  servers.push(server);
  if (!server.listening) await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected a TCP server address');
  return 'http://127.0.0.1:' + address.port;
}

async function createSnapshot() {
  const root = await mkdtemp(join(tmpdir(), 'webclone-static-server-'));
  directories.push(root);
  await mkdir(join(root, 'assets'));
  await writeFile(join(root, 'index.html'), '<main>snapshot</main>');
  await writeFile(join(root, 'assets', 'app.css'), 'body { color: red; }');
  return root;
}

function requestRaw(origin: string, path: string, options: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  return new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }>((resolve, reject) => {
    const url = new URL(origin);
    const req = httpRequest(
      { hostname: url.hostname, port: Number(url.port), method: options.method ?? 'GET', path, headers: options.headers },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => resolve({
          status: res.statusCode ?? 0,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8'),
        }));
      },
    );
    req.on('error', reject);
    req.setTimeout(3000, () => req.destroy(new Error('HTTP test request timed out')));
    if (options.body) req.write(options.body);
    req.end();
  });
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => {
    server.closeAllConnections();
    server.close(() => resolve());
  })));
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
  await Promise.all(externalFiles.splice(0).map((file) => rm(file, { force: true })));
});

describe('snapshot static server', () => {
  it('serves index/assets, handles query and conditional requests, and returns 404 for missing or escaping paths', async () => {
    const root = await createSnapshot();
    const outside = root + '-secret.txt';
    externalFiles.push(outside);
    await writeFile(outside, 'private');
    await symlink(outside, join(root, 'outside.txt'));

    const origin = await start(startSnapshotServer(root, { port: 0 }));

    const index = await requestRaw(origin, '/');
    expect(index.status).toBe(200);
    expect(index.body).toContain('snapshot');
    expect(index.headers['content-type']).toContain('text/html');

    const asset = await requestRaw(origin, '/assets/app.css?theme=dark');
    expect(asset.status).toBe(200);
    expect(asset.body).toContain('color: red');
    expect(asset.headers['content-type']).toContain('text/css');

    const cached = await requestRaw(origin, '/assets/app.css', {
      headers: { 'if-none-match': String(asset.headers.etag) },
    });
    expect(cached.status).toBe(304);

    expect((await requestRaw(origin, '/missing')).status).toBe(404);
    expect((await requestRaw(origin, '/%2e%2e/webclone-outside-secret.txt')).status).toBe(404);
    expect((await requestRaw(origin, '/outside.txt')).status).toBe(404);
    expect((await requestRaw(origin, '/%E0%A4%A')).status).toBe(400);
    expect((await requestRaw(origin, '/assets/app.css', { method: 'OPTIONS' })).status).toBe(204);
  });

  it('proxies missing routes and preserves upstream error status', async () => {
    const upstream = createServer((req, res) => {
      res.writeHead(503, { 'content-type': 'text/plain' });
      res.end((req.method ?? 'GET') + ' ' + (req.url ?? '/'));
    });
    upstream.listen(0, '127.0.0.1');
    const upstreamOrigin = await start(upstream);
    const snapshotRoot = await createSnapshot();
    const origin = await start(startSnapshotServer(snapshotRoot, {
      port: 0,
      originUrl: upstreamOrigin,
      proxy: true,
    }));

    const response = await requestRaw(origin, '/api/health?x=1');
    expect(response.status).toBe(503);
    expect(response.body).toBe('GET /api/health?x=1');
  });

  it('returns 502 when the configured proxy target is invalid', async () => {
    const snapshotRoot = await createSnapshot();
    const origin = await start(startSnapshotServer(snapshotRoot, {
      port: 0,
      originUrl: 'not a URL',
      proxy: true,
    }));

    const response = await requestRaw(origin, '/api/missing');
    expect(response.status).toBe(502);
    expect(response.body).toContain('Invalid proxy target');
  });
});
