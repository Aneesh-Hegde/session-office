<p align="center">
  <img src="docs/banner.png" alt="Pretend To Work Inc. Every Claude Code session gets a desk. You get the big one." width="100%">
</p>

# Pretend To Work Inc.

A pixel office for your Claude Code sessions. Each session is a person at a desk, and you are the boss. When someone finishes or needs an answer, they walk into your office and wait.

It runs on a Mac, on Linux, and on Windows through WSL. It has no dependencies.

[Set it up](#set-it-up) | [The office](#the-office) | [Your tablet](#your-tablet) | [Your three heads](#your-three-heads) | [From your iPhone](#from-your-iphone) | [Settings](#settings)

![The office: people at their desks, three waiting in your office, the lounge and the server room](docs/office.png)

- **See every session at once.** Who is working, who is stuck, who is done and who is asleep in the lounge.
- **Talk to the session you already have open.** Messages are typed into it, never into a copy. Works with Ghostty on a Mac, and with tmux anywhere.
- **Answer from one place.** Allow or refuse permission prompts, and reply to finished work with one key.
- **Get work reviewed.** Three heads look after frontend, security and pull requests.
- **Leave your desk.** Do the same from your iPhone, over your own private network.

## Set it up

You need [Claude Code](https://claude.com/claude-code) and [Node](https://nodejs.org/en/download) 20 or newer. The setup looks at your system, checks what is there, and prints the command that fixes each missing part. It installs nothing by itself.

| | Mac | Linux | Windows |
|---|---|---|---|
| Where to run it | Any terminal | Any terminal | Inside WSL (`wsl --install`) |
| Typing into open sessions | Ghostty or tmux | tmux | tmux |
| Pull requests | `gh` | `gh` | `gh` |
| Keep the computer awake | Yes | With systemd | No, change its sleep settings |
| Spotify and YouTube in Brave | Yes | No | No |

The office radio works everywhere.

**As a Claude Code mod.** Type this in a terminal session of Claude Code:

```
/plugin install session-office --marketplace Aneesh-Hegde/session-office
```

Then type `/office setup ~/code`, with the folder your projects are in.

| Command | What it does |
|---|---|
| `/office` | Starts the office and opens it in your browser |
| `/office setup <folder>` | Checks this computer and saves your projects folder |
| `/office status` | Says if it is running and who is waiting |
| `/office restart` | Uses the new version after an update |
| `/office stop` | Closes it |

The office keeps running after you close that session.

**From a copy of the code.**

```
gh repo clone Aneesh-Hegde/session-office
cd session-office
npm run setup
```

Later, `npm start` runs it in that terminal, at http://localhost:4545.

On a Mac, the first time it types into a Ghostty tab, macOS may ask to let your terminal control Ghostty. Allow it.

### Using tmux

tmux keeps terminal sessions running in the background, and lets the office type into them. It works in any terminal app. Start Claude inside it:

```
tmux new -s work
claude
```

Press `Ctrl+B` then `c` for another window, and start another Claude there. `Ctrl+B` then `d` leaves everything running, and `tmux attach -t work` brings it back. Sessions outside tmux still show up in the office. You can read them there, but not type into them unless they are in Ghostty on a Mac.

Everything else is optional: a wiki for the bug bounty and backlog, Linear, Spotify or YouTube in Brave, and [your iPhone](#from-your-iphone).

Press `t` for your tablet, `f` for every feature and `?` for every key. Hover over a button to see what it does.

## The office

| Place | What it is |
|---|---|
| Desks | Sessions open now. Click one, or walk up with `h j k l` and press `e`. |
| Your office | Finished sessions wait here with a number until you reply or press `r`. Press the number to open one. |
| Your computer (`g f`) | Errors since the last bug bounty, as posts with links to the logs. |
| Newspaper stand (`b`) | The latest bug bounty. A paperboy brings the new one. |
| Office board (`0`) | Live updates. Opens Today: what broke, who needs you, who is stuck, what is left, tokens used. |
| Meeting room (`g m`) | Your backlog as sticky notes: to do, doing and done. Drag a note to Doing to work on it yourself, or give it to a session. Double-click to rewrite one, star it to keep it on top. Can bring in tasks from the wiki and Linear. |
| Server room (`g s`) | Every saved session on its own disk, one rack for each kind of work. Hover over a disk to see its name, click it to open that session. |
| Portrait on the open floor | The month's biggest task: what you spent the most days on. You can hang another one. |
| Trophy shelf, in the meeting room | A cup for the biggest task of each finished month. Hover over one to see what it was for. |
| Mail tray, by your office door | Your open pull requests, checked every two minutes. A red envelope has failed checks. |
| Token meter, on your office wall | Tokens written today. It spins faster as sessions write more. |
| Alarm light, on your office door | Turns while an S1 is new or rising, until you read the bug bounty. Then it stays lit. |
| Lounge | Sessions unused for two days, a PS5 and a jukebox for music. |

`e` uses whatever is closest, and a prompt shows what that is.

While a session works, its monitor shows what is happening in it. Walk up, or hover over the person or the monitor, to read it. It comes from the saved conversation, so it follows a second or two behind the tab.

People stay where they are when you walk up to talk. Someone further away comes to you.

Desks fill up the longer a session has been open: a mug after 4 hours, sticky notes after a day, paper after 3 days and piles of it after a week.

The office dog sleeps by your desk, and sits with whoever has waited for you the longest.

It gets dark outside after 7 in the evening. It rains while today's bug bounty has a new or rising S1. When one of your pull requests is merged, there is confetti.

## Your tablet

Press `t` (or `g a` in a conversation). It works like Slack: channels on the left, one conversation or list on the right.

![The tablet, with a permission prompt to allow or refuse](docs/tablet.png)

- **Approvals**: permission prompts from every session. `j` and `k` move, `y` allows once, `x` refuses. Questions with several choices still have to be answered in their tab.
- **Unread answers**: press a number to send that quick reply, or `r` to mark it as read. Write your own replies with **Edit quick replies**.
- **Merge desk**: free sessions with changes that are not committed. See the diff, tick files, then copy the git and `gh` commands. It never runs them. Files that may hold secrets are hidden and not ticked. Obsidian vaults are left out.
- **Leaderboard**: tokens written and answers finished today, for sessions in the office.
- **Month's biggest task**: ranked by days worked, then answers finished.
- **Team memory**: once a repo has three reviews that found problems, **Look for repeats** finds mistakes that keep coming back. You edit, add or skip each rule. Added rules go into that repo's `CLAUDE.md`, not committed.
- **People**: chat with any session.

## Working with a session

- The conversation looks like Claude Code, with the same diffs and images. Click an image to see it in full size. Type to it, stop it, or answer a permission prompt.
- **Type `/`** for Claude Code's commands: the same list the session has, with your skills and plugins. Arrow keys move, Tab fills one in, Enter runs it. What a command prints shows in the conversation. Some, such as `/model` without a name, open a screen in the session's tab. Choose there, or press **Close it**. After `/clear`, the chat follows the tab to its new conversation. From a phone you can type your skills, `/compact`, `/context` and `/recap`.
- **Picture** adds pictures to a message. Paste or drop them too. The editor opens first: draw, arrow, box, text, black out private parts, crop and rotate. They go into the open session as real images. Copies stay in `data/pictures` for 30 days.
- **Catch me up** (`c`) gives a three-line recap. **Remind me** brings the session back later.
- **When done…** passes its answer on to other sessions, step by step.
- **Get it reviewed** sends its work to a head or a lead.
- **See changes** opens the merge desk for it.
- **Hand over** asks for a note: what is done, what is left and which files matter. The same session keeps the work, unless you choose to start a new one.
- **Let go** (`X`): a layoff moves it to the server room and can close its tab. A PIP sends it back to work with your notes.

Messages go into the session itself, never a copy:

- Open in a Ghostty tab or in tmux: typed into it, with the permissions it has there. Multiple-choice questions have to be answered in the tab.
- Not open anywhere: continued through `claude -p`. Anything that would need a permission prompt is refused and shown.

## Your three heads

Three heads have their own office at the top of the open floor. Walk in and press `e`, click the office, or press `g` then `1`, `2` or `3`.

| Head | What it does | Done by the session called |
|---|---|---|
| Frontend | Reviews the UI, then fixes and improves it, with `frontend-design:frontend-design` | `frontend` |
| Security | Checks for security hardening, then hardens the code, with `infra-security-audit` and any scanner installed on this computer, such as gitleaks | `Infra security` |
| PR review | Reads a pull request and says if it is safe to merge. It changes nothing | `pr-reviews` |

Give them work in one of these ways:

- **Pull requests** (`g r`): press **Frontend review**, **Security check** or **PR review**. A gold ring marks a head that looks after files in that pull request.
- **In the office**: paste any pull request link, or a folder on this computer. Choose **Only review** or **Review, then fix it**.
- **See changes**: press **Frontend review** or **Security check** to send a session's own changes.

The request is typed into the head's open session. If it is busy, the work waits. When it is done it walks to you, and its office keeps the report with the files that were changed.

To fix a pull request, a head works in your local copy of the repo, next to this one. It switches branch only if that copy has no uncommitted changes. Otherwise, or if there is no local copy, it lists the fixes. Heads are told not to commit, push, or write anything on GitHub.

If you open a new session with the same name, it takes over the office. Choose another session, skill or file list with **Edit**.

## Org chart: leads and reviews

Press `g o`. It shows your heads, and you can add more leads. A lead has a skill and a list of files it looks after. When a session finishes and has changed those files, its lead can review the work.

What a lead does:

- **Review, then the author fixes it**: the lead lists problems, and the list is typed into the session that did the work. If nothing is wrong, the lead comes to you instead.
- **Review only**: the lead comes to you with its list.
- **Improve it directly**: the lead edits the files itself.

When it starts:

- **Ask me first** (default): the conversation shows a **Start review** button. Nothing runs until you press it.
- **Start by itself**: no question asked. Every matching piece of work then uses tokens.
- **Off**: only when you use **Get it reviewed**.

Good to know:

- Each piece of work gets one round. A fix made after a review is not reviewed again.
- A review is done by a new session, or by an open one you choose. A new one leaves once it has handed its list over.
- Files are noticed when a session changes them with its edit tools or a shell command. For files changed by a subagent, use **Get it reviewed**.
- Leads are told not to commit or push.

## Your day

- **Sync up** (`g u`): up to 12 sessions with news report one by one on a big screen. Arrow keys move, Space pauses, Enter opens the conversation, Esc ends it.
- **Pull requests** (`g r`): your open ones, newest first, with the session behind each.
- **Schedule** (`g c`): starts a task on chosen days and times while the office is running. A task missed by more than three hours waits for its next day.
- **Send one task to several** (`g b`): types the same task into each session you pick.
- **Wrap up the day** (`g e`): writes a daily note for the wiki and a message to paste to your team. It never sends anything.
- **Work log** (`g l`) keeps every result. **Tabs** (`g w`) lists every Ghostty tab and tmux window. **Search** is Space.
- **Notify me** sends a notification when a session needs you and the office is not in front.
- **Music** (`p` for the radio, `g j` for the rest) also controls Spotify or YouTube in Brave. Allow the macOS prompt, and turn on View, Developer, Allow JavaScript from Apple Events in Brave.

## From your iPhone

<p align="center">
  <img src="docs/phone.png" alt="The office on an iPhone: who needs you, and a request to allow or refuse" width="560">
</p>

Press `g i` and follow the steps. You need Tailscale on the computer and the iPhone, signed in to the same account. Then run `tailscale serve --bg 4545` once (with `sudo` on Linux), press **Turn on**, then **Add a phone**.

On the phone, open the address, add it to the Home Screen, open it from there and type the code.

- Tap a session to read it, send a message or pictures, use a quick reply, stop it, or mark its answer as read. Messages go into the session that is already open.
- A permission request shows the whole command with **Allow once** and **Refuse**. Requests too long to show, and questions with choices, have to be answered on the computer.
- **Give work to a head** sends a pull request link to one of your three heads.
- The phone cannot start or close sessions, lay anyone off, or change settings.
- The office still listens only on this computer. Tailscale passes requests on, and the office accepts only your own Tailscale account, over HTTPS, from a paired phone. It is off until you turn it on.
- A code works once, for five minutes. A paired phone needs a new code after 90 days, or when you press **Forget**.
- Do not use Tailscale Funnel for the office. That is a public link, and the office will not turn on phone access while one is open.
- **Keep this computer awake** needs the lid open, and on a Mac the charger too. It ends when you stop the office.

## What uses tokens

Tasks and messages you send, reviews, handover notes, Look for repeats, the error feed, Catch me up, Wrap up the day, Bring in Linear issues, When done… and scheduled tasks. Everything else only reads files on your computer or asks GitHub.

## Settings

Environment variables:

| Name | Meaning | Default |
|---|---|---|
| `PORT` | Where the office opens | `port` in settings, or `4545` |
| `OFFICE_HOME` | Its folders are offered for new sessions | `home` in settings, `~/Documents/code` if it exists, or your home folder |
| `OFFICE_WIKI` | Your wiki | `wiki` inside `OFFICE_HOME` |
| `OFFICE_DATA` | Where the office keeps its files | `data/` in the code if it exists, or `~/.session-office` |
| `OFFICE_CLAUDE` | The Claude command | `claude` |

In `settings.json`, in the folder where the office keeps its files:

| Name | Meaning |
|---|---|
| `home`, `port` | Set by the setup |
| `linearUserId` | Whose Linear issues to bring in |
| `quickReplies` | Your one-key replies |
| `monthPick` | The task you chose for each month |
| `briefJob` | The launchd job (Mac) or systemd user service (Linux) behind "Run it now" |
| `feedSession` | The session that checks the logs for the error feed, when you press **Refresh** there. By default, one with "alerts" and "bug" in its name. |

`data/categories.json` has the words that sort sessions into racks. It appears once you change a session's category. `data/leads.json` has your leads.

`data/` is git-ignored because it contains your prompts and answers.

## Changing the code

The page is in `public/`, and a refresh is enough to see changes there. The server is `server.js` and `lib/`, and it needs a restart: Ctrl+C, then `npm start`, or `/office restart`.

The mod is `.claude-plugin/` and `hooks/`. It only runs `bin/office.js`. People with the mod get your changes only when the version in `.claude-plugin/plugin.json` goes up. Check it with `claude plugin validate .` and `claude plugin test .`.
