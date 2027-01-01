// A tiny shop to try playwitness on. It has one bug on purpose: sorting loads the page again, and a typed comment is lost.
import { createServer } from "node:http";

const port = Number(process.env.PORT ?? 4173);
const PRODUCTS = [
  ["Desk lamp", 39],
  ["Notebook", 12],
  ["Office chair", 180],
  ["Pencil", 2],
];
const PASSWORD = "pass";

const escapeHtml = (text) => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

const layout = (content) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>Demo shop</title><style>
  body { margin: 0; font: 18px system-ui, sans-serif; color: #1f2937; background: #f3f4f6; }
  header { display: flex; justify-content: space-between; padding: 16px 32px; background: #1e3a8a; color: white; }
  main { width: 640px; margin: 48px auto; padding: 32px; border-radius: 12px; background: white; }
  h1 { margin-top: 0; } label { display: block; margin: 16px 0; }
  input, textarea { display: block; box-sizing: border-box; width: 100%; margin-top: 4px; padding: 8px; font: inherit; }
  button { padding: 8px 16px; font: inherit; cursor: pointer; }
  table { width: 100%; margin: 16px 0; border-collapse: collapse; }
  th, td { padding: 10px; text-align: left; border-bottom: 1px solid #e5e7eb; }
  #devtools { position: fixed; right: 24px; bottom: 24px; }
</style>${content}</html>`;

const loginPage = layout(`<main><h1>Sign in</h1><form method="post">
  <label>Email <input name="email"></label>
  <label>Password <input name="password" type="password"></label>
  <button>Sign in</button></form></main>`);

function homePage(user, isSorted) {
  const products = isSorted ? PRODUCTS.toSorted((a, b) => a[1] - b[1]) : PRODUCTS;
  return layout(`<header><b>Demo shop</b><span data-test="user">${escapeHtml(user)}</span></header>
    <main><h1>Products</h1>
    <form><button name="sort" value="price">Sort by price</button></form>
    <table><thead><tr><th>Product</th><th>Price</th></tr></thead>
    <tbody>${products.map(([name, price]) => `<tr><td>${name}</td><td>$${price}</td></tr>`).join("")}</tbody></table>
    <label>Comment <textarea rows="3"></textarea></label></main>
    <button id="devtools">Devtools</button>
    <script>if (localStorage.hideDevtools) document.getElementById("devtools").remove()</script>`);
}

createServer(async (request, response) => {
  const { pathname, searchParams } = new URL(request.url, "http://localhost");
  const send = (status, body, headers = {}) =>
    response.writeHead(status, { "content-type": "text/html", ...headers }).end(body);

  // What a dev server with a proxy would answer. BACKEND can pretend that the backend is somewhere else.
  if (pathname === "/__backend") {
    const target = process.env.BACKEND ?? `http://localhost:${port}`;
    return send(200, JSON.stringify({ target }), { "content-type": "application/json" });
  }
  if (pathname === "/login" && request.method === "POST") {
    let body = "";
    for await (const chunk of request) body += chunk;
    const form = new URLSearchParams(body);
    if (!form.get("email") || form.get("password") !== PASSWORD) return send(401, loginPage);
    return send(303, "", {
      location: "/home",
      "set-cookie": `user=${encodeURIComponent(form.get("email"))}; HttpOnly`,
    });
  }
  if (pathname === "/login") return send(200, loginPage);
  const user = request.headers.cookie?.match(/(?:^|; )user=([^;]+)/)?.[1];
  if (!user) return send(303, "", { location: "/login" });
  return send(200, homePage(decodeURIComponent(user), searchParams.get("sort") === "price"));
}).listen(port, "localhost", () =>
  console.log(`Demo shop: http://localhost:${port} (any email, password "${PASSWORD}")`),
);
