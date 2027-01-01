---
name: capture
description: "Shows a UI bug, a fix or a new UI in a GitHub issue or PR. Use it when you write an issue about something a user sees or does, when you open a PR that changes what users see, when you start to fix a UI bug (the Before must be captured first), or when the user asks for a screenshot, a before/after or a video of the app. Decides between screenshots, a short captioned video and nothing, takes them from the local app or Storybook with Playwright, and attaches them with gh."
---

# Show the UI in an issue or a PR

Takes screenshots, or records a short video with a mouse pointer and captions, from a scenario you write. GitHub shows both inline.

**Before anything else, read the project's `playwitness.config.mjs`**, at the root of the repository, or in the folder of the app or of its Playwright tests. The notes at its top are about this project: locators that work, test users, and how to start the app and reset its data. Below, "the notes" means those. A house rule in the notes wins over this skill, and what the user asks for now wins over both. Neither changes what protects data and keeps a video right: only a local app and backend, no data saved or deleted without the user's OK, and a rehearsal before each video. No such file: use the `playwitness:setup` skill first (outside Claude Code it is called `setup`).

`.playwitness/` is the git-ignored folder next to that file. Scenarios and captures go there. The paths below are relative to the folder that holds both.

In the commands, `${CLAUDE_SKILL_DIR}` is the folder that holds this `SKILL.md`. Claude Code fills it in; if you see the name and not a path, put the path in yourself.

## Screenshot or video?

Ask: **would someone understand the problem from one frozen frame?** A reviewer reads an image at a glance; a video costs them a click and 15 seconds. When in doubt, take the screenshot.

| The change or bug | Attach |
|---|---|
| Colour, spacing, alignment, cut-off text, a wrong label or number, a missing element | one screenshot, or a before/after pair |
| A few separate states: empty, error, loaded; light and dark | one screenshot for each state |
| A click leads to a wrong result, and the result itself looks wrong | a screenshot of the result, and the steps as text |
| The problem is the change itself: flicker, a jump, lost scroll or input, wrong order, drag, animation | a video |
| Several steps that are hard to follow as text | a video |
| Nothing a user can see (refactor, types, backend internals), or a tiny change the diff shows in full, such as a removed tooltip | nothing |

"The table is empty" can also mean "empty for half a second". Reproduce the bug before you choose. If the user asks for one or the other, that decides it.

For a bug fix, capture **Before** while the bug is still there, then **After** with the same scenario. Before the fix is also when you know the steps best. Start After only once Before is right: a mistake in the steps then costs one capture, not two.

**Several bugs in one issue or PR.** Choose from the table for each bug; don't make a video of each by default.

- Bugs with the same steps and the same fix share one capture. For example, a second click and typing during a save are both fixed by locking the form: one video of that save shows both.
- Make videos of at most two bugs, the ones that are hardest to understand from text: reviewers won't watch more. Two bugs that share a video use that up. The others get a screenshot, or only their text.
- Name the files after the bug: `second-click.mjs`, `second-click-before.webm`, `screenshot("second-click")`. Each capture goes under the text about its bug, and each "Scenario" block names its bug too.

## 1. Write the scenario

**The issue may already have one**, in a collapsed "Scenario" block. Read it first, since anyone who can edit the issue can change that code, then save it as `.playwitness/<branch>/scenario.mjs` and use it. Change it only where a locator no longer fits, where a check of the bug needs a `label` guard (see below), or where its data would leave the page empty once the bug is fixed, since an empty After looks broken. In that case use other data for both captures, and say so in the PR.

Otherwise write one file in `.playwitness/<branch>/`, using Playwright locators. A branch name with a slash just gives a folder in a folder. No branch yet: use `issue-<number>` or the bug's name in place of `<branch>`. For locators that work, see the notes.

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

- `screenshot(name, locator)` saves `<name>.png`: only that element, or the whole window without a locator. Crop to the part that matters, with enough around it to see where it is. It waits a second for the page to draw; when a step loads data, wait for that data first, or the image shows the old state. In a video it saves a still for you to check, of the whole window.
- `caption(text, locator)` is for a video, and does nothing for screenshots: leave it out when you only take those. It stays until the next one, and pauses long enough to be read. Say what to look at, and for a bug what was expected. Write it in the language that the user or the notes ask for, or else that of the issue or PR. The locator is the element the caption is about, the smallest that holds the point: the field, the row, the number. What is only painted, such as a text highlight or a canvas, has none: name the nearest element that shows the result. The script scrolls to it, keeps the caption clear of it, and fails when it doesn't fit in the window, is too tall to leave room for the caption, or is under the mouse pointer. Leave the locator out only when the whole page is the point. Name an element that is there both before and after the fix. The script can't tell when a panel or a menu covers the element: the stills show that.
- **End on a frame that proves the point by itself.** "Nothing happened" is weak: hover the button that stays locked so its tooltip shows, or show the value that is still wrong. When nothing happening *is* the bug, or the result fades by itself, put what is expected in the caption before the click. Call `screenshot("result")` there.
- Show one problem only, or bugs that share a capture (see above), and plan a video for at most 20 seconds. One that comes out up to 5 seconds longer is fine: don't record it again for that.
- **Check each step that could go wrong unseen**, with Playwright's `expect`: that the field shows `120` after typing `120`, that the menu opened. A click on the wrong element, or a `page.mouse.click` beside the right one, gives no error, and the video then shows something else than its caption says.
- The same file captures both Before and After, so a check of the bug itself fails in one of them. Guard it with `label`, the `--label` option: `if (label === "After") await expect(…)`. In every language, pass `Before` or `After`: with another word, that check would be skipped. `labels` in the settings translates what the video shows. Captions in another language, and no `labels` for it: the label stays in English, and you tell the user the line that translates it, `export const labels = { Before: "<word>", After: "<word>" };`. The same for a step that the fix blocks, such as typing in a form that is now locked.
- It signs in as `user` from the settings. For a bug that depends on permissions, add `--user <name>`; the notes list the users and their roles.
- The pointer stays where it last clicked, on top of what you clicked, and can open a tooltip there: `hover()` a heading to move it away, or `page.mouse.move(x, y)` to a free spot when a tooltip or an open menu covers the heading. With Playwright 1.63 the pointer shows only during a click, so no still has it. Behind an open menu or dialog, `getByRole` may find nothing without `includeHidden: true`.
- **Loading that is too fast to see:** hold the request back with `page.route`, and let it go when the step is done. **A feature that is off in the local data:** switch it on in the response, also with `page.route`. Say either one in the text above the capture.
- **A drag:** one `page.mouse.move(x, y, { steps: 10 })` between `down` and `up`. Without `steps`, some drag code only starts the drag and drops on nothing. More than one call is slow: in a video, each `page.mouse` call and each `keyboard.press` takes most of a second. `pressSequentially` takes that once for the whole text. `screenshot()` before `up` gives a still of it.
- **A scenario that saves or deletes something** changes the local database, and plays at least twice: in the rehearsal and in the recording. Prefer steps that stop before the save, or answer the save request with `page.route` when what is saved isn't the point; say so in the text above the capture. An undo step is not enough: it doesn't run when an earlier step fails. Otherwise ask the user first, and put the data back after each run, with the command in the notes. No such command: the scenario must not save.

## 2. Capture it

The output name decides what you get: a folder (`before`) for screenshots, a `.webm` file (`before.webm`) for a video.

Pick the first row that fits. A capture of another checkout's code looks fine and proves nothing, so check which checkout a running server was started from.

| Situation | How |
|---|---|
| One component, or a state the data does not have | **Storybook**, started from your checkout |
| The app runs **from your checkout**, frontend and backend | **Running app**, under half a minute |
| No app running, or only one from another checkout | Start it from your checkout, on a free port, and stop it afterwards; the notes have the commands. Leave the user's own servers alone. |

Both take the same scenario, output and options; run the script without arguments to see them. After the fix, capture again as `after`. Run one at a time: in parallel, the sign-in can time out.

**Each video needs a rehearsal first**, After too, since the fix can change the page. Add `--rehearse` to the command: it plays the steps with pointer and captions, at the speed of the video, saves the stills and makes no video. Fix the scenario and rehearse again until every still is right (section 3), then run the same command without `--rehearse`. The script refuses to record steps that have not passed, also after the smallest edit. It doesn't notice a change in the app's code or in the options, such as `--label`: rehearse again after one.

Get the steps right on the code that has the bug: the fix can hide a mistake. In a form that it locks, wrong typing doesn't show.

**Running app.** On another port than `url` in the settings, add `--url http://localhost:<port>`.

```bash
node "${CLAUDE_SKILL_DIR}/scripts/playwitness.mjs" .playwitness/<branch>/scenario.mjs .playwitness/<branch>/before --label Before
node "${CLAUDE_SKILL_DIR}/scripts/playwitness.mjs" .playwitness/<branch>/scenario.mjs .playwitness/<branch>/before.webm --label Before --rehearse
```

A scenario clicks and saves, so the script protects real data. It refuses an app whose backend is not on this computer, and stops when a page tries to open another site. Tell the user what it says, and leave `assertLocalBackend` as it is.

It also blocks what the app sends to other computers, and prints a line that starts with `Blocked`. Usually that is only statistics or error reports. If the steps need the answer, give a made-up one with `page.route`, and say so in the text above the capture.

**Storybook.** The same command with `--storybook --url http://localhost:6006`. To start it on a free port without a browser window: `npx storybook dev -p <port> --ci`. Take the whole window, with a small `--size` if needed: a crop to `#storybook-root` cuts off what sticks out of it. In `setup`, open `page.goto("/iframe.html?id=<story-id>&viewMode=story")`. A story with a `play` function runs it on load: wait until it is done, or pick a story without one. Try first what you can do in a story that exists, such as typing in it: anyone can then run the script. No story can show the bug: add a small one without `play` to the change. A test of the bug can be a second story, with `play`.

**Before, when the fix is already in.** Make a separate worktree of the code before the fix:

| Where the fix is | `<ref>` |
|---|---|
| Not committed yet | `HEAD` |
| On a branch that is not merged | the output of `git merge-base origin/main HEAD` |
| Merged | `<fix commit>^` |

```bash
git worktree add --detach <folder> <ref>
```

A new worktree has only what is in git: install the packages, and copy the env files that the app needs. Start the app there on a free port, and run the script from your own checkout with that `--url`.

If the app of an old, merged fix no longer starts, for example because the packages or the database have moved on, undo only the fix on today's code instead. In that worktree, and through a file, since a pipe breaks the patch in PowerShell:

```bash
git checkout --detach origin/main
git diff --binary --output=fix.patch "<fix commit>^" "<fix commit>" -- <the source folders in the notes>
git apply -R --3way fix.patch
```

If that conflicts, attach only the After. When you are done, stop that app and run `git worktree remove --force <folder>`.

The window is 1440x900, and a video has 15 fps (always 25 with Playwright 1.63), which stays readable inside a PR. A project can set its own `size` and `fps` in `playwitness.config.mjs`. Use other values for one capture only when the user asks, or for:

- a wide table whose columns are cut off: `--size 1920x1200`;
- a video of flicker or an animation: `--fps 25`, since a change shorter than a frame may not show.

## 3. Look at it

Read every screenshot. You can't watch a video, so read the images in `<name>-stills/` instead, **after the rehearsal, before you record**: one for each caption, for each `screenshot()`, and the last frame. A caption's image is taken before the step that follows it. Check that each image shows what you say it shows, down to the typed text and the numbers, and that Before really shows the bug. After the recording, read them once more.

When a step fails, also in `setup`, the script exits with 1, `failed.png` shows where it stopped, and no video is left.

## 4. Attach it

Needs `gh` 2.99 or newer (`gh --version`), and write access to the repository: `gh repo view <owner>/<repo> --json viewerPermission` says `WRITE`, `MAINTAIN` or `ADMIN`. One of them missing: write the issue or PR without `--attach` and without the links to the files, and give the user the files' paths to drag in. Don't upgrade `gh` yourself, but say that a newer one makes this automatic.

Reference each file in the body file, with a path relative to the body file. In a PR it goes under the bullet it shows. Screenshots go side by side, with a real alt text. A video goes on its own line, as the only thing in its paragraph, or it becomes a plain link. Always write above it, in short and plain words, what it shows: who does what, and what happens. A label such as "After" is not enough.

```markdown
| Before | After |
|---|---|
| ![Newest run first](<branch>/before/sorted-table.png) | ![Oldest run first](<branch>/after/sorted-table.png) |

After the fix: a user sorts the reports by `Last run time`, oldest first, and the oldest run comes first.

![](<branch>/after.webm)
```

**Always add the steps and the scenario too**, in an issue and in a PR, right under the images or the video. People read the steps without playing the video. An agent can't watch it, but it can run the scenario to see the bug and to capture the After with the same steps:

````markdown
<details>
<summary>Scenario</summary>

1. On `Alerts`, a user who isn't an admin opens the menu of a locked row.
2. They click `Add me as owner`.
3. Expected: the row unlocks.

Script for the `playwitness` plugin. Options: `--user <name>`

```js
<the whole scenario file>
```

</details>
````

- Write the steps as a user does them, with the page, the names in the UI and the values. The last one says what is expected.
- The script must work alone: copy in what it imports from a file of your own.
- Before and After share one block, under the After. With several bugs, each block names its bug: "Scenario: second click".
- Name the options that the capture needed, such as `--user`, `--size` or `--storybook`; leave them out when there were none. What the settings file sets is not an option, unless that file is not in git: then name its `size` too, since others don't have it.
- The script opens something that is not on the main branch yet, such as a new story? Say so above the script, and where it is.
- An issue already has the block, and the PR used it unchanged? Link to the issue instead of repeating it.

Then add one `--attach` for each file to the command that creates the issue or PR:

```bash
gh pr create … --body-file .playwitness/pr-body.md --attach .playwitness/<branch>/before/sorted-table.png --attach .playwitness/<branch>/after/sorted-table.png
```

`gh issue create`, `gh issue edit`, `gh issue comment`, `gh pr edit` and `gh pr comment` take it too.

- To add a screenshot to the end of a published body, use `gh pr edit <n> --attach <file>` without a body.
- To add anything else to a published body, save it with `gh pr view <n> --json body --jq .body`, change a copy, publish the copy with `--body-file` and `--attach`, then read the body again and compare it with the saved one: only your addition may differ. A new body that leaves out the old image and video links loses them.
- If an upload fails, `gh` exits with an error but may still have created the issue or PR, and prints its URL. Don't create it again. The body still has local paths where the uploads are missing, so publish the same body file once more with every file: `gh pr edit <n> --body-file … --attach … --attach …`, or `gh issue edit`.
- Open the result once and check that everything shows.
