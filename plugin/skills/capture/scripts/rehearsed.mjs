// Remembers which steps passed a rehearsal, so that no video is made of steps that were never tried.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";

// Each video has its own: the fix can also change the page that the steps run on.
const markFile = (out) => `${out}.rehearsed`;
// shortcut: a file that the scenario imports is not part of the hash; add those if scenarios start to share code.
export const hashSteps = (scenario) => createHash("sha256").update(readFileSync(scenario)).digest("hex");

/** `steps` is the hash from before they were played: the file may have been edited since. */
export const markRehearsed = (out, steps) => writeFileSync(markFile(out), steps);
export const forgetRehearsal = (out) => rmSync(markFile(out), { force: true });

export function assertRehearsed(scenario, out) {
  if (existsSync(markFile(out)) && readFileSync(markFile(out), "utf8") === hashSteps(scenario)) return;
  throw new Error(
    "These steps have not passed a rehearsal. Run the same command with --rehearse, then read the stills.",
  );
}
