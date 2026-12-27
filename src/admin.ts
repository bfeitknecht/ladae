// The orders, for the seller. It has its own port: only the proxy that checks
// the login may reach it. See docs/manual.md.
import { Hono } from "hono";
import { html } from "hono/html";
import { secureHeaders } from "hono/secure-headers";
import type { Catalogue } from "./catalogue";
import { mailSent, type Send } from "./mail";
import { type Order, type Store, total } from "./store";
import { price } from "./strings";

type Options = {
  catalogue: () => Promise<Catalogue>;
  store: Store;
  send: Send;
  /** The login name that the proxy must report. Missing: local preview. */
  user?: string;
};

const style = `
body { margin: 1rem; font: 1.125rem/1.4 Arial, sans-serif; }
h1, h2, h3 { font: inherit; margin: 2rem 0 0; }
h1 { margin: 0; }
button, summary { font: inherit; min-height: 2.75rem; cursor: pointer; }
button { padding: 0 1rem; background: none; border: 1px solid; }
p { margin: 0.5rem 0; white-space: pre-line; }
td, th { padding: 0 1rem 0 0; text-align: left; font-weight: normal; }
`;

const action = (order: Order, name: string, text: string) =>
  html`<form method="post">
    <input type="hidden" name="number" value="${order.number}" />
    <button name="action" value="${name}">${text}</button>
  </form>`;

const show = (order: Order) =>
  html`<article>
    <h3>
      ${order.number}, ${order.status},
      ${order.created.slice(0, 16).replace("T", " ")} UTC
    </h3>
    <p>
      ${order.lines.map((l) => `${l.quantity} × ${l.title}`).join("\n")}
      ${order.shipping}: ${price(total(order), order.lang)}
    </p>
    ${
      order.email
        ? html`<p>${order.address || order.name}</p>
            <p><a href="mailto:${order.email}">${order.email}</a></p>`
        : ""
    }
    ${
      order.status === "paid"
        ? action(order, "sent", `Mark ${order.number} as sent, mail the buyer`)
        : ""
    }
    ${
      order.status === "paid" || order.status === "sent"
        ? html`<details>
            <summary>Cancel ${order.number}</summary>
            <p>
              The pieces go back in stock. Refund the payment in Stripe
              yourself.
            </p>
            ${action(order, "cancel", `Cancel ${order.number}`)}
          </details>`
        : ""
    }
  </article>`;

export function createAdmin({ catalogue, store, send, user }: Options) {
  const app = new Hono();
  app.use(secureHeaders());
  app.use(async (c, next) => {
    if (user && c.req.header("X-authentik-username") !== user)
      return c.text("Forbidden", 403);
    // Another site must not send a form with the login of the seller.
    if (
      c.req.method !== "GET" &&
      c.req.header("Sec-Fetch-Site") !== "same-origin"
    )
      return c.text("Forbidden", 403);
    await next();
    c.header("Cache-Control", "no-store");
  });

  app.get("/", async (c) => {
    const { name, views } = await catalogue();
    const orders = store.list().reverse();
    const todo = orders.filter((o) => o.status === "paid");
    const rest = orders.filter((o) => o.status !== "paid");
    return c.html(
      html`<!doctype html>
        <html lang="en">
          <head>
            <meta charset="utf-8" />
            <meta name="viewport" content="width=device-width" />
            <title>Orders, ${name}</title>
            <style>
              ${style}
            </style>
          </head>
          <body>
            <main>
              <h1>Orders, ${name}</h1>
              <h2>To send: ${todo.length}</h2>
              ${todo.map(show)}
              <h2>Stock left</h2>
              <table>
                <tr>
                  <th scope="col">Piece</th>
                  <th scope="col">Left</th>
                </tr>
                ${views[0]!.items.flatMap((item) =>
                  item.variants
                    .filter((v) => v.stock !== undefined)
                    .map(
                      (v) =>
                        html`<tr>
                          <td>${item.title} ${v.name}</td>
                          <td>${store.left(item, v)}</td>
                        </tr>`,
                    ),
                )}
              </table>
              <h2>Other orders: ${rest.length}</h2>
              ${rest.map(show)}
            </main>
          </body>
        </html>`,
    );
  });

  app.post("/", async (c) => {
    const form = await c.req.parseBody();
    const order = store.byNumber(Number(form.number));
    if (!order) return c.text("No such order", 404);
    if (form.action === "sent" && order.status === "paid") {
      await mailSent(send, await catalogue(), order);
      store.move(order.id, ["paid"], "sent");
    } else if (form.action === "cancel")
      store.move(order.id, ["paid", "sent"], "cancelled");
    // The same address, whatever path the proxy uses.
    return c.redirect("?", 303);
  });
  return app;
}
