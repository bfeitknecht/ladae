import { createTransport } from "nodemailer";
import type { Config } from "./site";
import { type Order, total } from "./store";
import { price, strings } from "./strings";

export type Message = {
  to: string;
  replyTo: string;
  subject: string;
  text: string;
};
export type Send = (message: Message) => Promise<void>;

/** `url` is an SMTP address: smtps://user:password@host */
export function smtp(url: string, { name, email }: Config): Send {
  const transport = createTransport(url);
  return async (message) => {
    await transport.sendMail({ from: { name, address: email }, ...message });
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

const subject = (order: Order, config: Config) =>
  `${config.name}: ${strings[order.lang].order} ${order.number}`;

/** The confirmation to the buyer and the job for the seller. */
export async function mailPaid(send: Send, config: Config, order: Order) {
  const text = summary(order);
  await send({
    to: config.email,
    replyTo: order.email!,
    subject: subject(order, config),
    text: `${order.name} <${order.email}>\n\n${text}`,
  });
  await send({
    to: order.email!,
    replyTo: config.email,
    subject: subject(order, config),
    text: `${strings[order.lang].mailPaid}\n\n${text}\n\n${config.name}\n${config.email}`,
  });
}

export async function mailSent(send: Send, config: Config, order: Order) {
  const t = strings[order.lang];
  await send({
    to: order.email!,
    replyTo: config.email,
    subject: subject(order, config),
    text: `${order.address ? t.mailSent : t.mailPickup}\n\n${summary(order)}\n\n${config.name}\n${config.email}`,
  });
}
