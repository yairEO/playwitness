// What counts as "this computer", without a browser: `node --test test/addresses.test.mjs` takes a second.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isRemote } from "../../plugin/skills/capture/scripts/remote-guard.mjs";
import { isLocal } from "../../plugin/skills/capture/scripts/settings.mjs";

test("requests: the host alone decides what is remote", () => {
  const local = [
    "http://localhost:3000/",
    "https://localhost/",
    "http://127.0.0.1:8080/api",
    "http://[::1]:5173/",
    "http://LOCALHOST:3000/",
    "ws://localhost:5173/?token=a,b",
    "http://localhost:3000/list?tags=a,b&host=web-1",
    "http://localhost:3000/a%20b?next=https://example.com",
    "blob:http://localhost:3000/1f3a",
    "data:text/html,hi",
    "about:blank",
  ];
  const remote = [
    "https://example.com/",
    "http://localhost.example.com/",
    "http://example.com/?host=localhost",
    "http://localhost@example.com/",
    "http://127.0.0.2/",
    "http://192.168.1.10:3000/",
    "http://0.0.0.0:3000/",
    "wss://example.com/socket",
  ];
  for (const address of local) assert.equal(isRemote(new URL(address)), false, address);
  for (const address of remote) assert.equal(isRemote(new URL(address)), true, address);
});

test("settings: an address that is not clearly local is refused", () => {
  const local = [
    "http://localhost:8080",
    "postgres://me:secret@localhost:5432/shop",
    "redis://127.0.0.1",
    "http://[::1]:1",
  ];
  const refused = [
    "localhost:8080",
    "",
    undefined,
    true,
    "http://localhost:1/,https://example.com",
    "http://localhost:1/ https://example.com",
    "postgres://localhost,db.example.com/shop",
    "postgres://localhost/shop?host=db.example.com",
    "postgres://localhost/shop?sslmode=off&hostaddr=10.0.0.1",
    "postgres://db.example.com/localhost",
    "file:///data/shop.db",
  ];
  for (const address of local) assert.equal(isLocal(address), true, address);
  for (const address of refused) assert.equal(isLocal(address), false, String(address));
});
