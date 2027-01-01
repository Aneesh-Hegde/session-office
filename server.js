import http from 'node:http';
import { readdirSync, statSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Office, UserError } from './lib/office.js';
import { Categories } from './lib/categories.js';
import * as realDesktop from './lib/desktop.js';
import { createManager } from './lib/manage.js';
import { cameThrough } from './lib/phone.js';
import { places, withTools } from './lib/places.js';
import { Pictures } from './lib/pictures.js';
import { Usage } from './lib/usage.js';
import { Tasks } from './lib/tasks.js';
import { readScreens } from './lib/screens.js';
import { isSessionId, listSessions, readOutput, readPicture, readSession } from './lib/transcripts.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const FOR_PHONE = new Set(['phone.html', 'phone.css', 'editor.css', 'phone.js', 'pictures.js', 'editor.js', 'phone.png', 'phone.webmanifest', 'icon.svg', 'pixelify.woff2', 'ui.js', 'markdown.js', 'sprites.js']);

const PAGE = path.join(ROOT, 'public');
let page = { at: 0 };
function pageVersion() {
  if (Date.now() - page.at > 3000) {
    try {
      page = { at: Date.now(), version: Math.max(...readdirSync(PAGE).map((f) => statSync(path.join(PAGE, f)).mtimeMs)) };
    } catch {
      page.at = Date.now();
    }
  }
  return page.version;
}

export function createServer({ office, tasks, categories, manager, port, home, desktop = realDesktop, usage = new Usage(), pictures = new Pictures(path.join(office.dataDir, 'pictures')) }) {
  const hosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);
  const json = (res, code, body) => {
    res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  async function body(req) {
    if (!/^application\/json\b/.test(req.headers['content-type'] || '')) throw new UserError('Expected JSON.');
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 1e6) throw new UserError('That task is too long.');
    }
    try {
      return JSON.parse(raw || '{}');
    } catch {
      throw new UserError('Expected JSON.');
    }
  }

  async function folders() {
    const dirs = await fs.readdir(home, { withFileTypes: true }).catch(() => []);
    return [home, ...dirs.filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => path.join(home, d.name))];
  }

  function events(req, res) {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    let last = '';
    const send = () => {
      const s = JSON.stringify({ ...office.snapshot(), tasks: tasks.visible(), ...manager?.view(), page: pageVersion() });
      if (s !== last) res.write(`data: ${(last = s)}\n\n`);
    };
    const beat = setInterval(() => res.write(': beat\n\n'), 20000);
    office.on('change', send);
    req.on('close', () => {
      clearInterval(beat);
      office.off('change', send);
    });
    send();
  }

  async function sendPicture(id, ref, res) {
    const p = await readPicture(id, ref);
    if (!p) return json(res, 404, { error: 'That image is no longer in the session.' });
    res.writeHead(200, { 'content-type': p.type, 'cache-control': 'private, max-age=86400, immutable', 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin', 'content-security-policy': "default-src 'none'" });
    res.end(p.data);
  }

  async function fromPhone(req, res) {
    const phone = manager?.phone;
    if (!phone?.allows(req)) return json(res, 403, { error: 'Not allowed from here.' });
    const { pathname, searchParams } = new URL(req.url, 'http://localhost');
    const [, api, kind, id, more] = pathname.split('/');
    if (api !== 'api') {
      const name = pathname === '/' ? 'phone.html' : pathname.slice(1);
      return req.method === 'GET' && FOR_PHONE.has(name) ? file(`/${name}`, res) : json(res, 404, { error: 'Not found.' });
    }
    const route = `${req.method} ${kind}${id ? '/:id' : ''}${more ? `/${more}` : ''}`;
    if (route === 'POST pair') {
      const cookie = phone.pair(await body(req));
      res.setHeader('set-cookie', cookie);
      return json(res, 200, {});
    }
    if (!phone.knows(req)) return json(res, 401, { error: 'This phone is not paired.' });
    switch (route) {
      case 'GET people': return json(res, 200, await phone.people());
      case 'GET people/:id': return json(res, 200, await phone.talk(id, Number(searchParams.get('seen') ?? -1)));
      case 'GET picture/:id': return phone.has(id) ? sendPicture(id, searchParams.get('ref'), res) : json(res, 404, { error: 'Not found.' });
      case 'POST pictures': return json(res, 200, await pictures.save(req));
      case 'POST people/:id/say': {
        const { prompt, pictures: ids } = await body(req);
        return json(res, 200, await phone.say(id, { prompt, pictures: pictures.find(ids) }));
      }
      case 'POST people/:id/answer': return json(res, 200, (await phone.answer(id, await body(req))) ?? {});
      case 'POST people/:id/stop': {
        await body(req);
        return json(res, 200, (await phone.stop(id)) ?? {});
      }
      case 'POST people/:id/read': return json(res, 200, phone.read(id, await body(req)) ?? {});
      case 'POST heads/:id': return json(res, 200, await phone.ask(id, await body(req)));
      default: return json(res, 404, { error: 'Not found.' });
    }
  }

  const fail = (res, e) => {
    if (!(e instanceof UserError)) console.error(e);
    if (!res.headersSent) json(res, e instanceof UserError ? 400 : 500, { error: e instanceof UserError ? e.message : 'Something broke in the office server. Check its terminal.' });
  };

  const server = http.createServer(async (req, res) => {
    if (cameThrough(req)) return fromPhone(req, res).catch((e) => fail(res, e));
    const origin = req.headers.origin;
    if (!hosts.has(req.headers.host) || (origin && !hosts.has(origin.replace(/^http:\/\//, '')))) return json(res, 403, { error: 'Not allowed from here.' });
    try {
      const { pathname, searchParams } = new URL(req.url, 'http://localhost');
      const [, api, kind, id, action] = pathname.split('/');
      if (api !== 'api') return await file(pathname, res);
      const route = `${req.method} ${kind}${id ? '/:id' : ''}${action ? `/${action}` : ''}`;
      const managed = manager?.routes[route];
      if (managed && req.method === 'GET') return json(res, 200, await managed(id));
      switch (route) {
        case 'GET events': return events(req, res);
        case 'GET about': {
          const { workers } = office.snapshot();
          return json(res, 200, { app: 'session-office', pid: process.pid, root: ROOT, jobs: office.jobs.size, people: workers.length, waiting: workers.filter((w) => w.waitingFor || w.report).length });
        }
        case 'GET folders': return json(res, 200, await folders());
        case 'GET tabs': return json(res, 200, await desktop.tabs([...office.live.values()]));
        case 'GET music': return json(res, 200, await desktop.music());
        case 'GET usage': return json(res, 200, await usage.today());
        case 'GET log': return json(res, 200, office.log());
        case 'GET screens': return json(res, 200, await readScreens(office.snapshot().workers.filter((w) => w.status === 'busy').map((w) => w.id)));
        case 'GET sessions': return json(res, 200, (await listSessions()).map((s) => ({ ...s, category: categories.of(s) })));
        case 'GET output/:id': {
          const bytes = Math.min(Number(searchParams.get('bytes')) || 1048576, 33554432);
          const o = await readOutput(id, { bytes, seen: Number(searchParams.get('seen') ?? -1), atLeast: 30 });
          return o ? json(res, 200, o) : json(res, 404, { error: 'No output has been saved for this session yet.' });
        }
        case 'GET picture/:id': {
          return await sendPicture(id, searchParams.get('ref'), res);
        }
        case 'GET phone':
          if (manager) return json(res, 200, await manager.phone.state(port));
        case 'GET brief/:id': {
          const page = manager?.wiki.frontPage(id);
          if (!page) return json(res, 404, { error: 'That bug bounty has no front page.' });
          res.writeHead(200, {
            'content-type': TYPES['.html'], 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
            'content-security-policy': "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data:; frame-ancestors 'self'; sandbox allow-same-origin allow-popups allow-popups-to-escape-sandbox",
          });
          return res.end(page);
        }
        case 'GET sessions/:id': {
          const s = await readSession(id);
          return s ? json(res, 200, { ...s, messages: s.messages.slice(-30) }) : json(res, 404, { error: 'That session could not be found.' });
        }
      }
      if (req.method !== 'POST') return json(res, 404, { error: 'Not found.' });
      if (route === 'POST pictures') return json(res, 200, await pictures.save(req));
      const data = await body(req);
      if (managed) return json(res, 200, (await managed(id, data)) ?? {});
      const phone = manager?.phone;
      if (kind === 'phone' && phone) {
        if (route === 'POST phone') await phone.turn(data.on === true, port);
        else if (route === 'POST phone/:id' && id === 'code') phone.newCode();
        else if (route === 'POST phone/:id' && id === 'away') phone.stayAwake(data.on === true);
        else if (route === 'POST phone/:id/forget') phone.forget(id);
        else return json(res, 404, { error: 'Not found.' });
        return json(res, 200, await phone.state(port));
      }
      switch (route) {
        case 'POST tasks': return json(res, 200, await office.assign({ ...data, pictures: pictures.find(data.pictures) }));
        case 'POST sessions/:id/category':
          if (!isSessionId(id)) throw new UserError('That session could not be found.');
          categories.move(id, data);
          break;
        case 'POST tabs/:id/show': await desktop.showTab(id, data.pid); break;
        case 'POST music': return json(res, 200, await desktop.music({ id: String(data.id ?? ''), action: data.action }));
        case 'POST board': tasks.add(data); break;
        case 'POST board/:id/start': await tasks.start(id, data); break;
        case 'POST board/:id/edit': tasks.edit(id, data); break;
        case 'POST board/:id/move': tasks.move(id, data); break;
        case 'POST board/:id/remove': tasks.remove(id); break;
        case 'POST workers/:id/stop': await office.stop(id); break;
        case 'POST workers/:id/answer': await office.answer(id, data); break;
        case 'POST workers/:id/show': await office.show(id); break;
        case 'POST workers/:id/acknowledge': office.acknowledge(id, data); break;
        case 'POST workers/:id/leave': await office.letGo(id, { closeTab: data.closeTab === true }); break;
        default: return json(res, 404, { error: 'Not found.' });
      }
      json(res, 200, {});
    } catch (e) {
      fail(res, e);
    }
  });

  async function file(pathname, res) {
    const name = pathname === '/' ? 'index.html' : pathname.slice(1);
    if (!/^[\w-]+\.(html|js|css|woff2|svg|png|webmanifest)$/.test(name)) return json(res, 404, { error: 'Not found.' });
    const data = await fs.readFile(path.join(ROOT, 'public', name)).catch(() => null);
    if (!data) return json(res, 404, { error: 'Not found.' });
    res.writeHead(200, {
      'content-type': TYPES[path.extname(name)], 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
    });
    res.end(data);
  }
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { port, home, dataDir } = places();
  process.env.PATH = withTools(process.env.PATH);
  const bin = process.env.OFFICE_CLAUDE || 'claude';
  const office = new Office({ dataDir, bin });
  const tasks = new Tasks({ dataDir, office });
  const manager = createManager({ office, tasks, home, dataDir, bin });
  const server = createServer({ office, tasks, manager, categories: new Categories({ dataDir }), port, home });
  server.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `Port ${port} is taken. Try PORT=4546 npm start` : e.message);
    process.exit(1);
  });
  server.listen(port, '127.0.0.1', () => {
    console.log(`Office open at http://localhost:${port}`);
    office.start().then(() => manager.start());
  });
  const quit = () => {
    manager.close();
    office.close();
    process.exit(0);
  };
  process.on('SIGINT', quit);
  process.on('SIGTERM', quit);
}
