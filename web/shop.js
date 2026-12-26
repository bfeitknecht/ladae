const get = (s) => document.querySelector(s);
const {
  name: studio,
  email,
  about,
  categories,
  items,
} = JSON.parse(get("#data").textContent);
const modal = get("dialog"),
  content = get("section");
const cart = [];
const price = (cents) => `CHF ${(cents / 100).toFixed(2)}`;
function element(tag, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function button(text, fn) {
  const node = element("button", text);
  node.onclick = fn;
  return node;
}
function mail(text, subject, body = "") {
  const node = element("a", text);
  node.href = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return node;
}
function show(title, ...nodes) {
  const heading = element("h2", title);
  heading.id = "heading";
  content.replaceChildren(heading, ...nodes);
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
function bag() {
  get("#count").textContent = cart.length;
  if (!cart.length) return show("Your bag", element("p", "Your bag is empty."));
  const lines = cart.map(
    ({ item, size }) => `${item.title} ${size} — ${price(item.cents)}`,
  );
  const total = `Subtotal: ${price(cart.reduce((sum, row) => sum + row.item.cents, 0))}`;
  show(
    "Your bag",
    ...lines.map((line, i) => {
      const row = element("p", line);
      row.append(
        button("Remove", () => {
          cart.splice(i, 1);
          bag();
        }),
      );
      return row;
    }),
    element("strong", total),
    element(
      "p",
      "Send the draft from your email app. The studio will confirm availability, shipping and payment.",
    ),
    mail(
      "Request order by email",
      "Order request",
      [...lines, total].join("\n"),
    ),
  );
}
function detail(item) {
  const image = new Image();
  image.src = item.images[0];
  image.alt = item.title;
  show(item.title, image);
  if (item.images.length > 1) {
    const index = element("span");
    function slide(i) {
      const n = (i + item.images.length) % item.images.length;
      image.src = item.images[n];
      index.replaceChildren(
        button("←", () => slide(n - 1)),
        ` ${n + 1} / ${item.images.length} `,
        button("→", () => slide(n + 1)),
      );
    }
    slide(0);
    content.append(index);
  }
  content.append(element("p", item.description));
  if (item.enquiry) content.append(mail("Enquire", item.title));
  if (!item.cents) return;
  const size = element("select");
  size.setAttribute("aria-label", "Size");
  for (const s of item.sizes) size.add(new Option(s, s));
  if (item.sizes.length) content.append(size);
  content.append(
    button(`Add to bag — ${price(item.cents)}`, () => {
      cart.push({ item, size: size.value });
      bag();
    }),
  );
}
document.title = get("#brand").textContent = studio;
get("#info").onclick = () =>
  show(studio, element("p", about), mail(email, studio));
get("#bag").hidden = !items.some((i) => i.cents);
get("#bag").onclick = bag;
get("#count").textContent = 0;
function filter(category) {
  get("nav").replaceChildren(
    ...[null, ...categories].map((c) => {
      const node = button(c ?? "All", () => filter(c));
      node.setAttribute("aria-pressed", String(category === c));
      return node;
    }),
  );
  get("main").replaceChildren(
    ...items
      .filter((i) => !category || i.category === category)
      .map((item) => {
        const node = button("", () => detail(item));
        const image = new Image();
        image.loading = "lazy";
        image.src = item.images[0];
        image.alt = item.title;
        node.append(image);
        return node;
      }),
  );
}
filter(null);
