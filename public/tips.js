import { h } from './ui.js';

const TIPS = {
  'All features': 'See everything the office can do, and how (f)',
  Today: 'What broke, who needs you, what finished (0)',
  'Sync up': 'Hear everyone with news in the meeting room (g then u)',
  'New session': 'Start someone new on a task (g then n)',
  'Org chart': 'See your leads and what they are reviewing (g then o)',
  'Get it reviewed': 'Send this work to a lead with the right skill',
  'Start review': 'Let the lead look at this work. Uses Claude tokens',
  'Not now': 'Leave this work as it is',
  'Cancel review': 'Stop following this review. A session that already started keeps working',
  'New lead': 'Add someone who reviews certain files',
  'Save lead': 'Save this lead',
  'Send to lead': 'Start the review. Uses Claude tokens',
  Tablet: 'Approvals, unread answers, merge desk and more (t)',
  'See changes': 'See the files it changed, with ready git commands',
  'Hand over': 'Get a note with what is done and what is left. Uses tokens',
  'Ask for the note': 'Type the request into this session. Uses tokens',
  'Save replies': 'Save these quick replies',
  'Edit quick replies': 'Write your own one-key replies',
  'Allow once': 'Allow this one action',
  Refuse: 'Refuse this action',
  'Open chat': 'Talk to this session on the tablet',
  'Copy commands': 'Copy these, then run them in a terminal yourself',
  'All changes': 'Back to the list of sessions',
  Staff: 'List everyone in the office (g then p)',
  'Meeting room': 'Open your backlog of tasks (g then m)',
  PRs: 'See your open pull requests (g then r)',
  'Pull requests': 'See your open pull requests (g then r)',
  'Server room': 'Browse every saved session (g then s)',
  Tabs: 'List your terminal tabs (g then w)',
  Music: 'Play the radio, or control Spotify and YouTube (g then j)',
  'Notify me': 'Turn on notifications for when a session needs you',
  'Notifications on': 'Turn notifications off',
  '?': 'Show every keyboard shortcut (?)',
  Search: 'Find any session, open or saved (Space)',
  New: 'Start someone new on a task',
  'Refresh now': 'Load the new version of this page',
  '×': 'Close this panel (Esc)',
  Cancel: 'Close without doing anything',
  'Mark as read': 'Send this session back to its desk',
  'Show tab': 'Bring its terminal tab to the front',
  Show: 'Bring this terminal tab to the front',
  'Let go': 'Lay this session off, or send it back with notes',
  Send: 'Send your message to this session (Enter)',
  Stop: 'Interrupt what this session is doing',
  'Catch me up': 'Get a three-line recap. Uses a few Claude tokens',
  'Remind me': 'Bring this session back to your office at a time you choose',
  'When done…': 'Pass its answer on to another session when it finishes',
  'Expand all': 'Show the full output of every step (o)',
  'Collapse all': 'Shorten the long outputs again (o)',
  'Yes, once': 'Allow this one action',
  No: 'Refuse this action',
  Hide: 'Hide the recap',
  'Load earlier messages': 'Show older parts of this conversation',
  'Add task': 'Put this in your backlog (Enter)',
  Remove: 'Take this off the list',
  Give: 'Give this task to the session you chose',
  'Open session': 'Open the conversation working on this',
  'Close it in Linear': 'Open the issue in Linear, so you can close it there',
  'Bring in wiki tasks': 'Add your open wiki tasks to this backlog',
  'Bring in Linear issues': 'Add issues assigned to you. Uses Claude tokens',
  'Add to backlog': 'Save this as a task for later',
  'Give to a session': 'Choose a session to work on this',
  Logs: 'Open the logs in Grafana',
  'Open the full note': 'Open the bug bounty note in Obsidian',
  'Run it now': "Start today's bug bounty now. It takes a while",
  'Show only the worst': 'Show only the most serious errors',
  'Wrap up the day': 'Write a daily note and a message for your team (g then e)',
  Schedule: 'Start tasks on chosen days and times (g then c)',
  'Open the meeting room': 'Open your full backlog',
  'Open the full work log': 'See every finished task',
  'Try again': 'Try this step of the chain again',
  'Cancel chain': 'Stop passing the answer on',
  'Cancel reminder': 'Remove this reminder',
  'Open its session': 'Open the conversation that made this pull request',
  'Open on GitHub': 'Open this pull request in a new browser tab',
  Refresh: 'Ask GitHub again now',
  'New scheduled task': 'Choose a task, days and a time',
  Resume: 'Turn this scheduled task back on',
  'Open last run': 'Open the conversation from the last run',
  'Write it': 'Claude writes both texts for you to edit. Uses tokens',
  'Write it again': 'Replace both texts with new ones. Uses tokens',
  'Save to wiki': "Save this as today's daily note",
  Copy: 'Copy the message, ready to paste into Slack',
  'Send one task to several': 'Type the same task into every session you pick',
  'Open conversation': 'Read the whole conversation',
  'Start session': 'Start a new session on this task',
  'Have it sign': 'Do what you chose above',
  'Set reminder': 'Save this reminder',
  'Start chain': 'Pass the answer along these steps',
  'Add another step': 'Add someone who gets the answer after the last step',
  Save: 'Save this scheduled task',
  'In 1 hour': 'Set the time to one hour from now',
  'Tomorrow at 10': 'Set the time to tomorrow at 10:00',
  'Monday at 10': 'Set the time to next Monday at 10:00',
  Previous: 'Go back one song',
  Next: 'Skip to the next song',
  Play: 'Play this song',
};
const KINDS = [
  ['.song button', { Pause: 'Pause this song' }],
  ['.note button', { Pause: 'Stop this task from running until you resume it' }],
  ['.tile, .who, .meter', 'Open this conversation'],
  ['.chip', 'Show only this kind of work'],
  ['.btn[data-key]', 'Play or stop this station'],
  ['.found .bay', 'Open this conversation (Enter)'],
  ['summary.bay', 'Show or hide the answer'],
  ['.tablet .line', 'Open this'],
  ['.tablet summary', 'Show or hide the changed lines'],
  ['.more', 'Show or hide the rest of this output'],
  ['.bay', 'Open this'],
];

export function tipFor(el) {
  if (el.matches('.feature')) return null;
  if (el.dataset.tip) return el.dataset.tip;
  const text = el.textContent.trim().replace(/ \(\w\)$/, '');
  if (Object.hasOwn(TIPS, text)) return TIPS[text];
  if (/^Show all \d+/.test(text)) return 'Show the full list';
  if (/^Send to \d+/.test(text)) return 'Type the task into each session you picked';
  for (const [match, tip] of KINDS) {
    if (!el.matches(match)) continue;
    if (typeof tip === 'string') return tip;
    if (tip?.[text]) return tip[text];
  }
  return null;
}

export const TARGETS = 'button, a.btn, summary';

export function createTips() {
  const box = h('div', { id: 'hint', role: 'tooltip', popover: 'manual' });
  document.body.append(box);
  let timer, on = null;
  const hide = () => {
    clearTimeout(timer);
    on = null;
    if (box.matches(':popover-open')) box.hidePopover();
  };
  const show = (el) => {
    const text = el.isConnected && tipFor(el);
    if (!text) return;
    box.textContent = text;
    box.showPopover();
    const r = el.getBoundingClientRect(), b = box.getBoundingClientRect();
    const above = r.top - b.height - 8;
    box.style.left = `${Math.max(8, Math.min(innerWidth - b.width - 8, r.left + r.width / 2 - b.width / 2))}px`;
    box.style.top = `${above >= 8 ? above : Math.min(innerHeight - b.height - 8, r.bottom + 8)}px`;
  };
  const aim = (el, wait) => {
    if (el === on) return;
    hide();
    if (!el) return;
    on = el;
    timer = setTimeout(() => show(el), wait);
  };
  addEventListener('pointerover', (e) => e.pointerType !== 'touch' && aim(e.target.closest?.(TARGETS), 300));
  addEventListener('focusin', (e) => {
    const el = e.target.closest?.(TARGETS);
    if (el?.matches(':focus-visible')) aim(el, 600);
  });
  addEventListener('focusout', hide);
  addEventListener('pointerdown', hide, true);
  addEventListener('keydown', hide, true);
  addEventListener('scroll', hide, true);
  document.documentElement.addEventListener('pointerleave', hide);
  new MutationObserver(() => on && !on.isConnected && hide()).observe(document.body, { childList: true, subtree: true });
}
