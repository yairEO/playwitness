// Runs the real script on the demo app. Look at the pictures yourself too: they stay in `.playwitness/test run/`.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";

const { version } = createRequire(import.meta.url)("@playwright/test/package.json");
const DEMO = join(import.meta.dirname, "..");
const SCRIPT = join(DEMO, "../plugin/skills/capture/scripts/playwitness.mjs");
// With a space, since many folders have one.
const OUT = join(DEMO, ".playwitness/test run");
const URL_LOCAL = "http://localhost:4273";
const URL_REMOTE_BACKEND = "http://localhost:4274";
// On this computer, but not one of the addresses that count as local. macOS only has it after `ifconfig lo0 alias`.
const REMOTE = "127.0.0.2:4275";
const URL_REDIRECT = "http://localhost:4276";
/** What reached the "other computer". */
const remoteHits = [];
const fakes = [];
const servers = [];
const folders = [];

function startDemo(url, env = {}) {
  const server = spawn(process.execPath, [join(DEMO, "server.mjs")], {
    env: { ...process.env, PORT: new URL(url).port, ...env },
  });
  servers.push(server);
  return new Promise((resolve, reject) => {
    server.stdout.once("data", resolve);
    server.once("exit", () => reject(new Error(`The demo app did not start at ${url}`)));
  });
}

/** Saves `code` as a scenario, runs the script on it, and returns how that ended. */
function capture(name, code, out, ...options) {
  const scenario = join(OUT, `${name}.mjs`);
  writeFileSync(scenario, code);
  return runScript(scenario, join(OUT, out), "--url", URL_LOCAL, ...options);
}

function runScript(...args) {
  return new Promise((resolve) => {
    execFile(process.execPath, [SCRIPT, ...args], { cwd: tmpdir() }, (error, stdout, stderr) => {
      resolve({ status: error ? error.code : 0, output: stdout + stderr });
    });
  });
}

async function assertRefused(run, reason) {
  const { status, output } = await run;
  assert.equal(status, 1, output);
  assert.match(output, reason);
}

/** A project in another folder, so nothing of the demo is found from there. */
function makeProject(files) {
  const folder = mkdtempSync(join(tmpdir(), "playwitness-"));
  folders.push(folder);
  for (const [path, content] of Object.entries({ "scenario.mjs": "export default () => {};", ...files })) {
    mkdirSync(join(folder, path, ".."), { recursive: true });
    writeFileSync(join(folder, path), content);
  }
  return [join(folder, "scenario.mjs"), join(folder, "out"), "--url", URL_LOCAL];
}

const SETUP = `export const setup = ({ page }) => page.goto("/home");\n`;
const SIMPLE = `${SETUP}export default async ({ page, screenshot }) => { await screenshot("home"); };`;
// The example that agents copy must work.
const EXAMPLE = readFileSync(join(DEMO, "../plugin/skills/capture/SKILL.md"), "utf8").match(/```js\r?\n(.*?)```/s)[1];

before(async () => {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const remote = createServer((request, response) => {
    remoteHits.push(`${request.method} ${request.url}`);
    if (request.url === "/bounce") response.writeHead(302, { location: `${URL_LOCAL}/home` });
    // A login for many apps, which sends the user back to the app.
    if (request.url === "/sso" && request.method === "GET") {
      response.setHeader("content-type", "text/html");
      return response.end(`<form method="post"><button>Log in</button></form>`);
    }
    if (request.url === "/sso") response.writeHead(303, { location: `${URL_LOCAL}/login` });
    response.end("remote");
  });
  remote.on("upgrade", (request, socket) => {
    remoteHits.push(`WebSocket ${request.url}`);
    socket.destroy();
  });
  const redirect = createServer((request, response) =>
    response.writeHead(302, { location: `http://${REMOTE}/login` }).end(),
  );
  fakes.push(remote, redirect);
  await new Promise((resolve) => remote.listen(4275, "127.0.0.2", resolve));
  await new Promise((resolve) => redirect.listen(4276, "localhost", resolve));
  await startDemo(URL_LOCAL);
  await startDemo(URL_REMOTE_BACKEND, { BACKEND: "https://backend.invalid" });
});

after(() => {
  for (const server of servers) server.kill();
  for (const fake of fakes) {
    fake.close();
    fake.closeAllConnections();
  }
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
});

// At most one for each processor core: with more, a sign-in can time out.
describe("playwitness", { concurrency: Math.min(5, availableParallelism()) }, () => {
  test("takes screenshots as the default user, with the settings of the project", async () => {
    const { status, output } = await capture(
      "shots",
      `${SETUP}export default async ({ page, screenshot, expect }) => {
      await expect(page.getByTestId("user")).toHaveText("user");
      await expect(page.getByText("Devtools")).toHaveCount(0);
      await screenshot("page");
      await screenshot("table", page.getByRole("table"));
    };`,
      "shots",
    );
    assert.equal(status, 0, output);
    assert.deepEqual(readdirSync(join(OUT, "shots")).sort(), ["page.png", "table.png"]);
  });

  test("signs in as --user, and not at all with --no-login", async () => {
    const second = await capture(
      "second-user",
      `${SETUP}export default async ({ page, screenshot, expect }) => {
      await expect(page.getByTestId("user")).toHaveText("viewer");
      await screenshot("home");
    };`,
      "second-user",
      "--user",
      "viewer",
    );
    assert.equal(second.status, 0, second.output);
    const signedOut = await capture(
      "signed-out",
      `${SETUP}export default async ({ page, screenshot, expect }) => {
      await expect(page.getByRole("heading")).toHaveText("Sign in");
      await screenshot("login");
    };`,
      "signed-out",
      "--no-login",
    );
    assert.equal(signedOut.status, 0, signedOut.output);
  });

  test("the example in the skill passes a rehearsal", async () => {
    const rehearsal = await capture("example", EXAMPLE, "example.webm", "--label", "Before", "--rehearse");
    assert.equal(rehearsal.status, 0, rehearsal.output);
    const stills = ["01-caption.jpg", "02-caption.jpg", "03-caption.jpg", "04-comment-after-sort.jpg", "05-end.jpg"];
    assert.deepEqual(readdirSync(join(OUT, "example-stills")).sort(), stills);
  });

  test("records a video only of steps that passed a rehearsal, and keeps none that failed", async () => {
    const scenario = `import { readdirSync } from "node:fs";
    ${SETUP}export default async ({ page, caption, screenshot, expect, label }) => {
      await screenshot("before-any-caption");
      await caption("Products");
      console.log("while it records:", readdirSync(import.meta.dirname).filter((name) => name === "video.webm"));
      if (label === "After") await expect(page.getByRole("heading")).toHaveText("Other", { timeout: 500 });
    };`;
    const play = (...options) => capture("video", scenario, "video.webm", ...options);
    const [video, failedImage] = [join(OUT, "video.webm"), join(OUT, "video-stills/failed.png")];
    await assertRefused(play(), /have not passed a rehearsal/);

    await assertRefused(play("--label", "After", "--rehearse"), /Where it stopped: .+failed\.png[^]+toHaveText/);
    assert.equal(existsSync(failedImage), true);
    await assertRefused(play("--label", "After"), /have not passed a rehearsal/);

    const rehearsal = await play("--label", "Before", "--rehearse");
    assert.equal(rehearsal.status, 0, rehearsal.output);
    assert.equal(existsSync(video), false);
    assert.equal(existsSync(failedImage), false);
    assert.equal(existsSync(join(OUT, "video-stills/01-before-any-caption.jpg")), true);

    const recording = await play("--label", "Before");
    assert.equal(recording.status, 0, recording.output);
    // On Windows, an unfinished video in the project crashes a Vite that watches it.
    assert.match(recording.output, /while it records: \[\]/);
    // Every WebM file starts with these bytes.
    assert.equal(readFileSync(video).subarray(0, 4).toString("hex"), "1a45dfa3");

    await assertRefused(play("--label", "After"), /toHaveText/);
    assert.equal(existsSync(video), false);
    assert.equal(existsSync(failedImage), true);
    await assertRefused(capture("video", `${scenario}\n`, "video.webm"), /have not passed a rehearsal/);
  });

  test("a translated label leaves the one of the scenario as it is", async () => {
    mkdirSync(join(OUT, "labels"));
    const settings = `export const assertLocalBackend = (origin) => origin; export const labels = { After: "Después" };`;
    writeFileSync(join(OUT, "labels/playwitness.config.mjs"), settings);
    const scenario = `export const setup = ({ page }) => page.goto("/login");
      export default async ({ caption, label }) => { await caption("Listo"); console.log("label is", label); };`;
    const run = await capture("labels/scenario", scenario, "labels/v.webm", "--label", "After", "--rehearse");
    assert.equal(run.status, 0, run.output);
    assert.match(run.output, /label is After/);
  });

  test("a Chinese caption stays as long as an English one that says the same", async () => {
    const scenario = `${SETUP}export default async ({ caption }) => {
      const startedAt = Date.now();
      await caption("排序后评论消失了预期评论应保留在这里不变");
      console.log("took", Date.now() - startedAt);
    };`;
    const { status, output } = await capture("chinese", scenario, "chinese.webm", "--rehearse");
    assert.equal(status, 0, output);
    // 20 letters, each as long as three Latin ones, and a second more.
    assert.ok(Number(output.match(/took (\d+)/)[1]) >= 3400, output);
  });

  test("a check without `await` fails the rehearsal too", async () => {
    const scenario = `${SETUP}export default async ({ page, caption, expect }) => {
      expect(page.getByText("Saved")).toBeVisible();
      await caption("Saved");
    };`;
    await assertRefused(
      capture("no-await", scenario, "no-await.webm", "--rehearse"),
      /A step without `await` failed[^]+no-await\.mjs:3:/,
    );
    await assertRefused(capture("no-await", scenario, "no-await.webm"), /have not passed a rehearsal/);
  });

  test("an early failure leaves nothing of an earlier run", async () => {
    mkdirSync(join(OUT, "stale-stills"));
    writeFileSync(join(OUT, "stale-stills/failed.png"), "old");
    writeFileSync(join(OUT, "stale.webm"), "old");
    const run = capture("stale", "export default 1;", "stale.webm", "--rehearse");
    await assertRefused(run, /must export a default function/);
    assert.deepEqual(
      readdirSync(OUT).filter((name) => name.startsWith("stale")),
      ["stale.mjs"],
    );
  });

  test("a caption about something that viewers can't see fails the rehearsal", async () => {
    const scenario = `${SETUP}export default async ({ page, caption }) => {
      const sort = page.getByRole("button", { name: "Sort by price" });
      await sort.click();
      await caption("The pointer is on this button", sort);
      await page.evaluate(() => {
        document.querySelector("main").innerHTML = '<input aria-label="Wide" style="height: 40px">' +
          '<iframe style="margin: 80px 200px" srcdoc="<button>In a frame</button>"></iframe>' +
          '<div id="tall" style="position: absolute; top: 60px; height: 780px">Tall</div>';
      });
      const wide = page.getByLabel("Wide");
      await wide.click();
      await caption("The pointer is on this input", wide);
      const framed = page.frameLocator("iframe").getByRole("button");
      await framed.click();
      await caption("The pointer is on this button in a frame", framed);
      await caption("No room for a caption", page.locator("#tall"));
    };`;
    const run = await capture("covered", scenario, "covered.webm", "--rehearse");
    // Playwright 1.63 draws the pointer only during a click, so there it covers nothing.
    const coveredCount = version.startsWith("1.63.") ? 0 : 3;
    await assertRefused(run, new RegExp(`${coveredCount + 1} of the captions`));
    assert.equal(run.output.split("the mouse pointer covers it").length - 1, coveredCount, run.output);
    assert.match(run.output, /so tall that the caption covers part of it/);
  });

  test("only records this computer", async () => {
    const [scenario, out] = [join(OUT, "remote.mjs"), join(OUT, "remote")];
    writeFileSync(scenario, SIMPLE);
    await assertRefused(runScript(scenario, out, "--url", "https://example.com"), /Only an app on this computer/);
    await assertRefused(
      runScript(scenario, out, "--url", "http://localhost.example.com"),
      /Only an app on this computer/,
    );

    const leaves = `export default async ({ page, screenshot }) => {
    await page.route("http://shop.invalid/**", (route) => route.fulfill({ body: "remote", contentType: "text/html" }));
    await page.goto("http://shop.invalid/");
    await screenshot("remote");
  };`;
    await assertRefused(capture("leaves", leaves, "leaves"), /The page tried to go to http:\/\/shop\.invalid/);
    assert.deepEqual(readdirSync(join(OUT, "leaves")), []);
  });

  const act = (name, script) => {
    const code = `${SETUP}export default async ({ page, screenshot }) => {
      await page.evaluate(() => { ${script} });
      await screenshot("after");
    };`;
    return capture(name, code, name);
  };
  const assertNeverArrived = (...paths) => {
    const arrived = remoteHits.filter((hit) => paths.some((path) => hit.endsWith(path)));
    assert.deepEqual(arrived, []);
  };

  test("stops before a page on another computer is asked for", async () => {
    const stopped = /The page tried to go to http:\/\/127\.0\.0\.2:4275/;
    await assertRefused(act("opens-page", `location.href = "http://${REMOTE}/link"`), stopped);
    await assertRefused(act("opens-tab", `open("http://${REMOTE}/tab")`), stopped);
    await assertRefused(act("bounces", `location.href = "http://${REMOTE}/bounce"`), stopped);

    // An app that sends everyone to a login elsewhere is not followed there before its backend is checked.
    const settings = `export const assertLocalBackend = () => "https://backend.invalid";`;
    const [scenario, out] = makeProject({ "playwitness.config.mjs": settings });
    await assertRefused(runScript(scenario, out, "--url", URL_REDIRECT), /saves to "backend\.invalid"/);
    assertNeverArrived("/link", "/tab", "/bounce", "/login");
  });

  test("blocks what the app sends to another computer, and lets it read there", async () => {
    const writes = await act(
      "writes",
      `fetch("http://${REMOTE}/write", { method: "POST", mode: "no-cors" }).catch(() => {});
      navigator.sendBeacon("http://${REMOTE}/beacon", "x");
      new WebSocket("ws://${REMOTE}/socket");
      fetch("http://${REMOTE}/read", { mode: "no-cors" });`,
    );
    assert.equal(writes.status, 0, writes.output);
    for (const blocked of [
      "POST http://127.0.0.2:4275/write",
      "POST http://127.0.0.2:4275/beacon",
      "WebSocket ws://127",
    ]) {
      assert.ok(writes.output.includes(`another computer: ${blocked}`), writes.output);
    }
    assertNeverArrived("/write", "/beacon", "/socket");
    assert.ok(remoteHits.includes("GET /read"), remoteHits.join());
  });

  test("a scenario's own route is no way around the block", async () => {
    const route = (name, handler) =>
      capture(
        name,
        `${SETUP}export default async ({ page, screenshot }) => {
          const handler = ${handler};
          await page.route("**/*", handler);
          const send = (path) => page.evaluate((url) => fetch(url, { method: "POST", mode: "no-cors" }).catch(() => {}), path);
          await send("http://${REMOTE}/routed");
          await page.unroute("**/*", handler);
          await page.reload();
          await screenshot("after");
        };`,
        name,
      );
    const continued = await route("route-continue", "(route) => route.continue()");
    assert.equal(continued.status, 0, continued.output);
    assert.match(continued.output, /another computer: POST http:\/\/127\.0\.0\.2:4275\/routed/);
    const fetched = route("route-fetch", "async (route) => route.fulfill({ response: await route.fetch() })");
    await assertRefused(fetched, /`route\.fetch` may not send a POST to http:\/\/127\.0\.0\.2:4275/);
    assertNeverArrived("/routed");
  });

  test("the sign-in may use another site, and send a form there", async () => {
    mkdirSync(join(OUT, "sso"));
    writeFileSync(
      join(OUT, "sso/playwitness.config.mjs"),
      `export const assertLocalBackend = (origin) => origin;
      export async function signIn(page) {
        await page.goto("http://${REMOTE}/sso");
        await page.getByRole("button", { name: "Log in" }).click();
        await page.waitForURL("**/login");
      }`,
    );
    const sso = await capture("sso/scenario", SIMPLE, "sso/shots");
    assert.equal(sso.status, 0, sso.output);
    assert.ok(remoteHits.includes("POST /sso"), remoteHits.join());
  });

  test("a comma or `host=` in a local address doesn't make it remote", async () => {
    const scenario = `export default async ({ page, screenshot }) => {
      await page.goto("/home?tags=a,b&host=web-1");
      await page.evaluate(() => fetch("/login?ids=1,2", { method: "POST" }));
      await screenshot("list");
    };`;
    const { status, output } = await capture("comma", scenario, "comma");
    assert.equal(status, 0, output);
    assert.doesNotMatch(output, /Blocked/);
  });

  test("says where in the scenario a mistake is", async () => {
    await assertRefused(
      capture("typo", `\n\nexport default ({ page }) => page.getByRol("x");`, "typo"),
      /typo\.mjs:3:/,
    );
    // Playwright writes the place of these in another way.
    const check = `${SETUP}export default async ({ page, expect }) => {
      await expect(page.getByRole("heading")).toHaveText("Other", { timeout: 200 });
    };`;
    await assertRefused(capture("check", check, "check"), /check\.mjs:3:/);
    const inPage = `${SETUP}export default async ({ page }) => {
      await page.evaluate(() => missing.value);
    };`;
    await assertRefused(capture("in-page", inPage, "in-page"), /in-page\.mjs:3:/);
    await assertRefused(capture("syntax", "export default (;", "syntax"), /node --check ".*syntax\.mjs"/);
  });

  test("refuses a remote backend, also without a sign-in", async () => {
    const [scenario, out] = [join(OUT, "backend.mjs"), join(OUT, "backend")];
    writeFileSync(scenario, SIMPLE);
    const args = [scenario, out, "--url", URL_REMOTE_BACKEND];
    await assertRefused(runScript(...args), /saves to "backend\.invalid", which is not on this computer/);
    await assertRefused(runScript(...args, "--no-login"), /saves to "backend\.invalid"/);
    assert.equal(existsSync(out), false);
  });

  test("--storybook skips the sign-in and the check of the backend, and needs its own --url", async () => {
    const [scenario, out] = [join(OUT, "story.mjs"), join(OUT, "story")];
    writeFileSync(
      scenario,
      `${SETUP}export default async ({ page, screenshot, expect }) => {
      await expect(page.getByRole("heading")).toHaveText("Sign in");
      await screenshot("story");
    };`,
    );
    const story = await runScript(scenario, out, "--storybook", "--url", URL_REMOTE_BACKEND);
    assert.equal(story.status, 0, story.output);
    await assertRefused(runScript(scenario, out, "--storybook"), /needs the --url of Storybook/);
  });

  test("refuses without settings, or when they can't tell which backend is used", async () => {
    const withSettings = (code) => makeProject({ "playwitness.config.mjs": code });
    await assertRefused(runScript(...makeProject({})), /No playwitness\.config\.mjs/);
    await assertRefused(runScript(...withSettings("")), /must export `assertLocalBackend`/);
    const local = "http://localhost:1/";
    const answers = [
      "undefined",
      "true",
      "[]",
      "[undefined]",
      `"localhost:8080"`,
      `["${local}", ["${local}", "https://backend.invalid"]]`,
      `"${local},https://backend.invalid"`,
      `"postgres://localhost/shop?host=db.invalid"`,
    ];
    for (const answer of answers) {
      const settings = withSettings(`export const assertLocalBackend = () => (${answer});`);
      await assertRefused(runScript(...settings), /must return the full address/);
    }
    const database = `["http://localhost:1", "postgres://me:secret@db.invalid:5432/shop"]`;
    const refusal = await runScript(...withSettings(`export const assertLocalBackend = () => (${database});`));
    await assertRefused(refusal, /saves to "db\.invalid"/);
    assert.doesNotMatch(refusal.output, /secret/);
  });

  test("says what is wrong with the output name or the address", async () => {
    await assertRefused(
      capture("bad-out", SIMPLE, "v1.2"),
      /a folder without a dot in its name, or a \.webm file, not v1\.2/,
    );
    await assertRefused(
      runScript(join(OUT, "bad-out.mjs"), "out", "--url", "http://localhost:4299"),
      /Nothing runs at/,
    );
    await assertRefused(
      runScript(join(OUT, "bad-out.mjs"), "out", "--url", "https://localhost:4273"),
      /Can't reach .+: .+/,
    );
  });

  test("the size comes from the option, then from the settings", async () => {
    mkdirSync(join(OUT, "format"));
    const settings = `export const assertLocalBackend = (origin) => origin; export const size = "1000x700";`;
    writeFileSync(join(OUT, "format/playwitness.config.mjs"), settings);
    const scenario = `export default async ({ page, screenshot }) => { await page.goto("/login"); await screenshot("login"); };`;
    const findSize = async (out, ...options) => {
      const { status, output } = await capture("format/scenario", scenario, out, ...options);
      assert.equal(status, 0, output);
      const png = readFileSync(join(OUT, out, "login.png"));
      return [png.readUInt32BE(16), png.readUInt32BE(20)];
    };
    assert.deepEqual(await findSize("format/project"), [1000, 700]);
    assert.deepEqual(await findSize("format/option", "--size", "800x600"), [800, 600]);
  });

  test("names the setting or option with a wrong size or fps", async () => {
    const project = makeProject({ "playwitness.config.mjs": `export const size = "1920"; export const fps = 0;` });
    await assertRefused(runScript(...project), /like "1440x900", not "1920"\. See --size, or `size` in .+config\.mjs/);
    await assertRefused(runScript(...project, "--size", "800x600"), /like 15, not "0"\. See --fps, or `fps` in/);
    await assertRefused(runScript(...project, "--size", "800x600", "--fps", "fast"), /like 15, not "fast"/);
  });

  test("names the Playwright version it needs", async () => {
    const settings = "export const assertLocalBackend = (origin) => origin;";
    const project = { "playwitness.config.mjs": settings };
    await assertRefused(
      runScript(...makeProject(project)),
      /needs @playwright\/test 1\.63 or newer, and it is not installed/,
    );
    const old = { ...project, "node_modules/@playwright/test/package.json": `{ "version": "1.62.2" }` };
    await assertRefused(runScript(...makeProject(old)), /1\.63 or newer, and this project has 1\.62\.2/);
  });

  test("says that a Playwright without `fps` ignores it", async () => {
    // Only what the script needs to get as far as the message.
    const [scenario, out, ...options] = makeProject({
      "playwitness.config.mjs": "export const assertLocalBackend = (origin) => origin;",
      "node_modules/@playwright/test/package.json": `{ "version": "1.63.0" }`,
      "node_modules/@playwright/test/index.js": "exports.selectors = { setTestIdAttribute() {} };",
    });
    const run = (...more) => runScript(scenario, `${out}.webm`, ...options, "--rehearse", ...more);
    await assertRefused(run("--fps", "10"), /`fps` has no effect/);
    assert.doesNotMatch((await run()).output, /`fps` has no effect/);
  });
});
