// The shop backend: the static page plus a small order API on one origin.
import { existsSync } from "node:fs";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { serveStatic } from "@hono/bun";
import { secureHeaders } from "hono/secure-headers";
import type Stripe from "stripe";
import { z } from "zod";
import { mailPaid, type Send } from "./mail";
import { buyer, type Payments } from "./payments";
import { prefix } from "./page";
import type { Site } from "./site";
import { type Buyer, SoldOut, type Store } from "./store";
import type { Lang } from "./strings";

const Checkout = z.strictObject({
  lines: z
    .array(
      z.strictObject({
        item: z.string(),
        variant: z.string(),
        quantity: z.int().min(1).max(20),
      }),
    )
    .min(1)
    .max(50),
  shipping: z.string(),
  lang: z.string(),
});

type Options = {
  site: () => Site;
  store: Store;
  payments: Payments;
  send: Send;
  /** The folder with the built page. */
  root: string;
  /** Missing: local test mode, where /api/test-pay pays an order. */
  stripe?: { client: Stripe; secret: string };
  /** Runs before each page load (the preview rebuilds here). */
  refresh?: () => Promise<void>;
};

export function createApp(options: Options) {
  const { site, store, payments, send, root, stripe, refresh } = options;
  const app = new Hono();
  // Without includeSubDomains: a shop can sit on the main domain of a client.
  app.use(secureHeaders({ strictTransportSecurity: "max-age=15552000" }));
  app.use("/api/*", bodyLimit({ maxSize: 512 * 1024 }));
  app.onError((error, c) => {
    console.error(error);
    return c.json({ error: "Server error" }, 500);
  });

  /** The address of the bag page in the language of the buyer. */
  const bagUrl = (c: Context, lang: Lang) => {
    const { url, langs } = site().config;
    const base = (url ?? new URL(c.req.url).origin).replace(/\/$/, "");
    return `${base}/${prefix(langs, lang)}bag/`;
  };

  // Stripe repeats an event until it gets a 200. Each step can run again.
  async function paid(id: string, who: Buyer) {
    store.pay(id, who);
    const order = store.get(id);
    if (!order || order.status === "cancelled") {
      console.error(
        `Paid, but not open: order ${order?.number ?? id}. Refund it in Stripe.`,
      );
      return;
    }
    if (order.notified) return;
    await mailPaid(send, site().config, order);
    store.setNotified(id);
  }

  app.get("/health", (c) => c.text("ok"));

  app.get("/api/stock", (c) => {
    const left: Record<string, number> = {};
    for (const item of site().views[0]!.items)
      for (const variant of item.variants) {
        const count = store.left(item, variant);
        if (count !== undefined)
          left[`${item.id}/${variant.id}`] = Math.max(0, count);
      }
    return c.json(left, 200, { "Cache-Control": "no-store" });
  });

  app.post("/api/checkout", async (c) => {
    const body = Checkout.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Invalid order" }, 400);
    const view = site().views.find((v) => v.lang === body.data.lang);
    if (!view) return c.json({ error: "Invalid order" }, 400);
    const { items, lang } = view;
    const shipping = view.shipping.find((s) => s.id === body.data.shipping);
    const picks = body.data.lines.flatMap((line) => {
      const item = items.find((i) => i.id === line.item);
      const variant = item?.variants.find((v) => v.id === line.variant);
      return item && variant
        ? [{ item, variant, quantity: line.quantity }]
        : [];
    });
    if (!shipping || picks.length !== body.data.lines.length)
      return c.json({ error: "Invalid order" }, 400);

    let order;
    try {
      order = store.create(picks, shipping, lang);
    } catch (error) {
      if (error instanceof SoldOut)
        return c.json({ soldOut: error.titles }, 409);
      throw error;
    }
    try {
      const { session, url } = await payments.create(
        order,
        shipping,
        bagUrl(c, lang),
      );
      store.setSession(order.id, session);
      return c.json({ id: order.id, url });
    } catch (error) {
      store.move(order.id, ["open"], "cancelled");
      throw error;
    }
  });

  app.get("/api/orders/:id", (c) => {
    const order = store.get(c.req.param("id"));
    if (!order) return c.json({ error: "Not found" }, 404);
    return c.json({ number: order.number, status: order.status }, 200, {
      "Cache-Control": "no-store",
    });
  });

  // The buyer came back without a payment: free the pieces now, not in 31 minutes.
  app.post("/api/orders/:id/cancel", async (c) => {
    const order = store.get(c.req.param("id"));
    if (order?.status !== "open" || !order.session) return c.body(null, 204);
    try {
      await payments.cancel(order.session);
      store.move(order.id, ["open"], "cancelled");
    } catch (error) {
      // Stripe refuses when the payment is done. The webhook has the last word.
      console.warn(
        `Order ${order.number} stays open: ${(error as Error).message}`,
      );
    }
    return c.body(null, 204);
  });

  if (stripe)
    app.post("/api/stripe", async (c) => {
      let event: Stripe.Event;
      try {
        event = await stripe.client.webhooks.constructEventAsync(
          await c.req.text(),
          c.req.header("stripe-signature") ?? "",
          stripe.secret,
        );
      } catch {
        return c.json({ error: "Invalid signature" }, 400);
      }
      switch (event.type) {
        case "checkout.session.completed":
        case "checkout.session.async_payment_succeeded": {
          const session = event.data.object;
          // Another product on the same Stripe account has no reference.
          if (session.client_reference_id && session.payment_status === "paid")
            await paid(session.client_reference_id, buyer(session));
          break;
        }
        case "checkout.session.async_payment_failed":
        case "checkout.session.expired": {
          const id = event.data.object.client_reference_id;
          if (id) store.move(id, ["open"], "cancelled");
        }
      }
      return c.json({ received: true });
    });
  else
    app.get("/api/test-pay/:id", async (c) => {
      const id = c.req.param("id");
      await paid(id, {
        name: "Test Buyer",
        email: "buyer@example.com",
        address: "Test Buyer\nTestgasse 1\n8000 Zürich\nCH",
      });
      return c.redirect(`${bagUrl(c, store.get(id)!.lang)}?order=${id}`);
    });

  app.get("*", async (c, next) => {
    const page = c.req.path.endsWith("/");
    // Relative links need the last slash, as on GitHub Pages.
    if (
      /^(\/[a-z0-9-]+)+$/.test(c.req.path) &&
      existsSync(`${root}${c.req.path}/index.html`)
    )
      return c.redirect(`${c.req.path}/`);
    if (page)
      try {
        await refresh?.();
      } catch (error) {
        return c.text((error as Error).message, 500);
      }
    await next();
    if (c.res.ok)
      c.header(
        "Cache-Control",
        page || refresh ? "no-cache" : "public, max-age=3600",
      );
  });
  app.get("*", serveStatic({ root }));
  return app;
}
