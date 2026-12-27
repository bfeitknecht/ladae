// One shop: the pages, the API and the admin page, each on its own port. The
// image has no products. They come from the pages branch of SITE_REPO.
import { mkdirSync } from "node:fs";
import Stripe from "stripe";
import { createAdmin } from "./admin";
import { createApi } from "./api";
import { Checkout } from "./checkout";
import { smtp } from "./mail";
import { createPages } from "./pages";
import { stripePayments } from "./payments";
import { Store } from "./store";

function need(name: string): string {
  const value = process.env[name];
  if (value) return value;
  console.error(`Set ${name}. See docs/manual.md.`);
  process.exit(1);
}

const repo = need("SITE_REPO");
const site = need("SITE_URL").replace(/\/+$/, "");
const client = new Stripe(need("STRIPE_SECRET_KEY"));
const secret = need("STRIPE_WEBHOOK_SECRET");
const send = smtp(need("SMTP_URL"), need("MAIL_FROM"));
const user = need("ADMIN_USER");
const data = process.env.DATA_DIR ?? "data";
const hostname = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? 8080);

mkdirSync(data, { recursive: true });
const checkout = new Checkout(repo, data);
await checkout.start();
setInterval(() => void checkout.update(), 60_000);
const catalogue = (version?: string) => checkout.catalogue(version);
const store = new Store(`${data}/orders.sqlite`);
store.recover();

const pages = createPages(() => checkout.root, "public, max-age=3600");
const api = createApi({
  catalogue,
  store,
  send,
  site,
  payments: stripePayments(client),
  stripe: { client, secret },
});
const admin = createAdmin({ catalogue, store, send, user });
const servers = [pages, api, admin].map(({ fetch }, i) =>
  Bun.serve({ hostname, port: port + i, fetch }),
);
console.log(`${site}: pages ${port}, API ${port + 1}, admin ${port + 2}`);

// In a container this is process 1, which gets no default handler.
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, async () => {
    await Promise.all(servers.map((server) => server.stop()));
    store.close();
    process.exit(0);
  });
