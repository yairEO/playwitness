---
name: setup
description: "Prepares a project for playwitness: studies how its app starts, signs in and reaches its backend, writes `playwitness.config.mjs`, and tests it. Use it when the user wants to set up or repair playwitness in a project, or when the capture skill finds no `playwitness.config.mjs`."
---

# Set up playwitness in this project

The `playwitness:capture` skill takes screenshots and short videos of the project's local app. It is the same in every project. What differs goes in one file, `playwitness.config.mjs`. You write that file, then prove that it works.

In the commands, `${CLAUDE_SKILL_DIR}` is the folder that holds this `SKILL.md`. Claude Code fills it in; if you see the name and not a path, put the path in yourself. Outside Claude Code, the other skill is called `capture`, so write that name there, also in step 6.

## 1. Check that it fits

Stop and tell the user if one of the first three is missing:

| Needed | Why |
|---|---|
| `@playwright/test` 1.63 or newer | The recorder uses the project's own copy. Ask before you install or upgrade it: the project's tests use it too. |
| Node 22.4 or newer, or a Node 20 from 20.17 on | The scripts need it |
| The app runs on this computer, **with a local backend and a local database** | Scenarios click and save. A shared, staging or production environment is never recorded. No backend at all, as in a library, is fine too. |
| The code is on GitHub, `gh` is 2.99 or newer, and the user may write to the repository | `gh` uploads the files. Without one of these, captures still work and the user drags the files in by hand: say so, and go on. |

## 2. Look these up, then ask the rest

Find in the code:

- how the Playwright tests sign in, which test users they use, and `testIdAttribute` in the Playwright config;
- how the frontend reaches the backend: a proxy in the dev server, an address in an env file, or the same server;
- the commands that start the app and reset its database, and how to change the ports.

Ask the user in one go, and only what you couldn't find:

1. Which test user should sign in, and is there one with fewer permissions?
2. Is the local data safe to show to everyone who can read the repository? If it is a copy of real customer data, stop here until there is made-up data.
3. May a scenario save to the local database, and how is it reset?

## 3. Write `playwitness.config.mjs`

Put it **next to the `package.json` that has `@playwright/test`**. That is the root in most projects, and a folder such as `frontend/` in some monorepos. The script finds the file from the scenario's folder upwards, and loads Playwright from there.

```js
// Settings of the `playwitness` plugin: how it opens this app, and what an agent must know to use it here.
//
// Locators that work: <the folder of the Playwright tests or page objects>
// A page with data: <its path, and what to wait for>
// Test users: <each name and role, the default one first>
// Start the app: <the commands for frontend and backend, and how to pick free ports>
// Reset the data: <the command, or "none: a scenario must not save">
// Source folders, without tests: <for `git diff`, such as src ':!*.test.*'>
// House rules: <only what the user wants different from the `capture` skill; none: leave this line out>

export const url = "http://localhost:3000";
export const user = "user";
export const testIdAttribute = "data-testid";

/** Returns the address of everything the app saves to. Anything that is not on this computer is refused. */
export async function assertLocalBackend(origin) {
  const { target } = await (await fetch(`${origin}/__backend`)).json();
  return target;
}

export async function signIn(page, user) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(user);
  await page.getByLabel("Password").fill("<the password in the test setup>");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/home");
}

/** Runs in the browser, before the app's own code: hides what does not belong in a picture. */
export function preparePage() {
  localStorage.setItem("hide-devtools", "true");
}
```

### `assertLocalBackend`: the one that matters most

It protects real data, and the script refuses to run without it. That the page is on `localhost` proves nothing, since a local frontend can use a remote backend. `origin` is the address of the running app. Return one address, or an array of them, and throw when you can't tell. The script compares each with this computer. Find the address in a way that fits the project:

- **The dev server has a proxy:** ask the running server where it sends requests, for every route that it forwards. If it can't tell, add a small development-only endpoint to it that returns the proxy's targets, as in the example.
- **The browser calls the backend by its full address:** read that address from what the running app serves, such as its config endpoint or script. An env file may have changed since the app started.
- **One server serves both:** return `origin`, and the address of every other API that the server itself writes to. Then only the database is left to check.

Then the database: a local backend can use a remote one. If the backend can say which database it uses, return that address too, such as `postgres://localhost:5432`. If it can't, tell the user that this is not covered. A tunnel or a port-forward to a remote database also looks local.

What the browser itself sends to another computer needs no check here: the script blocks that. It can't see what the backend sends.

Always return what you looked up, never a fixed address: a fixed one is still "local" on the day someone points the app at staging.

### A library, without an app or a backend

- **What to open:** its Storybook, or the demo page that its dev server shows, if that uses the source and not an old build. Neither there, for example because the tests serve the files themselves: write a small static server that listens on `localhost`, and keep it with the test helpers, in git. The `setup` of each scenario then opens an empty page and builds the example on it. Write in the notes how.
- **Storybook:** add `--storybook --url http://localhost:<port>` to every command in step 5, and leave out `assertLocalBackend`: that option skips the check. In the notes, write where the stories and their ids are, in place of the test users and the data.
- **Your own server or a demo page:** `assertLocalBackend` returns `origin`, with a comment that says why: there is no backend to look up. Only here may you return it without looking for other addresses.
- Skip the row about `assertLocalBackend` in step 5, and tell the user.
- **Small components** get lost in the default window: add `export const size = "800x500";`.

### `signIn`

Do what the Playwright tests do, and end with a wait for something that only a signed-in user sees.

- Only write down a password that is already in the repository for local tests. Any other comes from an environment variable, such as `process.env.TESTS_PASS`. If the project keeps it in a `.env` file, load that first: `process.loadEnvFile(join(import.meta.dirname, ".env"))`.
- **SSO or a one-time code:** use the way the tests get around it. That can be a login for development, or a session they saved: `await page.context().setStorageState(join(import.meta.dirname, "<file>"))`, then open the app and check that it is signed in. What a session keeps in `localStorage` only works on the port it was saved on. A session file is a secret: keep it out of git.
- No sign-in in this app: leave out `signIn` and `user`.

### `preparePage`

Hide devtools buttons, chat bubbles and product tours, the way the tests do. It runs in the browser, so it can use `localStorage`, but nothing else from this file. Nothing to hide: leave it out.

### Captions

They are centered, at the bottom or the top of the window. Is the app's top bar higher than 56 pixels? Then add `export const captionMargins = { top: <its height plus 8> };`.

Agents write captions in the language of the issue or PR. Only when the user wants another one, add a line `// Language of the captions: <language>` to the notes, and translate the two labels that a video shows: `export const labels = { Before: "<word>", After: "<word>" };`. The `--label` option and the scenarios keep the English words.

### Size and fps

The window is 1440x900, and a video has 15 fps (always 25 with Playwright 1.63). Only for a library of small components (see above), or when the user wants other defaults, add `export const size = "1920x1200";` or `export const fps = 25;`. A larger window makes the text smaller in a PR.

## 4. The rest

1. Add `.playwitness/` to `.gitignore`.
2. Run `npx playwright install chromium` in that folder if the browser is missing. With pnpm: `pnpm exec` in place of `npx`.
3. A Yarn project without `node_modules` needs `yarn` in place of `npx` there, and `yarn node` in place of `node` in every command below. Write that in the notes.

## 5. Test it

Write one scenario for a page with data, in `.playwitness/setup/scenario.mjs` next to the settings file: one click, two captions, one `screenshot()`. The `playwitness:capture` skill says how. Run these in that folder, and look at every picture yourself.

```bash
node "${CLAUDE_SKILL_DIR}/../capture/scripts/playwitness.mjs" .playwitness/setup/scenario.mjs .playwitness/setup/shots
```

| Do | Right when |
|---|---|
| Take screenshots, as above | The PNG shows the page signed in, with data, and nothing that `preparePage` should hide |
| Rehearse a video: `<out>` ends with `.webm`, with `--rehearse` | The stills show the captions, and the pointer from the first click on, and neither covers what matters. With Playwright 1.63 no still shows the pointer: that is right too. |
| The same command without `--rehearse` | There is a `.webm`. Ask the user to play it: you can't watch it. |
| **Make `assertLocalBackend` see a remote backend** | It refuses. Start a second copy of the app on another port, with its backend set to a made-up address such as `https://backend.invalid`, and pass its `--url`. Never use a real environment for this. One server does everything? Use a made-up address for the database or another API that `assertLocalBackend` returns. It returns only `origin`: skip this row, and tell the user that nobody has seen the check refuse. |
| `--user` with the second user, if there is one | The picture shows that user |

The setup is done when every row is right, apart from one that this skill tells you to skip. Stop the copies of the app that you started. Then ask the user for an issue or a PR to try the upload on.

## 6. Make sure it gets used

An agent forgets a skill that nothing points to. Add this to the project's `CLAUDE.md` or `AGENTS.md` (neither there: make the one that your agent reads), and to its own commands for issues and PRs if it has them:

> A UI bug in an issue, or a PR that changes what users see: show it with the `playwitness:capture` skill, which decides between screenshots, a video and nothing. For a bug, capture the Before while the bug is still there.

Finish by telling the user what you wrote in the settings, which tests passed, and what `assertLocalBackend` can't check.
