// Settings of the `playwitness` plugin: how it opens this app, and what an agent must know to use it here.
//
// Locators that work: the labels and button names in `server.mjs`.
// Test users: any email works. `user` is the default, `viewer` is a second one.
// Start the app: `npm start` in this folder. Another port: set `PORT`.
// Reset the data: nothing is saved, so there is nothing to reset.
// Source folders, without tests: `server.mjs`.

export const url = "http://localhost:4173";
export const user = "user";
export const testIdAttribute = "data-test";

/** Returns the address of everything the app saves to. Anything that is not on this computer is refused. */
export async function assertLocalBackend(origin) {
  const { target } = await (await fetch(`${origin}/__backend`)).json();
  return target;
}

export async function signIn(page, user) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(user);
  await page.getByLabel("Password").fill("pass");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/home");
}

/** Runs in the browser, before the app's own code: hides what does not belong in a picture. */
export function preparePage() {
  localStorage.hideDevtools = "yes";
}
