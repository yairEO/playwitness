# playwitness

A plugin for [Claude Code](https://code.claude.com/docs). It lets the agent **show** a UI bug or a fix in a GitHub issue or PR, and not only describe it.

The agent writes the steps as a small [Playwright](https://playwright.dev) script. `playwitness` plays them on the app that runs on your computer, and makes:

- **screenshots**, when one picture is enough, or
- **a short video** with a mouse pointer and captions, when the problem is in the steps.

Then the agent uploads them into the issue or PR, with the steps and the script below them. So the next person, or agent, can play the same steps again.

A user writes a comment and sorts the products by price. The page loads again, and the comment is gone:

[![The comment field is empty after sorting, with the caption “The comment is gone”](docs/demo.jpg)](docs/demo.webm)

The plugin made this video itself, from [the example in its skill](plugin/skills/capture/SKILL.md#1-write-the-scenario).

## What you need

- `@playwright/test` 1.64 or newer in your project
- Node 22.4 or newer (20.17 or newer also works)
- an app that runs on your computer, **with its backend and database on your computer too**
- the [GitHub CLI](https://cli.github.com) `gh`, 2.99 or newer, signed in

## Install

In Claude Code:

```
/plugin marketplace add yairEO/playwitness
```

```
/plugin install playwitness@playwitness
```

This repo is private, so `git` on your computer must be able to read it.

## Set up a project

Do this once in each project. Ask Claude Code:

```
/playwitness:setup
```

It studies the project, asks you what it can't find, and writes one file: `playwitness.config.mjs`. That file says where the app runs, how to sign in, and how to check that the backend is local. See [the one of the demo app](demo/playwitness.config.mjs). Then it takes a test screenshot and a test video. Commit the file, so it works for everyone in the project.

## Use it

Just ask:

> Open an issue about the lost comment, and show it.

> Fix issue 12. Add a before and after to the PR.

The agent also picks it by itself when it writes about something that users see. To start it by hand, type `/playwitness:capture`.

## It only touches your computer

The steps click and save, so running them on real data would do harm. `playwitness` refuses to start:

- when the app is not on `localhost`;
- when `assertLocalBackend` in your settings finds a backend or a database on another computer, can't tell, or is missing.

It also stops when the page goes to another site after the sign-in. No option turns this off. It can't see everything: a tunnel to a remote database looks local. The pictures show what is in your local database, so use made-up data.

## Work on the plugin

| Folder | What is in it |
|---|---|
| `plugin/` | The plugin. Only this folder is installed. |
| `demo/` | A tiny shop with a login and one bug, and the tests that run the plugin on it |
| `docs/` | The video above |

```bash
cd demo
npm install
npx playwright install chromium
npm test
```

The tests leave their pictures in `demo/.playwitness/test/`. To try your changes in another project, install the plugin from your folder: `/plugin marketplace add <path to this folder>`.

The plugin has no version number on purpose: each push to `main` is an update.
