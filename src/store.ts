// Orders in one SQLite file. Stock is not a counter here: the manifest says how
// many pieces exist, and every order that is not cancelled takes from them.
import { Database } from "bun:sqlite";
import type { Item, Shipping, Variant } from "./site";
import type { Lang } from "./strings";

export type Status = "open" | "paid" | "sent" | "cancelled";
export type Buyer = { name: string; email: string; address: string };
export type Line = {
  item: string;
  variant: string;
  title: string;
  cents: number;
  quantity: number;
};
export type Order = {
  number: number;
  id: string;
  created: string;
  status: Status;
  /** The language of the buyer. */
  lang: Lang;
  session: string | null;
  shipping: string;
  shipping_cents: number;
  name: string | null;
  email: string | null;
  address: string | null;
  notified: number;
  lines: Line[];
};
type Product = Pick<Item, "id" | "title" | "variants">;
export type Choice = { item: Product; variant: Variant; quantity: number };

export class SoldOut extends Error {
  constructor(readonly titles: string[]) {
    super("Sold out");
  }
}

const label = (item: Product, variant: Variant) =>
  variant.name ? `${item.title}, ${variant.name}` : item.title;

export const total = (order: Order) =>
  order.lines.reduce((sum, l) => sum + l.cents * l.quantity, 0) +
  order.shipping_cents;

export class Store {
  private db: Database;

  constructor(path: string) {
    this.db = new Database(path, { create: true, strict: true });
    this.db.run("PRAGMA journal_mode = WAL");
    this.db.run("PRAGMA foreign_keys = ON");
    this.db.run("PRAGMA busy_timeout = 5000");
    this.db.run(`CREATE TABLE IF NOT EXISTS orders (
      number INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT NOT NULL UNIQUE,
      created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
      status TEXT NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'paid', 'sent', 'cancelled')),
      lang TEXT NOT NULL,
      session TEXT,
      shipping TEXT NOT NULL,
      shipping_cents INTEGER NOT NULL,
      name TEXT,
      email TEXT,
      address TEXT,
      notified INTEGER NOT NULL DEFAULT 0
    ) STRICT`);
    this.db.run(`CREATE TABLE IF NOT EXISTS lines (
      number INTEGER NOT NULL REFERENCES orders (number),
      item TEXT NOT NULL,
      variant TEXT NOT NULL,
      title TEXT NOT NULL,
      cents INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      PRIMARY KEY (number, item, variant)
    ) STRICT`);
  }

  /** Pieces left, or undefined when the item has no limit. */
  left(item: Product, variant: Variant): number | undefined {
    if (variant.stock === undefined) return undefined;
    const row = this.db
      .query<{ taken: number }, [string, string]>(
        `SELECT coalesce(sum(quantity), 0) AS taken
         FROM lines JOIN orders USING (number)
         WHERE item = ? AND variant = ? AND status != 'cancelled'`,
      )
      .get(item.id, variant.id);
    return variant.stock - row!.taken;
  }

  /** Reserves the pieces, or throws SoldOut and changes nothing. */
  create(picks: Choice[], shipping: Shipping, lang: Lang): Order {
    const id = crypto.randomUUID();
    this.db
      .transaction(() => {
        const { number } = this.db
          .query<{ number: number }, [string, string, string, number]>(
            `INSERT INTO orders (id, lang, shipping, shipping_cents)
             VALUES (?, ?, ?, ?) RETURNING number`,
          )
          .get(id, lang, shipping.name, shipping.cents)!;
        for (const { item, variant, quantity } of picks)
          this.db
            .query(
              `INSERT INTO lines VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT DO UPDATE SET quantity = quantity + excluded.quantity`,
            )
            .run(
              number,
              item.id,
              variant.id,
              label(item, variant),
              variant.cents,
              quantity,
            );
        const over = picks.filter(
          (p) => (this.left(p.item, p.variant) ?? 0) < 0,
        );
        if (over.length)
          throw new SoldOut([
            ...new Set(over.map((p) => label(p.item, p.variant))),
          ]);
      })
      .immediate();
    return this.get(id)!;
  }

  get(id: string): Order | null {
    return this.load("WHERE id = ?", id)[0] ?? null;
  }

  byNumber(number: number): Order | null {
    return this.load("WHERE number = ?", number)[0] ?? null;
  }

  list(): Order[] {
    return this.load("ORDER BY number");
  }

  private load(where: string, ...values: (string | number)[]): Order[] {
    return this.db
      .query<Omit<Order, "lines">, (string | number)[]>(
        `SELECT * FROM orders ${where}`,
      )
      .all(...values)
      .map((order) => ({
        ...order,
        lines: this.db
          .query<Line, [number]>(
            `SELECT item, variant, title, cents, quantity
             FROM lines WHERE number = ? ORDER BY rowid`,
          )
          .all(order.number),
      }));
  }

  setSession(id: string, session: string) {
    this.db
      .query("UPDATE orders SET session = ? WHERE id = ?")
      .run(session, id);
  }

  /** Moves an order on. Returns false when it is not in one of `from`. */
  move(id: string, from: Status[], to: Status): boolean {
    return (
      this.db
        .query(
          `UPDATE orders SET status = ? WHERE id = ?
           AND status IN (SELECT value FROM json_each(?))`,
        )
        .run(to, id, JSON.stringify(from)).changes > 0
    );
  }

  pay(id: string, buyer: Buyer): boolean {
    return (
      this.db
        .query(
          `UPDATE orders SET status = 'paid', name = ?, email = ?, address = ?
           WHERE id = ? AND status = 'open'`,
        )
        .run(buyer.name, buyer.email, buyer.address, id).changes > 0
    );
  }

  setNotified(id: string) {
    this.db.query("UPDATE orders SET notified = 1 WHERE id = ?").run(id);
  }

  /** Frees orders that a crash left without a payment page. */
  recover() {
    this.db.run(
      "UPDATE orders SET status = 'cancelled' WHERE status = 'open' AND session IS NULL",
    );
  }

  close() {
    this.db.close();
  }
}
