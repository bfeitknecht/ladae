// The payment page. Stripe hosts it, so no card data touches this server.
import Stripe from "stripe";
import type { Shipping } from "./site";
import type { Buyer, Order } from "./store";

export type Payments = {
  /** Makes a payment page. The buyer comes back to `bag`, the bag page. */
  create(
    order: Order,
    shipping: Shipping,
    bag: string,
  ): Promise<{ session: string; url: string }>;
  /** Closes the page. Throws when the buyer already paid. */
  cancel(session: string): Promise<void>;
};

/** Pays at once, without money. For local work only. */
export const testPayments = (api = "/api"): Payments => ({
  create: async (order, _shipping, bag) => ({
    session: `test-${order.id}`,
    url: new URL(`${api}/test-pay/${order.id}`, bag).href,
  }),
  cancel: async () => {},
});

export function stripePayments(stripe: Stripe): Payments {
  return {
    async create(order, shipping, bag) {
      const session = await stripe.checkout.sessions.create(
        {
          mode: "payment",
          // Stripe has no Swiss German.
          locale: order.lang === "gsw" ? "de" : order.lang,
          client_reference_id: order.id,
          // The page closes after 31 minutes. Stripe's minimum is 30.
          expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
          success_url: `${bag}?order=${order.id}`,
          cancel_url: `${bag}?cancelled=${order.id}`,
          line_items: order.lines.map((line) => ({
            quantity: line.quantity,
            price_data: {
              currency: "chf",
              unit_amount: line.cents,
              product_data: { name: line.title },
            },
          })),
          // No countries means pickup: Stripe then asks for no address.
          ...(shipping.countries.length && {
            shipping_address_collection: {
              allowed_countries:
                shipping.countries as Stripe.Checkout.SessionCreateParams.ShippingAddressCollection.AllowedCountry[],
            },
            shipping_options: [
              {
                shipping_rate_data: {
                  type: "fixed_amount" as const,
                  display_name: shipping.name,
                  fixed_amount: { amount: shipping.cents, currency: "chf" },
                },
              },
            ],
          }),
        },
        { idempotencyKey: order.id },
      );
      return { session: session.id, url: session.url! };
    },
    async cancel(session) {
      await stripe.checkout.sessions.expire(session);
    },
  };
}

export function buyer(session: Stripe.Checkout.Session): Buyer {
  const details = session.customer_details;
  const to = session.collected_information?.shipping_details;
  const a = to?.address;
  return {
    name: to?.name ?? details?.name ?? "",
    email: details?.email ?? "",
    address: a
      ? [
          to.name,
          a.line1,
          a.line2,
          `${a.postal_code ?? ""} ${a.city ?? ""}`.trim(),
          a.state,
          a.country,
        ]
          .filter(Boolean)
          .join("\n")
      : "",
  };
}
