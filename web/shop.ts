// The parts of the page that need a script: categories, bag, stock, checkout.
// The HTML in src/page.ts already shows everything else.
import type { Data } from "../src/page";
import type { Item, Variant } from "../src/site";
import { price, strings } from "../src/strings";

type Line = { item: string; variant: string; quantity: number };

const find = <T extends HTMLElement>(selector: string) =>
  document.querySelector<T>(selector);
const data: Data = JSON.parse(find("#data")!.textContent!);
const { items, shipping, lang } = data;
const t = strings[lang];
// Missing, or not working: buyers order by email.
let api = data.api;
const money = (cents: number) => price(cents, lang);

// All languages share one bag. Two shops can share one origin
// (user.github.io/a and /b), so the key has the root of the site.
const key = `ladae:${new URL(data.root, location.href).pathname}`;
let left: Record<string, number> = {};
let chosen = shipping[0];
let bag: Line[] = JSON.parse(localStorage.getItem(key) ?? "[]");

function save() {
  localStorage.setItem(key, JSON.stringify(bag));
  const count = bag.reduce((sum, line) => sum + line.quantity, 0);
  const node = find("#count");
  if (node) node.textContent = `(${count})`;
}

function say(text: string) {
  find("#status")!.textContent = text;
}

function available(item: Item, variant: Variant): number {
  return Math.min(20, left[`${item.id}/${variant.id}`] ?? variant.stock ?? 20);
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

async function loadStock() {
  if (!api) return;
  try {
    const response = await fetch(`${api}/stock`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw Error(`Stock: ${response.status}`);
    left = await response.json();
  } catch (error) {
    console.warn(error);
    api = undefined;
  }
}

function showCategories(group: HTMLElement) {
  const used = data.categories.filter((c) =>
    items.some((i) => i.category === c.id),
  );
  if (used.length < 2) return;
  const all = { id: "", name: t.all };
  const buttons = [all, ...used].map(({ id, name }) => {
    const node = element("button", { type: "button", textContent: name });
    node.ariaPressed = String(!id);
    node.onclick = () => {
      let count = 0;
      for (const li of document.querySelectorAll<HTMLElement>("[data-item]")) {
        const item = items.find((i) => i.id === li.dataset.item);
        li.hidden = !!id && item?.category !== id;
        if (!li.hidden) count++;
      }
      for (const other of buttons) other.ariaPressed = String(other === node);
      say(`${t.pieces}: ${count}`);
    };
    return node;
  });
  group.append(...buttons);
}

/** The grid in shop mode: the server knows the stock. */
function markSoldOut() {
  for (const item of items) {
    const link = find(`[data-item="${item.id}"] a`);
    if (!link || !item.variants.length || link.className) continue;
    if (item.variants.some((v) => available(item, v))) continue;
    link.className = "sold-out";
    link.append(
      element("span", { className: "hidden", textContent: t.soldOut }),
    );
  }
}

function showAdd(form: HTMLFormElement) {
  const item = items.find((i) => i.id === data.item)!;
  const select = find<HTMLSelectElement>("#variant");
  for (const [i, option] of [...(select?.options ?? [])].entries()) {
    const none = !available(item, item.variants[i]!);
    if (none && !option.disabled) option.text += ` (${t.soldOut})`;
    option.disabled = none;
  }
  const free = item.variants.findIndex((v) => available(item, v));
  if (select?.selectedOptions[0]?.disabled) select.selectedIndex = free;
  form.hidden = free < 0;
  find("#sold-out")!.hidden = free >= 0;
  form.onsubmit = (event) => {
    event.preventDefault();
    const variant = item.variants[select?.selectedIndex ?? 0]!;
    const line = bag.find(
      (l) => l.item === item.id && l.variant === variant.id,
    );
    if (!line) bag.push({ item: item.id, variant: variant.id, quantity: 1 });
    else if (line.quantity < available(item, variant)) line.quantity++;
    save();
    showPanel();
  };
}

/** The lines of the bag. The catalogue can change between two visits. */
function readBag() {
  const rows = bag.flatMap((line) => {
    const item = items.find((i) => i.id === line.item);
    const variant = item?.variants.find((v) => v.id === line.variant);
    return item && variant ? [{ line, item, variant }] : [];
  });
  bag = rows.map((r) => r.line);
  save();
  return rows;
}
type Row = ReturnType<typeof readBag>[number];

const name = (r: Row) =>
  [r.item.title, r.variant.name].filter(Boolean).join(", ");

/** The small bag that opens over the page. */
function showPanel() {
  const rows = readBag();
  find("#panel-lines")!.replaceChildren(
    ...rows.map((r) => {
      const remove = element("button", {
        type: "button",
        textContent: t.remove,
        ariaLabel: `${t.remove}: ${name(r)}`,
      });
      remove.onclick = () => {
        bag = bag.filter((line) => line !== r.line);
        showPanel();
      };
      return element(
        "li",
        {},
        `${r.line.quantity} × ${name(r)}`,
        element("br"),
        `${money(r.variant.cents * r.line.quantity)} `,
        remove,
      );
    }),
    ...(rows.length ? [] : [element("li", {}, t.empty)]),
  );
  find("#panel .action")!.hidden = !rows.length;
  const panel = find("#panel")!;
  if (!panel.matches(":popover-open")) panel.showPopover();
  find("#panel-title")!.focus();
}

const shippingText = ({ name, cents }: (typeof shipping)[number]) =>
  cents ? `${name}, ${money(cents)}` : name;

function showBag(message = "") {
  const rows = readBag();
  const lines = find("#lines")!;
  const order = find("#order")!;
  if (!rows.length) {
    lines.replaceChildren();
    order.replaceChildren(element("p", {}, t.empty));
    return;
  }

  lines.replaceChildren(
    ...rows.map((r) => {
      function change(label: string, sign: string, by: number) {
        const id = `${label}/${r.item.id}/${r.variant.id}`;
        const node = element("button", {
          type: "button",
          textContent: sign,
          ariaLabel: `${label}: ${name(r)}`,
          id,
        });
        node.onclick = () => {
          r.line.quantity = Math.max(0, r.line.quantity + by);
          bag = bag.filter((l) => l.quantity > 0);
          showBag();
          // The list is new: put the focus back, or on the title.
          const same = document.getElementById(id) as HTMLButtonElement | null;
          (same && !same.disabled ? same : find("#title"))!.focus();
          say(
            r.line.quantity
              ? `${name(r)}: ${r.line.quantity}. ${find("#total")!.textContent}`
              : `${t.remove}: ${name(r)}`,
          );
        };
        return node;
      }
      const most = available(r.item, r.variant);
      const more = change(t.more, "+", 1);
      more.disabled = r.line.quantity >= most;
      const cost = element(
        "span",
        {},
        money(r.variant.cents * r.line.quantity),
      );
      const number = element("input", {
        type: "number",
        min: "1",
        max: String(most),
        value: String(r.line.quantity),
        ariaLabel: `${t.quantity}: ${name(r)}`,
      });
      // Change the page in place: a new list would lose the focus while typing.
      number.oninput = () => {
        const wanted = Math.floor(number.valueAsNumber);
        if (!(wanted >= 1)) return;
        r.line.quantity = Math.min(wanted, Math.max(1, most));
        more.disabled = r.line.quantity >= most;
        cost.textContent = money(r.variant.cents * r.line.quantity);
        save();
        update();
      };
      number.onchange = () => {
        number.value = String(r.line.quantity);
        say(`${name(r)}: ${r.line.quantity}. ${totals.textContent}`);
      };
      return element(
        "li",
        { className: "line" },
        element("img", {
          src: `${data.root}items/${r.item.id}/small/${r.item.images[0]!.file}`,
          alt: "",
        }),
        element("a", { href: `../items/${r.item.id}/` }, name(r)),
        element(
          "span",
          { className: "quantity" },
          change(t.less, "−", -1),
          number,
          more,
        ),
        cost,
        change(t.remove, "×", -Infinity),
      );
    }),
  );

  const choices = shipping.map((s) => {
    const input = element("input", {
      type: "radio",
      name: "shipping",
      checked: s === chosen,
    });
    input.onchange = () => {
      chosen = s;
      update();
      say(totals.textContent!);
    };
    return element("label", {}, input, shippingText(s));
  });
  const totals = element("p", { id: "total" });
  const action = element("div");

  function update() {
    const sum = rows.reduce((n, r) => n + r.variant.cents * r.line.quantity, 0);
    totals.textContent = `${chosen ? t.total : t.subtotal}: ${money(sum + (chosen?.cents ?? 0))}`;
    if (api) return;
    const text = [
      ...rows.map(
        (r) =>
          `${r.line.quantity} × ${name(r)}: ${money(r.variant.cents * r.line.quantity)}`,
      ),
      ...(chosen ? [`${t.shipping}: ${shippingText(chosen)}`] : []),
      totals.textContent,
    ].join("\n");
    action.replaceChildren(
      element(
        "a",
        {
          className: "action",
          href: `mailto:${data.email}?subject=${encodeURIComponent(t.order)}&body=${encodeURIComponent(text)}`,
        },
        t.emailOrder,
      ),
    );
  }
  update();
  if (api) {
    const pay = element("button", {
      type: "button",
      className: "action",
      textContent: t.pay,
    });
    pay.onclick = () => {
      pay.disabled = true;
      void checkout(chosen!.id);
    };
    action.append(pay, element("p", {}, t.payHint));
  }
  order.replaceChildren(
    ...(shipping.length
      ? [
          element(
            "fieldset",
            { id: "shipping" },
            element("legend", {}, t.shipping),
            ...choices,
          ),
        ]
      : []),
    totals,
    ...(message ? [element("p", { role: "alert" }, message)] : []),
    action,
  );
}

async function checkout(method: string) {
  try {
    // The buyer used "back": free the pieces of the earlier attempt first.
    const earlier = localStorage.getItem(`${key}:order`);
    if (earlier) await cancel(earlier);
    const response = await fetch(`${api}/checkout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lines: bag,
        shipping: method,
        lang,
        version: data.version,
      }),
    });
    const result = await response.json();
    if (response.ok) {
      localStorage.setItem(`${key}:order`, result.id);
      location.href = result.url;
      return;
    }
    await loadStock();
    showBag(
      result.soldOut
        ? `${t.unavailable} ${result.soldOut.join("; ")}`
        : result.changed
          ? t.changed
          : t.failed,
    );
  } catch {
    api = undefined;
    showBag(t.failed);
  }
}

async function cancel(id: string) {
  await fetch(`${data.api}/orders/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
  });
  localStorage.removeItem(`${key}:order`);
}

/** The buyer comes back from the payment page. */
async function returned() {
  const query = new URLSearchParams(location.search);
  const order = query.get("order");
  const cancelled = query.get("cancelled");
  if (!order && !cancelled) return;
  history.replaceState(null, "", location.pathname);
  if (!data.api) return;
  if (cancelled) return cancel(cancelled);
  bag = [];
  localStorage.removeItem(`${key}:order`);
  showBag();
  // Without an answer, the text "we are waiting" is still right.
  const answer = await fetch(
    `${data.api}/orders/${encodeURIComponent(order!)}`,
  ).catch(() => null);
  const { number, status = "open" } = answer?.ok ? await answer.json() : {};
  const title = find("#title")!;
  title.textContent = t.thanks;
  document.title = t.thanks;
  find("#order")!.replaceChildren(
    ...(number ? [element("p", {}, `${t.order} ${number}`)] : []),
    element("p", {}, status === "open" ? t.pending : t.paid),
  );
  title.focus();
}

save();
const bagLink = find<HTMLAnchorElement>("#bag");
if (bagLink && !find("#lines")) {
  bagLink.setAttribute("aria-haspopup", "dialog");
  bagLink.onclick = (event) => {
    // Without pieces, or in a new tab, it is a normal link.
    if (!bag.length || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    showPanel();
  };
}
const categories = find("#categories");
const add = find<HTMLFormElement>("#add");
if (categories) showCategories(categories);
if (add) showAdd(add);
if (find("#lines")) {
  showBag();
  await returned().catch(console.error);
}
if (api && (categories || add || find("#lines"))) {
  await loadStock();
  markSoldOut();
  if (add) showAdd(add);
  // The bag shows how to order without the backend.
  if (!api && bag.length && find("#lines")) showBag();
}
