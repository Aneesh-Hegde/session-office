import { h, api, ago } from './ui.js';

const STEPS = [
  ['install', 'Install Tailscale on this computer and your iPhone', 'It is a private network between your own devices. Get it from tailscale.com/download and from the App Store.'],
  ['signin', 'Sign in on both', 'Use the same account on the computer and the iPhone, and turn on two-step login for it.'],
  ['serve', 'Let Tailscale pass your phone to the office', 'Run this once in a terminal. It may first open a page that asks you to allow HTTPS. This lists the name of your computer in a public record, so rename the computer in Tailscale first if its name is private.'],
];

export function phonePanel({ head, notice }) {
  const body = h('div', { class: 'body phone-set' });
  let s = null, key = '', busy = false, down = '';
  const top = head('iPhone', 'Reach the office from your phone, through your own private network');
  const btn = (text, onclick, cls = '', extra = {}) => h('button', { type: 'button', class: `btn ${cls}`, onclick, ...extra }, text);
  const copy = (text) => navigator.clipboard.writeText(text).then(() => notice('Copied.'), () => notice('The browser did not allow copying.'));

  async function act(path, data = {}) {
    if (busy) return;
    busy = true;
    if (body.contains(document.activeElement)) document.activeElement.setAttribute('aria-busy', 'true');
    try {
      s = await api(path, data);
      down = '';
    } catch (e) {
      notice(e.message);
    }
    busy = false;
    key = '';
    draw();
  }

  function draw() {
    if (!s) {
      if (down && key !== down) body.replaceChildren(h('p', { class: 'error', role: 'alert' }, down));
      key = down;
      return;
    }
    const left = s.code ? Math.ceil((s.code.until - Date.now()) / 60000) : 0, k = JSON.stringify([s, left, down, s.phones.map((p) => ago(p.seen))]);
    if (k === key) return;
    key = k;
    const at = STEPS.findIndex(([id]) => id === s.step), ready = s.step === 'ready';
    const command = s.command && h('div', { class: 'command' }, h('code', {}, s.command), btn('Copy', () => copy(s.command), '', { 'data-key': 'command', 'data-tip': 'Copy this command' }));
    const setup = s.step === 'public'
      ? [h('p', { class: 'error', role: 'alert' }, 'Tailscale is set to show something on this computer to the whole internet. Turn that off first. This command turns off every public link made with Tailscale Funnel:'), command]
      : [h('ol', { class: 'steps' }, STEPS.map(([id, title, text], i) => h('li', { class: ready || i < at ? 'done' : i === at ? 'now' : '', 'aria-current': i === at && 'step' }, h('strong', {}, title), i < at && h('span', { class: 'sr' }, ' (done)'), i === at && h('p', {}, text), i === at && id === 'serve' && command)))];
    const access = [h('h3', {}, 'Phone access'),
      h('p', {}, s.on ? 'On. Your paired phones can see who is working and read conversations, send messages and pictures, allow or refuse a request, stop work, and give pull requests to your heads.' : 'Off. Nothing outside this computer can reach the office.'),
      s.moved && h('p', { class: 'error', role: 'alert' }, 'The name or account in Tailscale has changed, so phones are refused. Turn this off and on again if you made that change.'),
      h('div', { class: 'actions' }, s.on ? btn('Turn off', () => act('phone', { on: false }), '', { 'data-key': 'access', 'data-tip': 'Refuse every phone until you turn it on again' }) : btn('Turn on', () => act('phone', { on: true }), 'main', { 'data-key': 'access', disabled: !ready, 'data-tip': 'Let phones you pair reach the office' }), s.on && ready && btn('Add a phone', () => act('phone/code'), 'main', { 'data-key': 'code', 'data-tip': 'Show a code that works once, for five minutes' }))];
    const code = s.code && s.on && [h('div', { class: 'pair-code' }, h('p', {}, 'On your iPhone, open this address in Safari:'), h('div', { class: 'command' }, h('code', {}, s.url), btn('Copy', () => copy(s.url), '', { 'data-key': 'url', 'data-tip': 'Copy the address' })), h('p', {}, 'Tap Share, then Add to Home Screen. Open it from there and type this code:'), h('output', {}, s.code.text.replace(/(....)/, '$1 ')), h('p', { class: 'hint' }, `Works once, for ${left} more minute${left === 1 ? '' : 's'}.`))];
    const phones = s.phones.length > 0 && [h('h3', {}, 'Paired phones'), h('ul', { class: 'phones' }, s.phones.map((p) => h('li', {}, h('strong', {}, p.name), h('span', {}, `Last used ${ago(p.seen)}`), btn('Forget', () => act(`phone/${p.id}/forget`), '', { 'data-key': p.id, 'aria-label': `Forget ${p.name}, last used ${ago(p.seen)}`, 'data-tip': 'This phone will need a new code' }))))];
    const limit = s.system === 'linux' ? ' until you close its lid' : ' while it is plugged in and its lid is open';
    const away = [h('h3', {}, 'Away'), h('p', {}, s.canStay === false ? 'Your phone cannot reach a sleeping computer, and the office cannot keep this one awake. Change its sleep settings before you leave.' : s.away ? `On. This computer stays awake${limit}. The screen can still turn off and lock.` : 'Your phone cannot reach a sleeping computer. Turn this on before you leave.'),
      s.away && !s.plugged && h('p', { class: 'error', role: 'alert' }, 'This computer is on battery, so it will still go to sleep. Plug it in.'),
      s.canStay !== false && btn(s.away ? 'Let it sleep again' : 'Keep this computer awake', () => act('phone/away', { on: !s.away }), s.away ? '' : 'main', { 'data-key': 'away', 'data-tip': 'Lasts until you change it here or stop the office' })];
    const focused = body.contains(document.activeElement) && document.activeElement.dataset.key;
    body.replaceChildren(...[down && h('p', { class: 'error', role: 'alert' }, `${down} What you see here may be old.`), ...(ready ? [] : setup), ...access, ...(code || []), ...(phones || []), ...away].filter(Boolean));
    if (focused) ([...body.querySelectorAll('button:enabled')].find((b) => b.dataset.key === focused) || top.querySelector('h2')).focus();
  }

  const load = async () => {
    if (!busy) {
      try {
        const next = await api('phone');
        if (!busy) s = next;
        down = '';
      } catch (e) {
        down = e.message === 'Not found.' ? 'Restart the office server to use this.' : e.message;
      }
      draw();
    }
    setTimeout(() => body.isConnected && load(), 2500);
  };
  body.append(h('p', { class: 'hint' }, 'Checking Tailscale…'));
  setTimeout(load);
  return { nodes: [top, body] };
}
