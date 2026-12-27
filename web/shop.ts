// The page. The address says what is open: #<item>, #/bag or #/<page>.
import type { Data } from "../src/build";
import type { Item, Variant } from "../src/site";
import { price, strings } from "../src/strings";

type Line = { item: string; variant: string; quantity: number };

const get = <T extends HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const data: Data = JSON.parse(get("#data").textContent!);
const { items, pages, shipping } = data;
const t = strings[data.lang];
const modal = get<HTMLDialogElement>("dialog");
const content = get("section");
const shop = data.orders === "shop";

// Two shops can share one origin (user.github.io/a and /b).
const key = `chauf:${location.pathname}`;
let left: Record<string, number> = {};
let bag: Line[] = JSON.parse(localStorage.getItem(key) ?? "[]");
// The catalogue can change between two visits.
bag = bag.filter((line) => find(line));

function find(line: Line): { item: Item; variant: Variant } | undefined {
  const item = items.find((i) => i.id === line.item);
  const variant = item?.variants.find((v) => v.name === line.variant);
  return item && variant && { item, variant };
}

function available(item: Item, variant: Variant): number {
  return Math.min(
    20,
    left[`${item.id}/${variant.name}`] ?? variant.stock ?? 20,
  );
}

const soldOut = (item: Item) =>
  item.variants.length > 0 && item.variants.every((v) => !available(item, v));

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const button = (text: string, onclick: () => void, label = text) =>
  element("button", { textContent: text, onclick, ariaLabel: label });

const mail = (text: string, subject: string, body = "") =>
  element("a", {
    className: "action",
    textContent: text,
    href: `mailto:${data.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
  });

function show(title: string, ...nodes: (Node | string)[]) {
  content.replaceChildren(
    element("h2", { id: "heading", textContent: title }),
    ...nodes,
  );
  if (!modal.open) modal.showModal();
}

function save() {
  localStorage.setItem(key, JSON.stringify(bag));
  const count = bag.reduce((sum, line) => sum + line.quantity, 0);
  get("#bag").textContent = `${t.bag} (${count})`;
}

function change(line: Line, by: number) {
  line.quantity += by;
  bag = bag.filter((l) => l.quantity > 0);
  save();
  showBag();
}

function showBag(message = "") {
  if (!bag.length) return show(t.bag, element("p", {}, t.empty));
  const rows = bag.map((line) => ({ line, ...find(line)! }));
  const sum = rows.reduce((n, r) => n + r.variant.cents * r.line.quantity, 0);
  const select = element("select", { ariaLabel: t.shipping });
  for (const s of shipping)
    select.add(new Option(`${s.name}, ${price(s.cents)}`, s.name));
  const chosen = () => shipping.find((s) => s.name === select.value);
  const totals = element("p", { className: "total" });
  const action = element("div");
  const text = (r: (typeof rows)[number]) =>
    [r.item.title, r.variant.name].filter(Boolean).join(", ");

  function update() {
    const total = price(sum + (chosen()?.cents ?? 0));
    totals.textContent = `${chosen() ? t.total : t.subtotal}: ${total}`;
    if (shop) return;
    const body = [
      ...rows.map(
        (r) =>
          `${r.line.quantity} × ${text(r)}: ${price(r.variant.cents * r.line.quantity)}`,
      ),
      ...(chosen()
        ? [`${t.shipping}: ${select.selectedOptions[0]!.text}`]
        : []),
      totals.textContent,
    ];
    action.replaceChildren(mail(t.emailOrder, t.order, body.join("\n")));
  }
  select.onchange = update;
  update();
  if (shop) {
    const pay = button(t.pay, () => {
      pay.disabled = true;
      void checkout(select.value);
    });
    pay.className = "action";
    action.append(pay);
  }

  show(
    t.bag,
    element(
      "div",
      { className: "lines" },
      ...rows.map((r) => {
        const more = button("+", () => change(r.line, 1), t.more);
        more.disabled = r.line.quantity >= available(r.item, r.variant);
        return element(
          "div",
          { className: "line" },
          thumbnail(r.item),
          element("a", { href: `#${r.item.id}` }, text(r)),
          element(
            "span",
            {},
            button("−", () => change(r.line, -1), t.less),
            ` ${r.line.quantity} `,
            more,
          ),
          element("span", {}, price(r.variant.cents * r.line.quantity)),
          button("×", () => change(r.line, -r.line.quantity), t.remove),
        );
      }),
    ),
    element(
      "div",
      { className: "order" },
      ...(shipping.length
        ? [element("label", {}, `${t.shipping} `, select)]
        : []),
      totals,
      ...(message ? [element("p", { role: "alert" }, message)] : []),
      action,
      element("p", {}, shop ? t.payHint : t.emailHint),
    ),
  );
}

async function loadStock() {
  const response = await fetch("api/stock");
  if (response.ok) left = await response.json();
}

async function checkout(method: string) {
  try {
    // The buyer used "back": free the pieces of the earlier attempt first.
    const earlier = localStorage.getItem(`${key}:order`);
    if (earlier) await cancel(earlier);
    const response = await fetch("api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lines: bag, shipping: method }),
    });
    const result = await response.json();
    if (response.ok) {
      localStorage.setItem(`${key}:order`, result.id);
      location.href = result.url;
      return;
    }
    await loadStock();
    grid();
    showBag(
      result.soldOut
        ? `${t.unavailable} ${result.soldOut.join("; ")}`
        : t.failed,
    );
  } catch {
    showBag(t.failed);
  }
}

async function cancel(id: string) {
  await fetch(`api/orders/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
  });
  localStorage.removeItem(`${key}:order`);
}

function thumbnail(item: Item) {
  return element("img", {
    loading: "lazy",
    src: `items/${item.id}/small/${item.images[0]}`,
    alt: item.title,
  });
}

function showItem(item: Item) {
  const image = element("img", { alt: item.title });
  const position = element("span");
  const count = item.images.length;
  function slide(to: number) {
    const n = (to + count) % count;
    image.src = `items/${item.id}/${item.images[n]}`;
    position.textContent = ` ${n + 1} / ${count} `;
    controls.onkeydown = (event) => {
      if (event.key === "ArrowLeft") slide(n - 1);
      if (event.key === "ArrowRight") slide(n + 1);
    };
    back.onclick = () => slide(n - 1);
    forward.onclick = () => slide(n + 1);
  }
  const back = button("←", () => {}, t.previous);
  const forward = button("→", () => {}, t.next);
  const controls = element("div", {}, back, position, forward);
  slide(0);

  const order: Node[] = [];
  if (item.enquiry) order.push(mail(t.enquire, item.title));
  if (item.variants.length) {
    const select = element("select", { ariaLabel: t.variant });
    for (const v of item.variants) {
      const option = new Option(`${v.name}, ${price(v.cents)}`, v.name);
      option.disabled = !available(item, v);
      if (option.disabled) option.text += ` (${t.soldOut})`;
      select.add(option);
    }
    select.selectedIndex = Math.max(
      0,
      item.variants.findIndex((v) => available(item, v)),
    );
    const add = button("", () => {
      const variant = item.variants[select.selectedIndex]!;
      const line = bag.find(
        (l) => l.item === item.id && l.variant === variant.name,
      );
      if (!line)
        bag.push({ item: item.id, variant: variant.name, quantity: 1 });
      else if (line.quantity < available(item, variant)) line.quantity++;
      save();
      location.hash = "#/bag";
    });
    add.className = "action";
    add.disabled = soldOut(item);
    add.textContent = add.disabled ? t.soldOut : t.add;
    if (item.variants[0]!.name) order.push(select);
    order.push(add);
  }
  // Named variants show their prices in the list.
  const [first] = item.variants;
  const single = first && !first.name && price(first.cents);
  show(
    item.title,
    element("figure", {}, image, ...(count > 1 ? [controls] : [])),
    element(
      "div",
      { className: "order" },
      ...(item.description ? [element("p", {}, item.description)] : []),
      ...(single ? [element("p", {}, single)] : []),
      ...order,
    ),
  );
}

let category: string | undefined;
function grid() {
  const used = data.categories.filter((c) =>
    items.some((i) => i.category === c),
  );
  get("#categories").replaceChildren(
    ...(used.length > 1 ? [undefined, ...used] : []).map((c) => {
      const node = button(c ?? t.all, () => {
        category = c;
        grid();
      });
      node.ariaPressed = String(category === c);
      return node;
    }),
  );
  const shown = items.filter((i) => !category || i.category === category);
  get("main").replaceChildren(
    ...shown.map((item) =>
      element(
        "a",
        {
          href: `#${item.id}`,
          className: soldOut(item) ? "sold-out" : "",
          title: soldOut(item) ? t.soldOut : "",
        },
        thumbnail(item),
      ),
    ),
    ...(items.length ? [] : [element("p", {}, t.nothing)]),
  );
}

function route() {
  const hash = decodeURIComponent(location.hash.slice(1));
  const item = items.find((i) => i.id === hash);
  const page = pages.find((p) => `/${p.id}` === hash);
  if (item) showItem(item);
  else if (hash === "/bag") showBag();
  else if (page)
    show(
      page.title,
      element("div", { className: "page", innerHTML: page.html }),
    );
  else modal.close();
}

async function returned() {
  const query = new URLSearchParams(location.search);
  const order = query.get("order");
  const cancelled = query.get("cancelled");
  if (!order && !cancelled) return;
  history.replaceState(null, "", location.pathname + location.hash);
  if (cancelled) return cancel(cancelled);
  bag = [];
  save();
  localStorage.removeItem(`${key}:order`);
  const response = await fetch(`api/orders/${encodeURIComponent(order!)}`);
  if (!response.ok) return;
  const { number, status } = await response.json();
  show(
    t.thanks,
    element("p", {}, `${t.order} ${number}`),
    element("p", {}, status === "open" ? t.pending : t.paid),
  );
}

// "legal" goes to the footer. Every other page goes to the header.
const link = (id: string, title: string) =>
  element("a", { href: `#/${id}`, textContent: title });
get("#pages").replaceChildren(
  ...pages.filter((p) => p.id !== "legal").map((p) => link(p.id, p.title)),
);
get("footer").replaceChildren(
  element("a", { href: `mailto:${data.email}`, textContent: data.email }),
  ...pages.filter((p) => p.id === "legal").map((p) => link(p.id, p.title)),
);
get("#bag").hidden = !items.some((i) => i.variants.length);
get("#close").ariaLabel = t.close;
modal.onclose = () => {
  if (location.hash)
    history.pushState(null, "", location.pathname + location.search);
};
window.onhashchange = route;
save();
grid();
route();
if (shop) {
  await returned().catch(console.error);
  await loadStock().catch(console.error);
  grid();
  // An open item or bag shows the old stock: draw it again.
  if (location.hash) route();
}
