// Keeps the browser from changing anything on another computer, whatever the app or the scenario does.
import { isLocal } from "./settings.mjs";

const READS = new Set(["GET", "HEAD", "OPTIONS"]);
const isRemote = (url) => /^(https?|wss?):/.test(url.protocol) && !isLocal(url.href);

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
 * Call it before the sign-in, and call what it returns after it: only signing in may use another site. `onRemotePage`
 * runs when a page tries to open one.
 */
export async function guardRemote(context, onRemotePage) {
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

  return async () => {
    await context.route(isRemote, (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (opensPage(request)) onRemotePage(url.origin);
      else if (READS.has(request.method())) return route.fallback();
      else report(request.method(), url);
      return route.abort("blockedbyclient");
    });
    // A route doesn't see where a local address redirects to. By then the page was loaded, but the run still stops.
    const watch = (page) => {
      const check = () => {
        const url = new URL(page.url() || "about:blank");
        if (isRemote(url)) onRemotePage(url.origin);
      };
      page.on("framenavigated", check);
      check();
    };
    context.pages().forEach(watch);
    context.on("page", watch);
  };
}
