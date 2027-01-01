#!/usr/bin/env node
import { execFile } from 'node:child_process';
import readline from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { about, checks, report, save, start, stop } from '../lib/setup.js';
import { opener } from '../lib/system.js';
import { ME, places } from '../lib/places.js';

const HELP = `${ME}                 start the office and open it
${ME} setup [folder]  check this computer, and set the folder your projects are in
${ME} status          say if it is running
${ME} restart         use the newest version
${ME} stop            close it

--port 4600   with setup: use another port
--no-open     do not open the browser
--now         with stop or restart: even if the office is running work`;

const say = (text) => console.log(text);

async function open(flags) {
  const { url, was, moved } = await start();
  if (!flags['no-open']) {
    const bin = opener();
    if (bin) execFile(bin, [url], () => {});
  }
  say(`${was ? 'The office is open' : 'The office is open now'} at ${url}`);
  if (moved) say(`It runs from another copy, in ${moved}. To use this one: ${ME} restart`);
}

async function setup(folder, flags) {
  const list = await checks();
  say(report(list));
  if (list.some((c) => c.must && !c.ok)) throw new Error('\nFix the lines marked ✗, then run setup again.');
  const port = flags.port === undefined ? undefined : Number(flags.port);
  if (folder === undefined && process.stdin.isTTY) {
    const ask = readline.createInterface({ input: process.stdin, output: process.stdout });
    folder = (await ask.question(`\nWhich folder are your projects in? (${places().home}) `)).trim() || places().home;
    ask.close();
  }
  save({ home: folder ?? places().home, port });
  const at = places();
  say(`\nProjects: ${at.home}\nOffice files: ${at.dataDir}`);
  const now = await about(at.port);
  if (now?.app && folder !== undefined) return say(`The office is already running. To use these settings: ${ME} restart`);
  if (flags['no-open']) return say(`Ready. Start it with: ${ME}`);
  await open(flags);
}

try {
  const { values: flags, positionals: [what = 'start', ...rest] } = parseArgs({ allowPositionals: true, options: { port: { type: 'string' }, 'no-open': { type: 'boolean' }, now: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
  if (flags.help || what === 'help') say(HELP);
  else if (what === 'setup') await setup(rest.join(' ') || undefined, flags);
  else if (what === 'start') await open(flags);
  else if (what === 'stop') say((await stop({ force: flags.now })) ? 'The office is closed.' : 'The office was not running.');
  else if (what === 'restart') {
    await stop({ force: flags.now });
    await open(flags);
  } else if (what === 'status') {
    const { port } = places(), a = await about(port);
    say(a?.app ? `Open at http://localhost:${port}\n${a.people} in the office, ${a.waiting} waiting for you` : a ? `Something else, or an older office, is using port ${port}.` : 'The office is closed.');
  } else throw new Error(`There is no "${what}".\n\n${HELP}`);
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
