// The local preview: the site, and for a shop the whole backend with fake
// payments. It builds the site again on each page load.
import { existsSync } from "node:fs";
import { serveStatic } from "@hono/bun";
import { Hono } from "hono";
import { createAdmin } from "./admin";
import { createApi } from "./api";
import { build } from "./build";
import { catalogue } from "./catalogue";
import { printMail } from "./mail";
import { testPayments } from "./payments";
import { loadSite } from "./site";
import { Store } from "./store";

export function dev(dir: string) {
  const root = `${dir}/.cache/preview`;
  const load = () => {
    const site = loadSite(dir, { drafts: true });
    // The preview has its own backend, not the public one.
    if (site.config.api) site.config.api = "api";
    return site;
  };
  let site = load();
  let last = Promise.resolve();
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
  app.get("*", async (c, next) => {
    // Relative links need the last slash, as on GitHub Pages.
    if (
      /^(\/[a-z0-9-]+)+$/.test(c.req.path) &&
      existsSync(`${root}${c.req.path}/index.html`)
    )
      return c.redirect(`${c.req.path}/`);
    if (c.req.path.endsWith("/"))
      try {
        last = last
          .catch(() => {})
          .then(async () => {
            site = load();
            await build(site, root);
          });
        await last;
      } catch (error) {
        return c.text((error as Error).message, 500);
      }
    await next();
    c.header("Cache-Control", "no-cache");
  });
  app.get("*", serveStatic({ root }));

  const server = Bun.serve({
    fetch: app.fetch,
    hostname: process.env.HOST ?? "127.0.0.1",
    port: Number(process.env.PORT ?? 4173),
  });
  console.log(`Open ${server.url}  Reload the page after a change.`);
  if (site.config.api)
    console.log(
      `Orders: ${server.url}admin  Payments are fake. Mails appear here.`,
    );
}
