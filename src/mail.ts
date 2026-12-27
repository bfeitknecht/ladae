import { createTransport } from "nodemailer";
import { type Order, total } from "./store";
import { price, strings } from "./strings";

export type Message = {
  /** The name of the sender. */
  name: string;
  to: string;
  replyTo: string;
  subject: string;
  text: string;
};
export type Send = (message: Message) => Promise<void>;

type Seller = { name: string; email: string };

/** `url` is an SMTP address: smtps://user:password@host */
export function smtp(url: string, from: string): Send {
  const transport = createTransport(url);
  return async ({ name, ...rest }) => {
    const message = { from: { name, address: from }, ...rest };
    await transport.sendMail(message);
  };
}

export const printMail: Send = async ({ to, subject, text }) =>
  console.log(`\n--- mail to ${to}: ${subject}\n${text}\n---`);

function summary(order: Order): string {
  const { lang } = order;
  const t = strings[lang];
  return [
    ...order.lines.map(
      (l) => `${l.quantity} × ${l.title}: ${price(l.cents * l.quantity, lang)}`,
    ),
    `${t.shipping} (${order.shipping}): ${price(order.shipping_cents, lang)}`,
    `${t.total}: ${price(total(order), lang)}`,
    ...(order.address ? ["", `${t.address}:`, order.address] : []),
  ].join("\n");
}

const subject = (order: Order, config: Seller) =>
  `${config.name}: ${strings[order.lang].order} ${order.number}`;

/** The confirmation to the buyer and the job for the seller. */
export async function mailPaid(send: Send, config: Seller, order: Order) {
  const text = summary(order);
  await send({
    name: config.name,
    to: config.email,
    replyTo: order.email!,
    subject: subject(order, config),
    text: `${order.name} <${order.email}>\n\n${text}`,
  });
  await send({
    name: config.name,
    to: order.email!,
    replyTo: config.email,
    subject: subject(order, config),
    text: `${strings[order.lang].mailPaid}\n\n${text}\n\n${config.name}\n${config.email}`,
  });
}

export async function mailSent(send: Send, config: Seller, order: Order) {
  const t = strings[order.lang];
  await send({
    name: config.name,
    to: order.email!,
    replyTo: config.email,
    subject: subject(order, config),
    text: `${order.address ? t.mailSent : t.mailPickup}\n\n${summary(order)}\n\n${config.name}\n${config.email}`,
  });
}
