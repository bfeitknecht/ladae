import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { basename, relative, resolve } from "node:path";
import { $ } from "bun";
import Stripe from "stripe";
import { build } from "./build";
import { inbox } from "./inbox";
import { mailSent, printMail, smtp } from "./mail";
import { stripePayments, testPayments } from "./payments";
import { publish } from "./publish";
import { createApp } from "./server";
import { loadConfig, loadSite, slug } from "./site";
import { Store, total } from "./store";
import { price } from "./strings";

const root = resolve(import.meta.dir, "..");
const usage = `chauf <command> <site>

  new <site> [name]            make a site from the template
  inbox <site>                 list new photos, turn sorted folders into items
  dev <site>                   preview with drafts and test payments
  build <site>                 write the static site to <site>/public
  publish <site>               build and push to the pages branch (orders = "email")
  serve <site>                 run the shop with real payments (orders = "shop")
  orders <site>                list the orders
  orders <site> sent <number>  mark an order as sent and tell the buyer
  orders <site> cancel <number>  put a refunded order back in stock

<site> is a name in sites/, "template", or a path with a slash.`;

function locate(site: string | undefined): string {
  if (!site) throw Error(usage);
  if (site.includes("/") || site === ".") return resolve(site);
  return resolve(root, site === "template" ? site : `sites/${site}`);
}

function need(name: string): string {
  const value = process.env[name];
  if (!value) throw Error(`Set ${name}. See docs/manual.md.`);
  return value;
}

async function create(dir: string, name: string) {
  slug(basename(dir));
  if (existsSync(dir)) throw Error(`${dir} exists`);
  const skip = ["items", "inbox", "public", ".cache", "data"].map((d) =>
    resolve(root, "template", d),
  );
  cpSync(`${root}/template`, dir, {
    recursive: true,
    filter: (path) => !skip.includes(resolve(path)),
  });
  const config = `${dir}/site.toml`;
  writeFileSync(
    config,
    readFileSync(config, "utf8").replace(
      /^name = .*$/m,
      () => `name = ${JSON.stringify(name)}`,
    ),
  );
  for (const folder of ["items", "inbox"]) mkdirSync(`${dir}/${folder}`);
  await $`git init -q -b main ${dir}`;
  console.log(`Made ${dir}\nEdit site.toml and pages/. Put photos in inbox/.`);
}

function listen(app: ReturnType<typeof createApp>) {
  const server = Bun.serve({
    fetch: app.fetch,
    hostname: process.env.HOST ?? "127.0.0.1",
    port: Number(process.env.PORT ?? 4173),
  });
  console.log(`Open ${server.url}`);
  // In a container this is process 1, which gets no default handler.
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.on(signal, async () => {
      await server.stop();
      process.exit(0);
    });
}

function openStore(dir: string): Store {
  const data = process.env.DATA_DIR ?? `${dir}/data`;
  mkdirSync(data, { recursive: true });
  return new Store(`${data}/orders.sqlite`);
}

async function dev(dir: string) {
  const out = `${dir}/.cache/preview`;
  let site = loadSite(dir, { drafts: true });
  let last = Promise.resolve();
  const app = createApp({
    // The preview uses its own address, not the public one.
    site: () => ({ ...site, config: { ...site.config, url: undefined } }),
    store: new Store(":memory:"),
    payments: testPayments,
    send: printMail,
    root: out,
    refresh() {
      last = last
        .catch(() => {})
        .then(async () => {
          site = loadSite(dir, { drafts: true });
          await build(site, out);
        });
      return last;
    },
  });
  listen(app);
  console.log(
    "Reload the page after a change. Payments are fake. Mails appear here.",
  );
}

async function serve(dir: string) {
  const site = loadSite(dir);
  if (site.config.orders !== "shop")
    throw Error(
      'site.toml has orders = "email". Use publish: this site needs no server.',
    );
  if (!site.config.url)
    throw Error("Set url in site.toml: buyers return there after the payment.");
  const client = new Stripe(need("STRIPE_SECRET_KEY"));
  const secret = need("STRIPE_WEBHOOK_SECRET");
  const send = smtp(need("SMTP_URL"), site.config);
  await build(site, `${dir}/public`);
  const store = openStore(dir);
  store.recover();
  listen(
    createApp({
      site: () => site,
      store,
      payments: stripePayments(client),
      send,
      root: `${dir}/public`,
      stripe: { client, secret },
    }),
  );
}

async function orders(dir: string, action?: string, number?: string) {
  const config = loadConfig(dir);
  const store = openStore(dir);
  if (!action) {
    for (const o of store.list()) {
      console.log(
        `${o.number}  ${o.created}  ${o.status}  ${price(total(o), o.lang)}  ${o.name ?? ""} <${o.email ?? ""}>`,
      );
      for (const l of o.lines) console.log(`    ${l.quantity} × ${l.title}`);
      if (o.address) console.log(o.address.replace(/^/gm, "    "));
    }
    return;
  }
  const order = store.byNumber(Number(number));
  if (!order) throw Error(`No order ${number}`);
  if (action === "sent") {
    if (order.status !== "paid")
      throw Error(`Order ${number} is ${order.status}, not paid`);
    await mailSent(smtp(need("SMTP_URL"), config), config, order);
    store.move(order.id, ["paid"], "sent");
  } else if (action === "cancel") {
    // An open order still has a payment page. Stripe closes that one.
    if (!store.move(order.id, ["paid", "sent"], "cancelled"))
      throw Error(
        `Order ${number} is ${order.status}. Only a paid or sent order can be cancelled.`,
      );
    console.log("The pieces are back in stock. Refund the payment in Stripe.");
  } else throw Error(usage);
}

async function main([command, name, ...rest]: string[]) {
  const dir = locate(name);
  switch (command) {
    case "new":
      return create(dir, rest[0] || basename(dir));
    case "inbox":
      return inbox(dir);
    case "dev":
      return dev(dir);
    case "serve":
      return serve(dir);
    case "orders":
      return orders(dir, ...rest);
    case "build":
    case "publish": {
      const site = loadSite(dir);
      if (command === "publish" && site.config.orders === "shop")
        throw Error(
          'site.toml has orders = "shop". A shop needs a server: see docs/manual.md.',
        );
      const out = `${dir}/public`;
      await build(site, out);
      console.log(
        `Built ${site.views[0]!.items.length} items in ${relative(process.cwd(), out)}`,
      );
      if (command !== "publish") return;
      for (const { lang, pages } of site.views)
        for (const { id, html } of pages)
          if (/\[[^\]]+\]/.test(html))
            console.warn(
              `Warning: pages/${id}.${lang}.md still has [brackets]`,
            );
      return publish(dir, out);
    }
    default:
      throw Error(usage);
  }
}

try {
  await main(Bun.argv.slice(2));
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
