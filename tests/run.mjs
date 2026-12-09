/* 테스트 러너 — 단위 테스트(node:test) 다음 브라우저 훑기(e2e).
 * 정적 서버를 직접 띄우므로 준비할 것은 Playwright(Chromium)뿐이다.
 *   node tests/run.mjs          전부
 *   node tests/run.mjs unit     단위만
 *   ARC_SHOTS=dir node tests/run.mjs e2e   스크린숏도 남김 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +(process.env.ARC_PORT || 8311);
const only = process.argv[2] || '';
const env = { ...process.env, TZ: 'Asia/Seoul', ARC_BASE: `http://127.0.0.1:${PORT}` };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };

let code = 0;
if (!only || only === 'unit') {
  const r = spawnSync(process.execPath, ['--test', path.join(ROOT, 'tests', 'unit.test.mjs')], { stdio: 'inherit', env });
  code ||= r.status;
}
if (!only || only === 'e2e') {
  const server = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const f = path.join(ROOT, u === '/' ? 'index.html' : u);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  }).listen(PORT, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  // spawnSync 를 쓰면 이 프로세스의 서버가 멈춘다 — 비동기로 돌린다
  const status = await new Promise((res) => spawn(process.execPath, [path.join(ROOT, 'tests', 'e2e.mjs')], { stdio: 'inherit', env }).on('close', res));
  code ||= status;
  server.close();
}
process.exit(code);
