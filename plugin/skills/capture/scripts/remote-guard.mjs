// Keeps the browser from changing anything on another computer, whatever the app does, or the routes of a scenario do.
import { LOCAL_HOSTS } from "./settings.mjs";

const READS = new Set(["GET", "HEAD", "OPTIONS"]);
export const isRemote = (url) => /^(https?|wss?):/.test(url.protocol) && !LOCAL_HOSTS.has(url.hostname);

/** A page in a frame, such as an embedded map, may be remote. The page itself may not. */
function opensPage(request) {
  if (!request.isNavigationRequest()) return false;
  try {
    return !request.frame().parentFrame();
  } catch {
    return true; // A new tab has no frame yet while it asks for its first page.
  }
}

/**
 * In the scenario's own routes, `continue` and `fetch` would send a request past the block. This makes `continue` go
 * on to the block, as `fallback` does, and asks `assertMaySend` before a `fetch`.
 */
function guardRoutes(target, assertMaySend) {
  const [route, unroute] = [target.route.bind(target), target.unroute.bind(target)];
  const guarded = new WeakMap();
  const guard = (handler) => async (current, request) => {
    const fetch = current.fetch.bind(current);
    current.continue = current.fallback;
    current.fetch = async (changes) => {
      assertMaySend(changes?.method ?? request.method(), new URL(changes?.url ?? request.url()));
      return fetch(changes);
    };
    try {
      await handler(current, request);
    } catch (error) {
      // Left open, the request would keep the page waiting, and the run with it.
      await current.abort().catch(() => {});
      throw error;
    }
  };
  target.route = (url, handler, options) => {
    if (!guarded.has(handler)) guarded.set(handler, guard(handler));
    return route(url, guarded.get(handler), options);
  };
  target.unroute = (url, handler) => unroute(url, guarded.get(handler) ?? handler);
}

/**
 * Call it before the sign-in, and call what it returns after it: only signing in may use another site. `onRemotePage`
 * runs when a page tries to open one.
 */
export async function guardRemote(context, onRemotePage) {
  let isSignedIn = false;
  const reported = new Set();
  const report = (what, url) => {
    const line = `Blocked, since it goes to another computer: ${what} ${url.origin}${url.pathname}`;
    if (!reported.has(line)) console.warn(line);
    reported.add(line);
  };
  // From the start: one that opens during the sign-in would stay open after it.
  await context.routeWebSocket(isRemote, (socket) => {
    report("WebSocket", new URL(socket.url()));
    return socket.close();
  });
  await context.route(isRemote, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (!isSignedIn) return route.fallback();
    if (opensPage(request)) onRemotePage(url.origin);
    else if (READS.has(request.method())) return route.fallback();
    else report(request.method(), url);
    return route.abort("blockedbyclient");
  });
  const assertMaySend = (method, url) => {
    if (!isSignedIn || READS.has(method) || !isRemote(url)) return;
    throw new Error(`\`route.fetch\` may not send a ${method} to ${url.origin}, which is another computer`);
  };
  guardRoutes(context, assertMaySend);

  // A route doesn't see where a local address redirects to. By then the page was loaded, but the run still stops.
  const check = (page) => {
    const url = new URL(page.url() || "about:blank");
    if (isSignedIn && isRemote(url)) onRemotePage(url.origin);
  };
  const watch = (page) => {
    guardRoutes(page, assertMaySend);
    page.on("framenavigated", () => check(page));
  };
  context.pages().forEach(watch);
  context.on("page", watch);

  return () => {
    isSignedIn = true;
    context.pages().forEach(check);
  };
}
