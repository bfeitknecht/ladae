// Serves the built site, for the container and for the local preview.
import { existsSync } from "node:fs";
import { serveStatic } from "@hono/bun";
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";

export function createPages(root: () => string, assets: string) {
  const app = new Hono();
  // Without includeSubDomains: a shop can sit on the main domain of a client.
  app.use(secureHeaders({ strictTransportSecurity: "max-age=15552000" }));
  app.get("/health", (c) => c.text("ok"));
  app.get("*", async (c, next) => {
    const { path } = c.req;
    // Relative links need the last slash, as on GitHub Pages.
    if (
      /^(\/[a-z0-9-]+)+$/.test(path) &&
      existsSync(`${root()}${path}/index.html`)
    )
      return c.redirect(`${path}/`);
    await next();
    if (c.res.ok)
      c.header("Cache-Control", path.endsWith("/") ? "no-cache" : assets);
  });
  app.get("*", (c, next) => serveStatic({ root: root() })(c, next));
  return app;
}
