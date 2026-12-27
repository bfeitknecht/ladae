// The backend of one shop. It has no products: they come from SITE_URL.
import { mkdirSync } from "node:fs";
import Stripe from "stripe";
import { createAdmin } from "./admin";
import { createApi } from "./api";
import { Published } from "./catalogue";
import { smtp } from "./mail";
import { stripePayments } from "./payments";
import { Store } from "./store";

function need(name: string): string {
  const value = process.env[name];
  if (value) return value;
  console.error(`Set ${name}. See docs/manual.md.`);
  process.exit(1);
}

const site = need("SITE_URL").replace(/\/+$/, "");
const client = new Stripe(need("STRIPE_SECRET_KEY"));
const secret = need("STRIPE_WEBHOOK_SECRET");
const send = smtp(need("SMTP_URL"), need("MAIL_FROM"));
const user = need("ADMIN_USER");
const data = process.env.DATA_DIR ?? "data";
const hostname = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? 8080);

mkdirSync(data, { recursive: true });
const published = new Published(site, `${data}/catalogue.json`);
const catalogue = (version?: string) => published.get(version);
await catalogue();
const store = new Store(`${data}/orders.sqlite`);
store.recover();

const api = createApi({
  catalogue,
  store,
  send,
  site,
  payments: stripePayments(client),
  stripe: { client, secret },
});
const admin = createAdmin({ catalogue, store, send, user });
const servers = [
  Bun.serve({ hostname, port, fetch: api.fetch }),
  Bun.serve({ hostname, port: port + 1, fetch: admin.fetch }),
];
console.log(`Shop of ${site}: API on ${port}, admin on ${port + 1}`);

// In a container this is process 1, which gets no default handler.
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, async () => {
    await Promise.all(servers.map((server) => server.stop()));
    store.close();
    process.exit(0);
  });
