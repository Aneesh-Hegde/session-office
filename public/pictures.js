import { h } from './ui.js';
import { loadPicture, now, openEditor, thumb, toFile } from './editor.js';

const MOST = 6;
const held = new Map();
export const hasPictures = () => [...held.values()].some((p) => p.length);

const images = (data) => [...(data?.files || [])].filter((f) => f.type.startsWith('image/'));

export function createPictures({ key, box, target, send, notice, unreachable = 'Could not reach the office server. Start it with /office in Claude Code, or npm start.' }) {
  if (!held.has(key)) held.set(key, []);
  const pics = held.get(key), tray = h('div', { class: 'tray', hidden: true });
  let editor = null;

  function draw() {
    tray.hidden = !pics.length;
    tray.replaceChildren(...pics.map((p, i) => h('div', { class: 'tiny' },
      h('button', { type: 'button', 'aria-label': `Edit picture ${i + 1}`, 'data-tip': 'Draw on, crop or change this picture', onclick: () => edit(i) }, thumb(p)),
      h('button', { type: 'button', class: 'off', 'aria-label': `Remove picture ${i + 1}`, 'data-tip': 'Remove this picture', onclick: () => {
        pics.splice(pics.indexOf(p), 1);
        draw();
        box.focus();
      } }, '×'))));
  }

  function edit(at) {
    editor = openEditor({ pics, at, caption: box.value, addMore: () => file.click(), onclose: (caption) => {
      editor = null;
      box.value = caption;
      box.dispatchEvent(new Event('input'));
      draw();
      box.focus();
    }, onsend: send });
    listen(editor.node);
  }

  async function add(files) {
    if (box.readOnly || box.disabled) return;
    const first = pics.length;
    for (const f of files) {
      if (pics.length >= MOST) {
        notice(`You can send up to ${MOST} pictures at a time.`);
        break;
      }
      try {
        pics.push(await loadPicture(f));
      } catch (e) {
        notice(e.message);
      }
    }
    if (pics.length === first) return;
    draw();
    if (editor) editor.added(first);
    else if (box.isConnected) edit(first);
  }

  function listen(el) {
    el.addEventListener('paste', (e) => {
      const found = images(e.clipboardData);
      if (!found.length || e.clipboardData.getData('text/plain')) return;
      e.preventDefault();
      add(found);
    });
    const over = (e) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      el.classList.toggle('dropping', e.type === 'dragover');
    };
    el.addEventListener('dragover', over);
    el.addEventListener('dragleave', over);
    el.addEventListener('drop', (e) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      over(e);
      const found = images(e.dataTransfer);
      if (found.length) add(found);
      else notice('Only pictures can be dropped here.');
    });
  }

  const file = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: () => {
    const chosen = [...file.files];
    file.value = '';
    add(chosen);
  } });
  const button = h('button', { type: 'button', class: 'btn add-picture', 'data-tip': 'Add a picture and draw on it before sending. You can also paste or drop one', onclick: () => file.click() }, 'Picture');
  listen(target);
  draw();

  async function upload() {
    const sent = [...pics], ids = [];
    for (const p of sent) {
      if (p.sent?.state !== now(p)) {
        const data = await toFile(p);
        const res = await fetch('/api/pictures', { method: 'POST', headers: { 'content-type': data.type }, body: data }).catch(() => null);
        const reply = await res?.json().catch(() => null);
        if (!reply) throw new Error(unreachable);
        if (!res.ok) throw new Error(res.status === 404 || reply.error === 'Expected JSON.' ? 'Restart the office server to send pictures.' : reply.error);
        p.sent = { state: now(p), id: reply.id };
      }
      ids.push(p.sent.id);
    }
    return { ids, clear: () => {
      for (const p of sent) if (pics.includes(p)) pics.splice(pics.indexOf(p), 1);
      draw();
    } };
  }

  return { tray, button: [button, file], count: () => pics.length, upload };
}
