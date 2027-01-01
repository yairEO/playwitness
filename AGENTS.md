# Working on playwitness

`plugin/` is what users install. `demo/` is the app and the tests that run the plugin on it. All commands run in `demo/`:

- `node --test test/addresses.test.mjs`: one second. Run it after each change to what counts as local.
- `node --test --test-name-pattern="<part of a test name>"`: one browser test. Use no `|` in the pattern on Windows.
- `npm run check`: formatting and all tests, about half a minute. Run it once before a push.

Review a change with `CODING_STANDARDS.md`.

## Settled: ask the user before you change these

- **Nothing can record an app on another computer**, and no option allows it. Scenarios click and save, so this protects real data.
- **No video without a rehearsal.** Before that rule, agents recorded the same video again and again because of a wrong step. The rehearsal mark covers the scenario file only.
- **1440x900 at 15 fps, about 20 seconds, never sped up.** That stays readable in a PR, and the files are small. These are the defaults: a project can set its own `size` and `fps`.
- **A screenshot when in doubt**, and videos of at most two bugs in one issue or PR. A video costs the reviewer more time.
- **The steps and the whole script go under each capture**, so the next person or agent can play them again.
- **Small on purpose:** no npm package, no dependencies in `plugin/`, no Git hosts other than GitHub, and no `version` in `plugin.json`, so that each push is an update.

## Easy to miss

- The first `js` block in `plugin/skills/capture/SKILL.md` is run by the tests. Change it together with the demo app and its copy in the README.
- Agents other than Claude Code get only the two skill folders. What a skill needs must be inside `capture/` or `setup/`.
- A test can't show that instructions are clear. After a change to a `SKILL.md`, let a fresh agent follow it in a throwaway project with its own Playwright, and ask what was unclear.
