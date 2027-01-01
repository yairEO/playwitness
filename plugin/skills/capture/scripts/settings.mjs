// Reads the project's own settings, and loads the project's own Playwright: an installed plugin has neither near it.
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const SETTINGS_FILE = "playwitness.config.mjs";
// The oldest version that the tests run on. Videos can't work before 1.59, which added `page.screencast`.
const MIN_PLAYWRIGHT = "1.63";
const isAtLeast = (version, minimum) => {
  const [[major, minor], [minMajor, minMinor]] = [version, minimum].map((text) => text.split(".").map(Number));
  return major > minMajor || (major === minMajor && minor >= minMinor);
};
export const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

// Several addresses in one text, or a host after the "?" of a database address: `URL` would only see the first host.
const HIDES_A_HOST = /[\s,]|[?&]host(addr)?=/i;
/** Empty when it isn't clear which host `address` names. */
const hostOf = (address) =>
  typeof address === "string" && !HIDES_A_HOST.test(address) && URL.canParse(address) ? new URL(address).hostname : "";
export const isLocal = (address) => LOCAL_HOSTS.has(hostOf(address));

/** Imports a file of the project. Node's own error for a syntax error names neither the file nor the line. */
export const load = (file) =>
  import(pathToFileURL(file).href).catch((error) => {
    if (!(error instanceof SyntaxError)) throw error;
    throw new Error(`${error.message}, in ${file} or a file that it imports. To find the line: node --check "${file}"`);
  });

/** The settings that are closest above the scenario, so that it doesn't matter where the command runs. */
export async function loadSettings(scenario) {
  let folder = dirname(scenario);
  while (!existsSync(join(folder, SETTINGS_FILE))) {
    if (folder === dirname(folder)) {
      throw new Error(`No ${SETTINGS_FILE} in a folder above ${scenario}. The setup skill of playwitness makes one`);
    }
    folder = dirname(folder);
  }
  const file = join(folder, SETTINGS_FILE);
  return { file, settings: await load(file) };
}

/** Throws unless the project's own check says that everything the app at `origin` saves to is on this computer. */
export async function assertLocalBackend({ file, settings }, origin) {
  if (typeof settings.assertLocalBackend !== "function") {
    throw new Error(`${file} must export \`assertLocalBackend\`. Without it, a scenario could change real data`);
  }
  const answer = await settings.assertLocalBackend(origin);
  const addresses = Array.isArray(answer) ? answer : [answer];
  if (!addresses.length || !addresses.every(hostOf)) {
    throw new Error(
      "`assertLocalBackend` must return the full address, such as http://localhost:8080, of everything that the app saves to, or a list of them",
    );
  }
  const remote = addresses.find((address) => !isLocal(address));
  // Only the host: the address of a database can hold a password.
  if (remote) throw new Error(`${origin} saves to "${hostOf(remote)}", which is not on this computer`);
}

export function loadPlaywright(settingsFile) {
  const require = createRequire(settingsFile);
  const needed = `playwitness needs @playwright/test ${MIN_PLAYWRIGHT} or newer`;
  let version;
  try {
    ({ version } = require("@playwright/test/package.json"));
  } catch {
    throw new Error(
      `${needed}, and it is not installed for ${settingsFile}. Keep that file next to the package.json that has it. Yarn without node_modules: run this with "yarn node"`,
    );
  }
  if (!isAtLeast(version, MIN_PLAYWRIGHT)) throw new Error(`${needed}, and this project has ${version}`);
  // 1.64 added `fps` and `style`, and a mouse pointer that stays after a click.
  return { playwright: require("@playwright/test"), hasNewRecorder: isAtLeast(version, "1.64") };
}
