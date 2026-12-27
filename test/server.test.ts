// The shop backend with the real Stripe library and a fake Stripe server.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import Stripe from "stripe";
import type { Message } from "../src/mail";
import { stripePayments } from "../src/payments";
import { createApp } from "../src/server";
import type { Site, View } from "../src/site";
import { Store } from "../src/store";
import type { Lang } from "../src/strings";

const secret = "whsec_test";
const site: Site = {
  // Filled below.
  views: [],
  dir: "",
  config: {
    name: "Test",
    description: "Test",
    email: "studio@example.com",
    langs: ["en", "de"],
    categories: [],
    orders: "shop",
    url: "https://shop.example.com/",
    shipping: [],
  },
};
const base = {
  id: "",
  description: "",
  enquiry: false,
  images: [{ file: "1.webp", alt: "" }],
};
const view = (lang: Lang, cup: string): View => ({
  lang,
  description: "Test",
  categories: [],
  pages: [],
  shipping: [
    { id: "Post", name: "Post", cents: 900, countries: ["CH"] },
    { id: "Pickup", name: "Pickup", cents: 0, countries: [] },
  ],
  items: [
    {
      ...base,
      id: "cup",
      title: cup,
      variants: [{ id: "", name: "", cents: 4000, stock: 1 }],
    },
    {
      ...base,
      id: "print",
      title: "Print",
      variants: [
        { id: "A4", name: "A4", cents: 3000 },
        { id: "A3", name: "A3", cents: 5000, stock: 3 },
      ],
    },
  ],
});
site.views = [view("en", "Cup"), view("de", "Tasse")];

let root: string;
let store: Store;
let app: ReturnType<typeof createApp>;
let api: ReturnType<typeof Bun.serve>;
let mails: Message[];
let requests: { path: string; form: URLSearchParams }[];
let stripeStatus: number;
let mailWorks: boolean;
let client: Stripe;

beforeEach(() => {
  root = mkdtempSync(`${tmpdir()}/chauf-`);
  writeFileSync(`${root}/index.html`, "page");
  mails = [];
  requests = [];
  stripeStatus = 200;
  mailWorks = true;
  api = Bun.serve({
    port: 0,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      requests.push({ path, form: new URLSearchParams(await request.text()) });
      return Response.json(
        stripeStatus === 200
          ? { id: "cs_1", url: "https://pay.example.com" }
          : { error: { message: "No", type: "invalid_request_error" } },
        { status: stripeStatus },
      );
    },
  });
  client = new Stripe("sk_test_1", {
    host: "localhost",
    port: api.port!,
    protocol: "http",
    maxNetworkRetries: 0,
  });
  store = new Store(":memory:");
  app = createApp({
    site: () => site,
    store,
    payments: stripePayments(client),
    async send(message) {
      if (!mailWorks) throw Error("mail server down");
      mails.push(message);
    },
    root,
    stripe: { client, secret },
  });
});

afterEach(() => {
  void api.stop(true);
  store.close();
  rmSync(root, { recursive: true });
});

const post = (path: string, body: unknown) =>
  app.request(path, { method: "POST", body: JSON.stringify(body) });

const buy = (
  item: string,
  variant = "",
  quantity = 1,
  shipping = "Post",
  lang = "en",
) =>
  post("/api/checkout", {
    lines: [{ item, variant, quantity }],
    shipping,
    lang,
  });

async function order(...args: Parameters<typeof buy>): Promise<string> {
  const response = await buy(...args);
  expect(response.status).toBe(200);
  return ((await response.json()) as { id: string }).id;
}

async function event(type: string, id: string, payment_status = "paid") {
  const payload = JSON.stringify({
    id: "evt_1",
    object: "event",
    type,
    data: {
      object: {
        client_reference_id: id,
        payment_status,
        customer_details: { name: "Ada", email: "ada@example.com" },
        collected_information: {
          shipping_details: {
            name: "Ada",
            address: {
              line1: "Weg 1",
              postal_code: "8000",
              city: "Zürich",
              country: "CH",
            },
          },
        },
      },
    },
  });
  return app.request("/api/stripe", {
    method: "POST",
    body: payload,
    headers: {
      "stripe-signature": await client.webhooks.generateTestHeaderStringAsync({
        payload,
        secret,
      }),
    },
  });
}

test("a guest buys the last piece", async () => {
  const id = await order("cup");
  const { form } = requests[0]!;
  expect(form.get("line_items[0][price_data][unit_amount]")).toBe("4000");
  expect(
    form.get("shipping_options[0][shipping_rate_data][fixed_amount][amount]"),
  ).toBe("900");
  expect(form.get("success_url")).toBe(
    `https://shop.example.com/bag/?order=${id}`,
  );

  const second = await buy("cup");
  expect(second.status).toBe(409);
  expect(await second.json()).toEqual({ soldOut: ["Cup"] });

  expect((await event("checkout.session.completed", id)).status).toBe(200);
  expect(store.get(id)).toMatchObject({
    status: "paid",
    email: "ada@example.com",
  });
  expect(mails.map((m) => m.to)).toEqual([
    "studio@example.com",
    "ada@example.com",
  ]);
  expect(mails[1]!.text).toContain("CHF\u00a049.00");
  expect(mails[0]!.text).toContain("Weg 1\n8000 Zürich");

  // Stripe can send an event twice.
  await event("checkout.session.completed", id);
  expect(mails.length).toBe(2);
  expect(await (await app.request("/api/stock")).json()).toEqual({
    "cup/": 0,
    "print/A3": 3,
  });
  // The public status shows no personal data.
  expect(await (await app.request(`/api/orders/${id}`)).json()).toEqual({
    number: 1,
    status: "paid",
  });
});

test("a late payment method keeps the reservation until it is paid", async () => {
  const id = await order("cup");
  await event("checkout.session.completed", id, "unpaid");
  expect(store.get(id)!.status).toBe("open");
  await event("checkout.session.async_payment_succeeded", id);
  expect(store.get(id)!.status).toBe("paid");
});

test("an expired or failed payment frees the piece", async () => {
  await event("checkout.session.expired", await order("cup"));
  await event("checkout.session.async_payment_failed", await order("cup"));
  await order("cup");
});

test("an expiry event does not cancel a paid order", async () => {
  const id = await order("cup");
  await event("checkout.session.completed", id);
  await event("checkout.session.expired", id);
  expect(store.get(id)!.status).toBe("paid");
});

test("the buyer cancels, unless the payment is done", async () => {
  const id = await order("cup");
  stripeStatus = 400;
  await post(`/api/orders/${id}/cancel`, {});
  expect(store.get(id)!.status).toBe("open");
  stripeStatus = 200;
  await post(`/api/orders/${id}/cancel`, {});
  expect(requests.at(-1)!.path).toBe("/v1/checkout/sessions/cs_1/expire");
  await order("cup");
});

test("a Stripe error frees the piece", async () => {
  stripeStatus = 400;
  expect((await buy("cup")).status).toBe(500);
  stripeStatus = 200;
  await order("cup");
});

test("a failed mail makes Stripe send the event again", async () => {
  const id = await order("cup");
  mailWorks = false;
  expect((await event("checkout.session.completed", id)).status).toBe(500);
  expect(store.get(id)!.status).toBe("paid");
  mailWorks = true;
  expect((await event("checkout.session.completed", id)).status).toBe(200);
  expect(mails.length).toBe(2);
});

test("pickup asks for no address", async () => {
  await order("print", "A3", 1, "Pickup");
  expect(
    [...requests[0]!.form.keys()].some((k) => k.startsWith("shipping")),
  ).toBe(false);
});

test("the server decides on prices, stock and items", async () => {
  const line = { item: "print", variant: "A3", quantity: 2 };
  // Two lines for one variant count together.
  expect(
    (
      await post("/api/checkout", {
        lines: [line, line],
        shipping: "Post",
        lang: "en",
      })
    ).status,
  ).toBe(409);
  for (const body of [
    null,
    { lines: [], shipping: "Post", lang: "en" },
    { lines: [line], shipping: "Post", lang: "xx" },
    { lines: [{ ...line, cents: 1 }], shipping: "Post", lang: "en" },
    { lines: [{ ...line, quantity: -1 }], shipping: "Post", lang: "en" },
    { lines: [{ ...line, quantity: 0.5 }], shipping: "Post", lang: "en" },
    { lines: [{ ...line, variant: "A0" }], shipping: "Post", lang: "en" },
    { lines: [line], shipping: "Free", lang: "en" },
  ])
    expect((await post("/api/checkout", body)).status).toBe(400);
  expect(store.list()).toEqual([]);
  expect(requests).toEqual([]);
});

test("rejects a wrong signature and has no test payment", async () => {
  const id = await order("cup");
  const forged = await app.request("/api/stripe", {
    method: "POST",
    body: "{}",
    headers: { "stripe-signature": "t=1,v1=00" },
  });
  expect(forged.status).toBe(400);
  expect((await app.request(`/api/test-pay/${id}`)).status).toBe(404);
  expect(store.get(id)!.status).toBe("open");
});

test("serves the page and nothing outside it", async () => {
  expect(await (await app.request("/")).text()).toBe("page");
  expect((await app.request("/../../etc/passwd")).status).toBe(404);
  expect((await app.request("/%2e%2e/%2e%2e/etc/passwd")).status).toBe(404);
});

test("a buyer gets the shop, the payment and the mail in one language", async () => {
  const id = await order("cup", "", 1, "Post", "de");
  const { form } = requests[0]!;
  expect(form.get("locale")).toBe("de");
  expect(form.get("line_items[0][price_data][product_data][name]")).toBe(
    "Tasse",
  );
  expect(form.get("success_url")).toBe(
    `https://shop.example.com/de/bag/?order=${id}`,
  );
  await event("checkout.session.completed", id);
  expect(mails[1]!.text).toContain("Danke");
  // One stock for all languages.
  expect((await buy("cup")).status).toBe(409);
});

test("adds the last slash, so that relative links work", async () => {
  mkdirSync(`${root}/items/cup`, { recursive: true });
  writeFileSync(`${root}/items/cup/index.html`, "cup");
  const response = await app.request("/items/cup");
  expect(response.status).toBe(302);
  expect(response.headers.get("location")).toBe("/items/cup/");
  expect((await app.request("/items/none")).status).toBe(404);
  expect((await app.request("//evil.example.com")).status).toBe(404);
});
