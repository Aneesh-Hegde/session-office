import { h, api, ago } from './ui.js';
import { portrait } from './sprites.js';
import { markdown } from './markdown.js';
import { STATUS, statusOf } from './chat.js';

export const HOWS = [
  ['fix', 'Review, then the author fixes it', 'The lead lists problems. They are typed into the session that did the work.'],
  ['review', 'Review only', 'The lead comes to you with its list. Nothing is changed.'],
  ['improve', 'Improve it directly', 'The lead edits the files itself, then comes to you.'],
];
const WHENS = [['ask', 'Ask me first'], ['auto', 'Start by itself'], ['off', 'Off']];
const ASK = { frontend: 'Frontend review', security: 'Security check', pr: 'PR review' };
const DOES = {
  frontend: 'Checks the UI, then fixes and improves it.',
  security: 'Looks for weak spots, then hardens the code.',
  pr: 'Reads a pull request and tells you if it is safe to merge.',
};
const btn = (text, onclick, cls = '', extra = {}) => h('button', { class: `btn ${cls}`, type: 'button', onclick, ...extra }, text);
const pick = (label, list, value) => h('select', { 'aria-label': label }, list.map(([v, t]) => h('option', { value: v, selected: v === value }, t)));
const count = (n) => (n ? `${n} file${n === 1 ? '' : 's'}` : 'its changes');

export function createLeads({ state, notice, nameOf, form, visit, changes }) {
  const leadOf = (id) => state.leads.find((l) => l.id === id);
  const call = (path, data = {}) => api(path, data).then(() => true, (e) => notice(e.message));
  const guard = (work) => (...args) => work(...args).catch((e) => notice(e.message));

  function says(j) {
    const who = leadOf(j.lead)?.name || 'A lead', name = j.author ? nameOf(j.author) : j.name;
    if (j.state === 'offered') return `${who} can look at ${count(j.files.length)} from ${name}.`;
    if (j.target && j.state === 'ready') return `${who} will start on ${name} as soon as they are free.`;
    if (j.target && j.state === 'reviewing') return `${who} is ${j.how === 'improve' ? 'improving' : 'reviewing'} ${name}.`;
    if (j.state === 'ready') return `${who} will review ${name} as soon as both are free.`;
    if (j.state === 'reviewing') return `${who} is ${j.how === 'improve' ? 'improving' : 'reviewing'} ${count(j.files.length)} from ${name}.`;
    if (j.state === 'passing') return `${who} is done. Its list goes to ${name} next.`;
    if (j.state === 'fixing') return `${name} is fixing what ${who} found.`;
    return j.error;
  }

  const outcome = (p) => (p.changed?.length ? `${p.how === 'fix' ? 'Reviewed, then its author changed' : 'Changed'} ${count(p.changed.length)}` : p.clean ? 'Nothing had to change' : { fix: 'Reviewed, then fixed by its author', improve: 'Listed fixes, changed no files', review: 'Reviewed, changes suggested' }[p.how]);
  const done = (p) => `${leadOf(p.lead)?.name || 'A lead'} is done with ${p.name}. ${outcome(p)}.`;
  const busyWith = (id) => {
    const jobs = state.reviews.filter((j) => j.lead === id && j.state !== 'offered'), now = jobs.find((j) => j.state === 'reviewing');
    return now ? `Working on ${now.name}${jobs.length > 1 ? `, ${jobs.length - 1} more waiting` : ''}` : jobs.length ? `${jobs.length} waiting` : DOES[id];
  };
  const send = guard(async (id, data) => {
    const { name } = await api(`leads/${id}/send`, data);
    notice(`${name} is with the ${leadOf(id).name}.`);
  });
  const heads = () => state.leads.filter((l) => l.head);
  const forPull = (p) => heads().map((l) => {
    const job = state.reviews.find((j) => j.lead === l.id && j.target?.url === p.url);
    if (job) return btn(`${l.name}: ${job.state === 'reviewing' ? 'on it' : job.state === 'paused' ? 'stuck' : 'waiting'}`, () => visit(l.id), 'sent', { 'data-tip': 'Open its office' });
    return btn(ASK[l.id], () => send(l.id, { what: p.url }), p.heads?.includes(l.id) ? 'hint-on' : '', { 'data-tip': `${DOES[l.id]} ${p.heads?.includes(l.id) ? 'This pull request changes files it looks after. ' : ''}Uses Claude tokens` });
  });
  const forSession = (id) => heads().filter((l) => l.id !== 'pr' && l.sessionId !== id).map((l) => btn(ASK[l.id], guard(async () => {
    await api('reviews', { sessionId: id, lead: l.id });
    notice(`${nameOf(id)} is with the ${l.name}.`);
  }), '', { 'data-tip': `${DOES[l.id]} Uses Claude tokens` }));

  const buttons = (j) => [
    j.state === 'offered' && btn('Start review', () => call(`reviews/${j.id}/begin`), 'main', { 'data-tip': `${HOWS.find(([v]) => v === j.how)[1]}. Uses Claude tokens` }),
    j.state === 'paused' && btn('Try again', () => call(`reviews/${j.id}/retry`), 'main', { 'data-tip': 'Do this step of the review again' }),
    btn(j.state === 'offered' ? 'Not now' : 'Cancel review', () => call(`reviews/${j.id}/remove`)),
  ].filter(Boolean);

  const editLead = guard(async (lead) => {
    const l = lead || { name: '', skill: '', files: '', when: 'ask', how: 'fix', sessionId: null };
    const skills = await api('skills').catch(() => []);
    const field = (label, el, hint) => h('label', { class: 'field' }, h('span', {}, label), el, hint && h('small', {}, hint));
    const name = h('input', { type: 'text', required: true, maxlength: 40, value: l.name, placeholder: 'Database lead' });
    const skill = h('input', { type: 'text', maxlength: 100, value: l.skill, list: 'skills', spellcheck: 'false', autocomplete: 'off' });
    const files = h('input', { type: 'text', maxlength: 500, value: l.files, spellcheck: 'false', autocomplete: 'off', placeholder: '*.sql, migrations/' });
    const when = pick('When it reviews', WHENS, l.when), how = pick('What it does', HOWS, l.how);
    const people = [...state.workers].sort((a, b) => a.name.localeCompare(b.name)).map((w) => [w.id, w.name]);
    if (l.sessionId && !people.some(([id]) => id === l.sessionId)) people.unshift([l.sessionId, nameOf(l.sessionId)]);
    const who = pick('Who does the reviews', [['', 'A new session each time'], ...people], l.sessionId || '');
    form(lead ? lead.name : 'New lead', [
      field('Name', name), field('Skill', skill, 'The skill it judges the work with. Leave empty for a plain review.'), h('datalist', { id: 'skills' }, skills.map((s) => h('option', { value: s }))),
      field('Looks after', files, 'File types like *.css, folders like public/, or file names, with commas between.'),
      field('When a session changes these files', when), field('What the lead does', how), field('Who does the reviews', who, 'An open session keeps its own memory and permissions.'),
    ], 'Save lead', () => api('leads', { id: l.id, name: name.value, skill: skill.value, files: files.value, when: when.value, how: how.value, sessionId: who.value || null }));
  });

  function askFor(id) {
    if (!state.leads.length) return notice('There are no leads yet. Add one in the org chart (g then o).');
    const lead = pick('Who should review it', state.leads.map((l) => [l.id, l.skill ? `${l.name} (${l.skill})` : l.name]));
    let how = state.leads[0].how;
    lead.onchange = () => (how = leadOf(lead.value).how) && choices.forEach((c) => (c.firstChild.checked = c.firstChild.value === how));
    const choices = HOWS.map(([v, title, note]) => h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'how', value: v, checked: v === how, onchange: () => (how = v) }), h('span', {}, h('b', {}, title), h('small', {}, note))));
    form(`Get ${nameOf(id)} reviewed`, [lead, ...choices], 'Send to lead', async () => {
      await api('reviews', { sessionId: id, lead: lead.value, how });
      notice(`${leadOf(lead.value).name} will review it.`);
    });
  }

  function chart({ head, openChat }) {
    const wrap = h('div', { class: 'body org' });
    let key = '';
    const person = (id) => {
      const w = state.byId.get(id);
      return h('button', { type: 'button', class: 'bay', onclick: () => openChat(id) }, h('i', { class: `led ${w ? statusOf(w) : ''}` }), h('strong', {}, nameOf(id)), h('time', {}, w ? STATUS[statusOf(w)] : 'In the server room'));
    };
    const review = (j) => h('div', { class: `note ${j.state === 'paused' ? 'stuck' : ''}` }, h('p', {}, says(j)), j.files.length > 0 && h('p', { class: 'hint' }, `${j.files.slice(0, 4).join(', ')}${j.files.length > 4 ? ` and ${j.files.length - 4} more` : ''}`),
      j.author && person(j.author), j.target?.url && h('a', { class: 'btn', href: j.target.url, target: '_blank', rel: 'noopener' }, 'Open on GitHub'), ['reviewing', 'passing'].includes(j.state) && j.reviewer && person(j.reviewer), h('div', { class: 'actions' }, buttons(j)));
    const row = (l) => {
      const jobs = state.reviews.filter((j) => j.lead === l.id), past = state.reviewed.filter((p) => p.lead === l.id).slice(0, 3);
      return h('li', {}, h('div', { class: 'boss-card' }, portrait(l.sessionId || l.id), h('div', {}, h('h3', {}, l.name), h('p', { class: 'hint' }, `${l.skill || 'No skill'}. Looks after ${l.files || 'nothing yet'}`),
        h('p', { class: 'hint' }, l.when === 'off' ? 'Off. You can still send work to it.' : `${l.when === 'auto' ? 'Starts by itself' : 'Asks you first'}. ${HOWS.find(([v]) => v === l.how)[1]}. ${l.sessionId ? `Done by ${nameOf(l.sessionId)}` : 'Done by a new session'}.`)),
      h('div', { class: 'actions' }, l.head && btn('Open office', () => visit(l.id), 'main', { 'data-tip': 'Give it work or read its reports' }), btn('Edit', () => editLead(l), '', { 'data-tip': 'Change its skill, files and what it does' }), !l.head && btn('Remove', () => call(`leads/${l.id}/remove`), '', { 'data-tip': 'Take this lead off the org chart' }))),
      h('div', { class: 'team' }, jobs.length ? jobs.map(review) : h('p', { class: 'hint' }, 'Nothing to review right now.'),
        past.map((p) => h('button', { type: 'button', class: 'bay', onclick: () => openChat(p.how === 'fix' && !p.clean ? p.author : p.reviewer) }, h('i', { class: 'led busy' }), h('strong', {}, p.name), h('time', {}, ago(p.at)), h('small', {}, outcome(p))))));
    };
    const draw = () => {
      const k = JSON.stringify([state.leads, state.reviews, state.reviewed.map((p) => [p.id, ago(p.at)]), state.workers.map((w) => [w.id, w.name, statusOf(w)])]);
      if (k === key) return;
      key = k;
      const at = wrap.scrollTop;
      wrap.replaceChildren(h('div', { class: 'top-boss' }, portrait('boss'), h('div', {}, h('h3', {}, 'You'), h('p', { class: 'hint' }, 'Leads check the work of the sessions and report to you.'))), h('ul', {}, state.leads.map(row)));
      if (!state.leads.length) wrap.append(h('p', {}, 'No leads yet. Add one and choose which files it looks after.'));
      wrap.scrollTop = at;
    };
    draw();
    return { nodes: [head('Org chart', 'Leads review what other sessions build'), h('div', { class: 'under' }, btn('New lead', () => editLead(), 'main')), wrap], refresh: draw };
  }

  function office(id, { head, openChat }) {
    const lead = () => leadOf(id);
    if (!lead()) return { nodes: [head('An empty office', 'Restart the office server to let the heads move in.')] };
    const who = h('div', { class: 'boss-card' }), jobs = h('div', { class: 'team' }), past = h('div', { class: 'reports' });
    const what = h('input', { type: 'text', required: true, spellcheck: 'false', autocomplete: 'off', placeholder: 'https://github.com/…/pull/12' });
    const note = h('input', { type: 'text', maxlength: 1000, autocomplete: 'off', placeholder: 'Optional' });
    const go = h('button', { class: 'btn main', 'data-tip': 'Type this into its session. Uses Claude tokens' }, 'Send');
    const error = h('p', { class: 'error', role: 'alert', hidden: true });
    let how = lead().how === 'improve' ? 'improve' : 'review';
    const choice = (v, title) => h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'head-how', value: v, checked: v === how, onchange: () => (how = v) }), h('span', {}, h('b', {}, title)));
    const f = h('form', { class: 'give', onsubmit: async (e) => {
      e.preventDefault();
      go.disabled = true;
      error.hidden = true;
      try {
        const { name } = await api(`leads/${id}/send`, { what: what.value, note: note.value, how });
        notice(`${name} is with the ${lead().name}.`);
        what.value = note.value = '';
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
      }
      go.disabled = false;
    } }, h('label', { class: 'field' }, h('span', {}, 'Pull request link, or a folder on this computer'), what), h('label', { class: 'field' }, h('span', {}, 'Anything to look at closely'), note),
    h('div', { class: 'pair' }, choice('review', 'Only review'), choice('improve', 'Review, then fix it')), error, h('div', { class: 'actions' }, go));
    const review = (j) => h('div', { class: `note ${j.state === 'paused' ? 'stuck' : ''}` }, h('p', {}, says(j)), h('div', { class: 'actions' }, j.target?.url && h('a', { class: 'btn', href: j.target.url, target: '_blank', rel: 'noopener' }, 'Open on GitHub'), j.reviewer && btn('Watch', () => openChat(j.reviewer), '', { 'data-tip': 'Open its conversation' }), buttons(j)));
    const opened = new Set();
    const report = (p) => {
      const text = h('div', { class: 'md' }), worker = p.how === 'fix' && !p.clean ? p.author : p.reviewer;
      const d = h('details', { open: opened.has(p.id) }, h('summary', { class: 'bay' }, h('i', { class: `led ${p.clean ? 'busy' : 'report'}` }), h('strong', {}, p.name), h('time', {}, ago(p.at)), h('small', {}, outcome(p))),
        h('div', {}, p.changed?.length > 0 && h('ul', { class: 'files' }, p.changed.map((x) => h('li', {}, x))), text,
          h('div', { class: 'actions' }, p.changed?.length > 0 && btn('See changes', () => changes(worker)), btn('Open conversation', () => openChat(worker)), p.url && h('a', { class: 'btn', href: p.url, target: '_blank', rel: 'noopener' }, 'Open on GitHub'))));
      const fill = () => d.open && !text.firstChild && api(`reports/${p.id}`).then((r) => (text.innerHTML = markdown(r.text)), (e) => (text.textContent = e.message));
      d.ontoggle = () => {
        opened[d.open ? 'add' : 'delete'](p.id);
        fill();
      };
      return d;
    };
    let key = '', pastKey = '';
    const draw = () => {
      const l = lead();
      if (!l) return;
      const w = state.byId.get(l.sessionId), mine = state.reviews.filter((j) => j.lead === id), old = state.reviewed.filter((p) => p.lead === id);
      const k = JSON.stringify([l, mine, w && [w.name, statusOf(w)]]);
      if (k !== key) {
        key = k;
        who.replaceChildren(portrait(l.sessionId || l.id, 5), h('div', {}, h('h3', {}, w ? w.name : 'Nobody sits here yet'), h('p', { class: 'hint' }, w ? `${STATUS[statusOf(w)]}. ${l.skill ? `Uses ${l.skill}.` : 'Uses no skill.'}` : `${l.sessionId ? 'Its session is closed, and is opened again for the next job.' : 'A new session does each job.'} Choose a session with Edit.`)),
          h('div', { class: 'actions' }, w && btn('Talk', () => openChat(w.id), '', { 'data-tip': 'Open its conversation' }), btn('Edit', () => editLead(l), '', { 'data-tip': 'Change its session, skill and files' })));
        jobs.replaceChildren(...(mine.length ? mine.map(review) : [h('p', { class: 'hint' }, 'Nothing to do right now.')]));
      }
      const pk = JSON.stringify(old.map((p) => [p.id, ago(p.at)]));
      if (pk !== pastKey) {
        pastKey = pk;
        past.replaceChildren(...(old.length ? old.map(report) : [h('p', { class: 'hint' }, 'Reports show up here, with the files that were changed.')]));
      }
    };
    draw();
    return { nodes: [head(lead().name, DOES[id]), h('div', { class: 'body office' }, who, h('h3', {}, 'Give it work'), f, h('h3', {}, 'Now'), jobs, h('h3', {}, 'Reports'), past)], refresh: draw };
  }

  return { chart, office, forPull, forSession, done, busyWith, askFor, says, buttons, of: (id) => state.reviews.filter((j) => (j.author && j.author === id) || (j.reviewer === id && ['reviewing', 'passing'].includes(j.state))) };
}
