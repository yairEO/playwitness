# 🎥 playwitness

**Your AI agent says the bug is fixed. Now it can show you.**

`playwitness` turns your coding agent into a witness. It opens your app, goes through the steps like a user, and checks them on the way. Then it puts a screenshot or a short video into the GitHub issue or PR, together with a script that plays the same steps again.

| Before: a user sorts the list, and the comment is lost | After: the same steps, and the comment stays |
|---|---|
| ![A shop page after sorting by price. The comment field is empty. Caption: "Before: The comment is gone"](docs/before.jpg) | ![The same page after the same steps. The comment field still says "Two more, please". Caption: "After: The comment is still there"](docs/after.jpg) |

Some bugs are in the steps, not in one picture. For those, it records a video with a mouse pointer and captions:

https://github.com/user-attachments/assets/98b63ed4-ff5c-490e-9fc6-9118690fa359

Nobody edited these. `playwitness` made them from [the example script in its own skill](plugin/skills/capture/SKILL.md#1-write-the-scenario).

**[Install it](#install)** · [See it in a real project](#see-it-in-a-real-project) · [See what it can't do](#what-it-cant-do) · [How it protects your data](#how-it-protects-your-data)

## You also get the exact steps

The agent writes the steps as a script, and `playwitness` plays that script to make the pictures or the video. So the script is exactly what happened in them. It goes right below them, in the issue or PR. This is the one of the video above:

<details>
<summary>Scenario (click to open)</summary>

1. On `Products`, a user types `Two more, please` in `Comment`.
2. They click `Sort by price`.
3. Expected: the products are sorted, and the comment is still there.

Script for the `playwitness` plugin. Options: `--label Before`

```js
// Not shown: open the page and wait for real data, not for the loading skeleton.
export const setup = async ({ page }) => {
  await page.goto("/home");
  await page.getByRole("cell", { name: "Desk lamp" }).waitFor();
};

export default async ({ page, screenshot, caption, expect, label }) => {
  const comment = page.getByLabel("Comment");
  await caption("1. Write a comment", comment);
  await comment.pressSequentially("Two more, please", { delay: 40 });
  await expect(comment).toHaveValue("Two more, please"); // the step worked
  const sort = page.getByRole("button", { name: "Sort by price" });
  await caption("2. Sort by price. Expected: the comment stays", sort);
  await sort.click();
  await expect(page.getByRole("row").nth(1)).toContainText("Pencil");
  if (label === "After") await expect(comment).toHaveValue("Two more, please"); // the bug itself: fails in Before
  await caption(label === "After" ? "The comment is still there" : "The comment is gone", comment);
  await screenshot("comment-after-sort");
};
```

</details>

An agent can't watch a video, but it can run this script. It sees the bug for itself, and makes the After with the same steps. Just ask:

> Run the scenario from issue 12.

It needs the plugin, the project's settings file, and similar data in the local app.

## See it in a real project

[react-css-highlight](https://github.com/yairEO/react-css-highlight) is a React library that highlights words in a text. It had a real bug: close a panel, open it again, and the highlight is gone.

| Before | After |
|---|---|
| ![A panel with a text, after it was closed and opened again. No word is highlighted. Caption: "Before: Expected: "important" is highlighted. Now: it is not"](docs/real-before.jpg) | ![The same panel after the same steps. The word "important" is highlighted three times. Caption: "After: "important" is highlighted again"](docs/real-after.jpg) |

1. [The issue](https://github.com/yairEO/react-css-highlight/issues/16) describes the bug in words and code.
2. [The agent's comment](https://github.com/yairEO/react-css-highlight/issues/16#issuecomment-8287814957) shows it in a video, with the steps and the script.
3. [The pull request](https://github.com/yairEO/react-css-highlight/pull/29) fixes it. Its Before and After videos are made with that same script. It is merged.

## What changes for your team

| Without it | With it |
|---|---|
| "Sorting is broken", and someone has to ask for the steps | The steps, a picture of the bug, and a script that repeats it |
| "Fixed", and the reviewer has to run the branch to see it | Before and After, made with the same steps |
| The next person or agent guesses how to get to the bug | They run the script, and they are there |

## Why agents write better issues and PRs with it

An agent that only reads code can describe a bug that doesn't exist, or a fix that doesn't work. To make a capture, it has to use the app:

- **It sees the bug before it writes about it.** If the bug doesn't show up, the agent finds out before you do.
- **It tests its own steps.** It rehearses them first, and a video is only recorded after every check passed.
- **It can prove the fix.** The same script runs on the fixed code, now with a check that the bug is gone.
- **It sees what your users see.** That can bring up cases and bugs that the code alone doesn't show, and they make the issue, the fix and the tests better.

## How it works

1. **You ask:** "Open an issue about the lost comment, and show it." The agent also thinks of it by itself when it writes about something that users see.
2. **The agent chooses** a screenshot, a video, or nothing when a picture wouldn't help. Then it writes the steps as a small [Playwright](https://playwright.dev) script.
3. **`playwitness` plays the steps** on the app that runs on your computer, and makes the pictures or the video.
4. **The agent uploads them** into the issue or PR, with the steps and the script below them.

It uses the Playwright that your project already has. There is no service to sign up for, and nothing is added to your `package.json`.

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

### What you need

- `@playwright/test` 1.63 or newer in your project. 1.64 makes better videos: in 1.63 the mouse pointer shows only during a click, and the FPS is always 25
- Node 22.4 or newer, or a Node 20 from 20.17 on
- an app that runs on your computer, **with its backend and database on your computer too**, or a UI library without a backend
- the [GitHub CLI](https://cli.github.com) `gh`, 2.99 or newer, signed in, and write access to the repo. Without them you still get the files, and add them by hand

## Set up a project

Do this once in each project. Ask your agent:

> Set up playwitness in this project.

In Claude Code you can also type `/playwitness:setup`.

It studies the project, asks you what it can't find, and writes one file: `playwitness.config.mjs`. That file says where the app runs, how to sign in, and how to check that the backend is local. See [the one of the demo app](demo/playwitness.config.mjs). Then it takes a test screenshot and a test video. Commit the file, so it works for everyone in the project.

## Use it

Just ask:

> Open an issue about the lost comment, and show it.

> Fix issue 12. Add a before and after to the PR.

> Record the new menu for the PR, as the `viewer` user.

To start it by hand in Claude Code, type `/playwitness:capture`.

It can capture the whole window, one element, or one component from [Storybook](https://storybook.js.org). It can sign in as any of your test users, which helps with bugs about permissions.

### Change the size or the FPS

The window is 1440x900, and a video has 15 frames per second (FPS). For one capture, just say so: "record it at 25 fps". To change it for the whole project, add one or both lines to `playwitness.config.mjs`:

```js
export const size = "1920x1200"; // screenshots and videos
export const fps = 25; // videos only
```

A larger window makes text look smaller in a PR. More FPS makes larger files.

### Your own rules

The plugin has its own rules, such as "take a screenshot when in doubt". To change them for your project, write yours in plain words in the comments at the top of `playwitness.config.mjs`:

```js
// House rules:
// - Always record a video for menus and dialogs, also when a screenshot would do.
// - Leave the script out of public issues. The steps are enough.
```

Your rules win, and what you ask for in a request wins over both. Three things stay as they are: it records only a local app with a local backend, it makes no video without a rehearsal, and the agent asks you before a script saves or deletes data. The first two are enforced by the code, the third is an instruction to the agent.

### Captions in another language

Captions can be in any language, also from right to left. The agent uses the language of the issue or PR, or the one you ask for. To set it for the whole project, add a note and the two labels to `playwitness.config.mjs`:

```js
// Language of the captions: Spanish
export const labels = { Before: "Antes", After: "Después" };
```

## How it protects your data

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

## What it can't do

- **Record a site that is not on your computer,** such as production, staging or a preview link. That is on purpose, and no option allows it.
- **Undo what it saves.** The steps click and save in your local app. If they change your local database, you need your own way to reset it.
- **Get through a real SSO login or a one-time code.** It needs a login for development, or a session that you saved.
- **Judge a video.** The agent can't watch it. It looks at pictures from it, so play the video yourself before you share it.
- **Use another browser than Chromium,** or capture mobile apps, desktop apps, and the browser's own dialogs.
- **Upload to GitLab or Bitbucket.** It still makes the files, and you add them by hand.
- **Replace your tests.** It shows a bug or a fix once. It doesn't watch for it later.

### What was tried so far

| | Works | Not tried yet |
|---|---|---|
| Agents | Claude Code, Antigravity | Codex, Cursor, GitHub Copilot, OpenCode |
| Systems | Windows, Linux | macOS |
| Packages | npm, Yarn, pnpm | |
| Apps | a demo app with a simple login, a UI library without a backend ([Tagify](https://github.com/yairEO/tagify)), and a Storybook ([react-css-highlight](https://github.com/yairEO/react-css-highlight)) | an SSO login |
| Uploads | videos in an issue, a comment and a PR | screenshots |

## Work on the plugin

| Folder | What is in it |
|---|---|
| `plugin/` | The plugin: the two skills, and the scripts in `skills/capture/scripts/`. Only this folder is installed. |
| `demo/` | A tiny shop with a login and one bug, and the tests that run the plugin on it |
| `docs/` | The pictures on this page |

```bash
cd demo
npm install
npx playwright install chromium
npm run check
```

On a Mac, first run `sudo ifconfig lo0 alias 127.0.0.2`. The tests use that address as "another computer", and macOS doesn't have it until you add it.

The tests leave their pictures in `demo/.playwitness/test run/`. To try your changes in another project, install the plugin from your folder: `/plugin marketplace add <path to this folder>`.

The plugin has no version number on purpose: each push to `main` is an update.
