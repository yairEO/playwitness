# playwitness

It lets your AI coding agent **show** a UI bug or a fix in a GitHub issue or PR, and not only describe it. It is a plugin for [Claude Code](https://code.claude.com/docs), and [other agents](#other-agents) can use its two skills too.

The agent writes the steps as a small [Playwright](https://playwright.dev) script. `playwitness` plays them on the app that runs on your computer, and makes:

- **screenshots**, when one picture is enough, or
- **a short video** with a mouse pointer and captions, when the problem is in the steps.

Then the agent uploads them into the issue or PR, with the steps and the script below them. So the next person, or agent, can play the same steps again.

A user writes a comment and sorts the products by price. The page loads again, and the comment is gone:

https://github.com/user-attachments/assets/98b63ed4-ff5c-490e-9fc6-9118690fa359

The plugin made this video itself, from [the example in its skill](plugin/skills/capture/SKILL.md#1-write-the-scenario).

## What you need

- `@playwright/test` 1.63 or newer in your project. 1.64 makes better videos: in 1.63 the mouse pointer shows only during a click, and the FPS is always 25
- Node 22.4 or newer, or a Node 20 from 20.17 on
- an app that runs on your computer, **with its backend and database on your computer too**, or a UI library without a backend
- the [GitHub CLI](https://cli.github.com) `gh`, 2.99 or newer, signed in

## Install

This repo is private, so `git` on your computer must be able to read it.

### Claude Code

```
/plugin marketplace add yairEO/playwitness
```

```
/plugin install playwitness@playwitness
```

### Other agents

For Codex, Cursor, GitHub Copilot, Antigravity, OpenCode and others that read `SKILL.md` files. Run this in your project:

```bash
npx skills add yairEO/playwitness
```

[`skills`](https://github.com/vercel-labs/skills) asks which agents you use, and puts the skills `capture` and `setup` where they look for them. For most agents that is `.agents/skills/`. Later, `npx skills update` gets the newest version.

Without that tool, copy both folders in `plugin/skills/` to your agent's skills folder. Keep them next to each other: `setup` uses the script in `capture`.

See [what was tried so far](#what-was-tried-so-far).

## Set up a project

Do this once in each project. Ask your agent:

> Set up playwitness in this project.

In Claude Code you can also type `/playwitness:setup`.

It studies the project, asks you what it can't find, and writes one file: `playwitness.config.mjs`. That file says where the app runs, how to sign in, and how to check that the backend is local. See [the one of the demo app](demo/playwitness.config.mjs). Then it takes a test screenshot and a test video. Commit the file, so it works for everyone in the project.

## Use it

Just ask:

> Open an issue about the lost comment, and show it.

> Fix issue 12. Add a before and after to the PR.

The agent also picks it by itself when it writes about something that users see. To start it by hand in Claude Code, type `/playwitness:capture`.

### Change the size or the FPS

The window is 1440x900, and a video has 15 frames per second (FPS). For one capture, just say so: "record it at 25 fps". To change it for the whole project, add one or both lines to `playwitness.config.mjs`:

```js
export const size = "1920x1200"; // screenshots and videos
export const fps = 25; // videos only
```

A larger window makes text look smaller in a PR. More FPS makes larger files.
## What it can and can't do

**It can**

- take screenshots of the whole window or of one element
- record a short video, with a mouse pointer, captions, and a label such as "Before" or "After"
- sign in as one of your test users, and as another one for a bug about permissions
- capture one component from [Storybook](https://storybook.js.org)
- check the steps before it records: a video is only made after a rehearsal of the same steps passed
- upload the files into an issue or a PR, with the steps and the script below them

**It can't**

- **Record a site that is not on your computer,** such as production, staging or a preview link. That is on purpose, and no option allows it.
- **Undo what it saves.** The steps click and save in your local app. If they change your local database, you need your own way to reset it.
- **Get through a real SSO login or a one-time code.** It needs a login for development, or a session that you saved.
- **Judge a video.** The agent can't watch it. It looks at pictures from it, so play the video yourself before you share it.
- **Use another browser than Chromium,** or capture mobile apps, desktop apps, and the browser's own dialogs.
- **Upload to GitLab or Bitbucket.** It still makes the files, and you add them by hand.
- **Replace your tests.** It shows a bug or a fix once. It doesn't watch for it later.

### How it protects your data

The steps click and save, so running them on real data would do harm. `playwitness`:

- refuses an app that is not on `localhost`;
- refuses when `assertLocalBackend` in your settings finds a backend or a database on another computer, can't tell, or is missing;
- stops, once signed in, when a page tries to open another site;
- blocks, once signed in, what the app in the browser sends to other computers, such as a `POST` to a remote API or a WebSocket, and tells you. Reading from them still works, so fonts and images load.

**What it can't see:**

- what happens during the sign-in, since some logins go through another site;
- what your local backend sends to other systems by itself, such as emails or payments;
- what a script sends on purpose without the page, with Playwright's `page.request`;
- that a "local" database is a tunnel to a remote one;
- where data goes when `assertLocalBackend` asks the app and gets a wrong answer.

With `--storybook`, it doesn't check the backend, since Storybook has none. Everything in your local database can show up in the pictures, so use made-up data.

### What was tried so far

| | Works | Not tried yet |
|---|---|---|
| Agents | Claude Code, Antigravity | Codex, Cursor, GitHub Copilot, OpenCode |
| Systems | Windows, Linux | macOS |
| Packages | npm, Yarn, pnpm | |
| Apps | a demo app with a simple login, a UI library without a backend ([Tagify](https://github.com/yairEO/tagify)), and a Storybook ([react-css-highlight](https://github.com/yairEO/react-css-highlight)) | an SSO login |
| Uploads | a video in an issue | a PR |

## Work on the plugin

| Folder | What is in it |
|---|---|
| `plugin/` | The plugin: the two skills, and the scripts in `skills/capture/scripts/`. Only this folder is installed. |
| `demo/` | A tiny shop with a login and one bug, and the tests that run the plugin on it |

```bash
cd demo
npm install
npx playwright install chromium
npm run check
```

On a Mac, first run `sudo ifconfig lo0 alias 127.0.0.2`. The tests use that address as "another computer", and macOS doesn't have it until you add it.

The tests leave their pictures in `demo/.playwitness/test run/`. To try your changes in another project, install the plugin from your folder: `/plugin marketplace add <path to this folder>`.

The plugin has no version number on purpose: each push to `main` is an update.
