#!/usr/bin/env node
// Takes screenshots of the local app or Storybook, or records a short, low-fps video with a visible mouse
// pointer and captions, to attach to an issue or a PR. How to choose, write a scenario and attach: ../SKILL.md
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, extname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { guardRemote } from "./remote-guard.mjs";
import { assertRehearsed, forgetRehearsal, hashSteps, markRehearsed } from "./rehearsed.mjs";
import { assertLocalBackend, isLocal, load, loadPlaywright, loadSettings } from "./settings.mjs";

const USAGE = `Usage: node playwitness.mjs <scenario.mjs> <out> [options]
  <out>            a folder for the screenshots, or a .webm file for a video
  --url <origin>   default: "url" in the project's playwitness.config.mjs
  --size <WxH>     default: "size" in playwitness.config.mjs, or 1440x900
  --user <name>    who signs in, default: "user" in playwitness.config.mjs
  --rehearse       video only, and needed before it: plays the steps and saves the stills, without a video
  --no-login       don't sign in: for the signed-out pages
  --storybook      --url is Storybook: no sign-in, and no check of the backend, since it has none
  --label <text>   passed to the scenario, e.g. "Before" or "After". A video shows it before every caption
  --fps <n>        video only, default: "fps" in playwitness.config.mjs, or 15`;

// GitHub's limit for a video is 100 MB on a paid plan; one this long would not be watched anyway.
const LARGE_FILE_MB = 10;
// Up to 25 s is fine, and a recording can take a second longer than its rehearsal.
const MAX_REHEARSED_SECONDS = 24;

// Pixels between a caption and the window's edge. "top" starts below the app's top bar.
const DEFAULT_CAPTION_MARGINS = { top: 64, bottom: 24 };
/** How far from the window's edge a caption with this margin can reach: two lines of text take 62 pixels. */
const findReach = (margin) => Math.max(120, margin + 62);
/** Which of the two caption positions would cover part of `box`. */
const findCoveredPositions = (box, height, margins) => ({
  top: box.y <= findReach(margins.top),
  bottom: box.y + box.height > height - findReach(margins.bottom),
});
// The drawn mouse pointer, right and down from its tip. Over a table it hides little; over one value it hides the point.
const POINTER_SIZE = { width: 16, height: 22 };
const MAX_HIDDEN_SHARE = 0.02;
const CAPTION_STYLE = `position: absolute; left: 50%; transform: translateX(-50%); max-width: 80%;
  display: flex; gap: 12px; align-items: center; padding: 10px 18px; border-radius: 8px;
  background: rgba(17, 24, 39, .92); color: white; font: 600 16px system-ui, sans-serif;`;
const LABEL_STYLE = "padding: 2px 10px; border-radius: 6px; background: #c2410c; white-space: nowrap;";

// One of these says about as much as three Latin letters.
const DENSE_LETTERS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
const findReadingTime = (text) => 1000 + text.replace(DENSE_LETTERS, "...").length * 40;

const escapeHtml = (text) => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

function readArguments() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    allowNegative: true,
    options: {
      label: { type: "string" },
      url: { type: "string" },
      size: { type: "string" },
      fps: { type: "string" },
      login: { type: "boolean", default: true },
      storybook: { type: "boolean", default: false },
      rehearse: { type: "boolean", default: false },
      user: { type: "string" },
    },
  });
  const [scenario, out] = positionals;
  if (positionals.length === 2 && !["", ".webm"].includes(extname(out))) {
    throw new Error(`<out> is a folder without a dot in its name, or a .webm file, not ${basename(out)}`);
  }
  if (positionals.length !== 2) throw new Error(USAGE);
  if (values.rehearse && extname(out) !== ".webm") throw new Error("--rehearse is for a video: end <out> with .webm");
  // Without this, the app itself would be captured at the default address, and its backend not checked.
  if (values.storybook && !values.url) throw new Error("--storybook needs the --url of Storybook");

  return {
    scenario: resolve(scenario),
    out: resolve(out),
    isVideo: extname(out) === ".webm",
    label: values.label,
    url: values.url,
    size: values.size,
    fps: values.fps,
    login: values.login && !values.storybook,
    storybook: values.storybook,
    rehearse: values.rehearse,
    user: values.user,
  };
}

// Node writes a place as a `file:` address, and Playwright, once it is loaded, as a path.
const OWN_FOLDERS = [import.meta.dirname, new URL(".", import.meta.url).href];
const NOT_IN_PROJECT = /node_modules|node:|<anonymous>|https?:/;
/** Also prints the line of the scenario or the settings where it went wrong. This script's own errors have none. */
function reportError(title, error) {
  console.error(`${title}: ${error?.message ?? error}`);
  const places = error?.stack?.split("\n").filter((line) => /^\s+at .+:\d+:\d+\)?$/.test(line)) ?? [];
  const place = places.find((line) => !NOT_IN_PROJECT.test(line) && !OWN_FOLDERS.some((own) => line.includes(own)));
  if (place) console.error(place);
  process.exitCode = 1;
}

/** An option is for one capture, a setting for the whole project. */
function chooseFormat(options, { file, settings }) {
  const size = options.size ?? settings.size ?? "1440x900";
  const fps = options.fps ?? settings.fps ?? 15;
  const [, width, height] = /^([1-9]\d*)x([1-9]\d*)$/.exec(size) ?? [];
  if (!width) throw new Error(`The size must be like "1440x900", not "${size}". See --size, or \`size\` in ${file}`);
  if (!(Number(fps) > 0)) throw new Error(`The fps must be like 15, not "${fps}". See --fps, or \`fps\` in ${file}`);
  return { size: { width: Number(width), height: Number(height) }, fps: Number(fps) };
}

/** What keeps a viewer from seeing `locator`, which a caption is about. `pointer` is where the mouse pointer is drawn. */
async function findHidden(page, locator, pointer, margins) {
  const box = await locator.boundingBox();
  const { width, height } = page.viewportSize();
  if (!box) return "it is hidden or gone";
  if (box.x < 0 || box.y < 0 || box.x + box.width > width || box.y + box.height > height) {
    return "it does not fit in the window: name a smaller element";
  }
  const covered = findCoveredPositions(box, height, margins);
  if (covered.top && covered.bottom) {
    return "it is so tall that the caption covers part of it: name a smaller element";
  }
  if (!pointer) return;
  const overlap = (start, length, from, size) =>
    Math.max(0, Math.min(start + length, from + size) - Math.max(start, from));
  const hidden =
    overlap(box.x, box.width, pointer.x, POINTER_SIZE.width) *
    overlap(box.y, box.height, pointer.y, POINTER_SIZE.height);
  // In a wide and low element, such as an input, the pointer hides what is next to it, however wide the rest is.
  const area = Math.min(box.width, box.height * 4) * box.height;
  if (hidden > area * MAX_HIDDEN_SHARE) {
    return "the mouse pointer covers it: `hover()` something else first, or name the tooltip if that is the point";
  }
}

/** Runs the scenario without a pointer or captions, and saves what it asks for. */
async function takeScreenshots(page, play, folder, { label, expect }) {
  const files = [];
  const screenshot = async (name, locator) => {
    const file = join(folder, `${name}.png`);
    // A click returns before the page has drawn its result. In a video, the captions give it that time.
    await page.waitForTimeout(1000);
    await (locator ?? page).screenshot({ path: file, animations: "disabled" });
    files.push(file);
  };
  await play({ page, screenshot, caption: async () => {}, expect, label });
  if (!files.length) throw new Error("The scenario never called `screenshot(name)`. For a video, end <out> with .webm");
  for (const file of files) console.log(`Screenshot: ${file}`);
}

/**
 * Returns a function that tells where the mouse pointer is drawn. It is drawn from the first step on, not where `setup`
 * left it, and stays there when a page loads.
 */
async function trackPointer(page) {
  let pointer;
  await page.exposeFunction("playwitnessPointer", (x, y) => {
    pointer = { x, y };
  });
  const reportPointer = () => {
    const report = ({ clientX, clientY }) => {
      let [x, y] = [clientX, clientY];
      // Inside a frame, these count from the frame's corner.
      for (let view = window; view !== window.top; view = view.parent) {
        if (!view.frameElement) return; // from another origin
        const { left, top } = view.frameElement.getBoundingClientRect();
        x += left + view.frameElement.clientLeft;
        y += top + view.frameElement.clientTop;
      }
      window.playwitnessPointer(x, y);
    };
    window.addEventListener("mousemove", report, { capture: true, passive: true });
  };
  await page.addInitScript(reportPointer);
  await page.evaluate(reportPointer);
  return () => pointer;
}

/** Plays the scenario with pointer and captions. A rehearsal is the same, at the same speed, but saves no video. */
async function recordVideo(page, play, options) {
  const { out, stillsDir, label, shownLabel, size, fps, rehearse, margins, expect, pointerStays } = options;
  let lastFrame;
  let stillCount = 0;
  const saveStill = async (name) => {
    stillCount += 1;
    const file = join(stillsDir, `${String(stillCount).padStart(2, "0")}-${name}.jpg`);
    // There is no frame until something on the page changes.
    writeFileSync(file, lastFrame ?? (await page.screenshot({ type: "jpeg" })));
  };

  // Vite, and so Storybook, watches the whole project, and on Windows it crashes on a file that is still being written.
  const unfinishedDir = mkdtempSync(join(tmpdir(), "playwitness-"));
  process.on("exit", () => rmSync(unfinishedDir, { recursive: true, force: true }));
  const unfinished = join(unfinishedDir, "video.webm");

  await page.screencast.start({
    path: rehearse ? undefined : unfinished,
    size,
    fps,
    onFrame: ({ data }) => {
      lastFrame = data;
    },
  });
  const startedAt = Date.now();
  await page.screencast.showActions({
    duration: 700,
    // Playwright 1.63 has no `style`, and its titles are large: this leaves a dash in the corner.
    fontSize: 1,
    position: "bottom-right",
    style: {
      point: "width: 28px; height: 28px; border-radius: 50%; background: rgba(255, 60, 60, .55)",
      title: "display: none",
    },
  });
  // Its own `dir` keeps the label out of the choice of direction for the caption: an English label fits a Hebrew text.
  const labelHtml = shownLabel ? `<span dir="auto" style="${LABEL_STYLE}">${escapeHtml(shownLabel)}</span>` : "";
  let shownCaption;
  let hiddenCount = 0;
  const findPointer = pointerStays ? await trackPointer(page) : () => undefined;
  /**
   * Shows `text` until the next caption, and waits long enough for it to be read. `about` is the element it is about:
   * the caption stays clear of it, and it must be visible. Or "top", to only place the caption there.
   */
  const caption = async (text, about = "bottom") => {
    let position = about;
    if (typeof about !== "string") {
      await about.scrollIntoViewIfNeeded();
      const box = await about.boundingBox();
      const covered = box && findCoveredPositions(box, size.height, margins);
      position = covered?.bottom && !covered.top ? "top" : "bottom";
    }
    const margin = margins[position];
    if (margin === undefined) throw new Error(`caption position is "bottom" or "top", not "${position}"`);
    await shownCaption?.dispose();
    shownCaption = await page.screencast.showOverlay(
      `<div dir="auto" style="${CAPTION_STYLE} ${position}: ${margin}px;">${labelHtml}<span>${escapeHtml(text)}</span></div>`,
    );
    await page.waitForTimeout(findReadingTime(text));
    await saveStill("caption");
    const hidden = typeof about !== "string" && (await findHidden(page, about, findPointer(), margins));
    if (!hidden) return;
    // Goes on, so that one rehearsal finds them all.
    hiddenCount += 1;
    console.error(`Caption "${text}": viewers can't see what it is about, ${hidden}`);
  };

  /** Saves a still for the agent, which cannot watch the video. The pause lets the last step show. */
  const screenshot = async (name) => {
    await page.waitForTimeout(300);
    await saveStill(name);
  };

  try {
    await play({ page, caption, screenshot, expect, label });
    await page.waitForTimeout(1500);
    await saveStill("end");
  } finally {
    await page.screencast.stop();
  }

  if (hiddenCount) throw new Error(`${hiddenCount} of the captions are about something that viewers can't see`);

  const seconds = Math.round((Date.now() - startedAt) / 1000);
  if (rehearse) {
    const isLong = seconds > MAX_REHEARSED_SECONDS;
    console.log(`Rehearsed (${seconds} s${isLong ? ", too long: shorten it before you record" : ""})`);
    console.log(`Stills: ${stillsDir}`);
    console.log("Read every still. When all are right, record with the same command without --rehearse.");
    return;
  }
  copyFileSync(unfinished, out);
  const megabytes = statSync(out).size / 1024 / 1024;
  console.log(`Video:  ${out} (${seconds} s, ${megabytes.toFixed(2)} MB)`);
  console.log(`Stills: ${stillsDir}`);
  if (megabytes > LARGE_FILE_MB) console.warn("Over 10 MB: shorten the scenario or lower --size.");
}

async function run(options) {
  const { scenario, out, isVideo, label, login, storybook, rehearse } = options;
  const project = await loadSettings(scenario);
  const { settings } = project;
  const { size, fps } = chooseFormat(options, project);
  const url = options.url ?? settings.url;
  if (!url) throw new Error(`${project.file} has no \`url\`: add it, or pass --url`);
  if (!isLocal(url))
    throw new Error(`Only an app on this computer can be recorded, at localhost or 127.0.0.1, not ${url}`);
  const { origin } = new URL(url);
  if (options.user && !settings.signIn) throw new Error(`--user needs \`signIn\` in ${project.file}`);
  if (isVideo && !rehearse) assertRehearsed(scenario, out);
  if (rehearse) forgetRehearsal(out);
  const steps = hashSteps(scenario);

  const imagesDir = isVideo ? out.replace(/\.webm$/, "-stills") : out;
  const failedImage = join(imagesDir, "failed.png");
  // What an earlier run left must not pass for this one's. The screenshots folder may hold other files.
  rmSync(failedImage, { force: true });
  if (isVideo) {
    rmSync(out, { force: true });
    rmSync(imagesDir, { recursive: true, force: true });
  }
  // A check without `await` can fail at any moment, also after the last step.
  process.on("unhandledRejection", (error) => reportError("A step without `await` failed", error));
  process.on("exit", (code) => {
    if (!code || !isVideo) return;
    // A video of steps that went wrong is of no use, and could be attached by mistake.
    rmSync(out, { force: true });
    if (rehearse) forgetRehearsal(out);
  });

  // "manual": a login page on another site must not be asked for before the check below.
  await fetch(origin, { redirect: "manual" }).catch(({ message, cause }) => {
    if (cause?.code !== "ECONNREFUSED") throw new Error(`Can't reach ${origin}: ${cause?.message ?? message}`);
    throw new Error(`Nothing runs at ${origin}. Start the app from your checkout, or pass its --url`);
  });
  if (!storybook) await assertLocalBackend(project, origin);
  const { playwright, hasNewRecorder } = loadPlaywright(project.file);
  const { chromium, expect, selectors } = playwright;
  if (isVideo && !hasNewRecorder && (options.fps ?? settings.fps)) {
    console.warn("`fps` has no effect: before Playwright 1.64, every video has 25 fps");
  }

  const { default: play, setup } = await load(scenario);
  if (typeof play !== "function") throw new Error(`${scenario} must export a default function`);

  mkdirSync(imagesDir, { recursive: true });

  selectors.setTestIdAttribute(settings.testIdAttribute ?? "data-testid");
  const browser = await chromium.launch({ channel: "chromium" });
  const context = await browser.newContext({ baseURL: origin, viewport: size, colorScheme: "light" });
  if (settings.preparePage) await context.addInitScript(settings.preparePage);
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  let remotePage;
  try {
    const blockRemote = await guardRemote(context, (origin) => {
      remotePage ??= origin;
      page.close().catch(() => {});
    });
    // Off camera, so the video opens on the screen that matters.
    if (login) await settings.signIn?.(page, options.user ?? settings.user);
    blockRemote();
    await setup?.({ page });
    const margins = { ...DEFAULT_CAPTION_MARGINS, ...settings.captionMargins };
    if (isVideo) {
      const pointerStays = hasNewRecorder;
      // Only what the video shows is translated: the scenario compares `label` with "After".
      const shownLabel = settings.labels?.[label] ?? label;
      const look = { shownLabel, size, fps, margins, pointerStays };
      await recordVideo(page, play, { out, stillsDir: imagesDir, label, rehearse, expect, ...look });
    } else await takeScreenshots(page, play, out, { label, expect });
    // The last step can lead to another site too. The message is below.
    if (remotePage) throw new Error();
    if (rehearse) markRehearsed(out, steps);
  } catch (error) {
    await page.screenshot({ path: failedImage }).then(
      () => console.error(`Where it stopped: ${failedImage}`),
      () => {},
    );
    throw remotePage
      ? new Error(`The page tried to go to ${remotePage}. Only an app on this computer can be recorded`)
      : error;
  } finally {
    await browser.close();
  }
}

try {
  await run(readArguments());
} catch (error) {
  reportError(basename(import.meta.filename), error);
}
