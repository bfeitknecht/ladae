// The local preview: the site, and for a shop the whole backend with fake
// payments. It builds the site again on each page load. An open page loads again
// after a change.
import { watch } from "node:fs";
import { resolve } from "node:path";
import { Hono } from "hono";
import { createAdmin } from "./admin";
import { createApi } from "./api";
import { build } from "./build";
import { catalogue } from "./catalogue";
import { createEditor } from "./edit";
import { printMail } from "./mail";
import { createPages } from "./pages";
import { testPayments } from "./payments";
import { loadSite } from "./site";
import { Store } from "./store";

const RELOAD = `<script>(()=>{let v;setInterval(async()=>{try{const n=await(await fetch("/__build")).text();if(v&&n!==v)location.reload();v=n}catch{}},1000)})()</script>`;

export function preview(dir: string, port: number) {
  let version = Date.now();
  for (const folder of [dir, resolve(import.meta.dir, "../web")])
    watch(folder, { recursive: true }, (_, file) => {
      if (!file || !/^(\.cache|\.git|public)(\/|$)/.test(file))
        version = Date.now();
    });
  const root = `${dir}/.cache/preview`;
  const load = () => {
    const site = loadSite(dir, { drafts: true });
    // The preview has its own backend, not the public one.
    if (site.config.api) site.config.api = "api";
    return site;
  };
  let site = load();
  let last = Promise.resolve();
  let built = 0;
  const app = new Hono();
  if (site.config.api) {
    const options = {
      catalogue: async () => catalogue(site),
      store: new Store(":memory:"),
      send: printMail,
    };
    app.route("/api", createApi({ ...options, payments: testPayments() }));
    app.route("/admin", createAdmin(options));
  }
  app.route("/edit", createEditor(dir));
  app.get("/__build", (c) => c.text(String(version)));
  app.get("*", async (c, next) => {
    const page = c.req.path.endsWith("/");
    if (page)
      try {
        last = last
          .catch(() => {})
          .then(async () => {
            if (built === version) return;
            built = version;
            site = load();
            await build(site, root);
          });
        await last;
      } catch (error) {
        built = 0;
        return c.text((error as Error).message, 500);
      }
    await next();
    if (page && c.res.ok) c.res = c.html((await c.res.text()) + RELOAD);
  });
  app.route(
    "/",
    createPages(() => root, "no-cache"),
  );

  const server = Bun.serve({
    fetch: app.fetch,
    hostname: process.env.HOST ?? "127.0.0.1",
    port,
  });
  console.log(`Open ${server.url}  Edit the texts: ${server.url}edit`);
  if (site.config.api)
    console.log(
      `Orders: ${server.url}admin  Payments are fake. Mails appear here.`,
    );
}
