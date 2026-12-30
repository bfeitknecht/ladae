import { existsSync } from "node:fs";
// The HTML. Every piece and text is a real page: it has an address, works
// without JavaScript, and a screen reader announces its title.
import { html, raw } from "hono/html";
import { catalogue } from "./catalogue";
import type { Item, Page, Site, View } from "./site";
import { type Lang, languages, price, strings } from "./strings";

/** The folder of a language. The first one is at the root. */
export const prefix = (langs: Lang[], lang: Lang) =>
  lang === langs[0] ? "" : `${lang}/`;

/** What the browser script needs. */
export type Data = Pick<View, "lang" | "shipping" | "categories"> & {
  /** The relative address of the site root. */
  root: string;
  email: string;
  /** The address of the backend. Missing: order by email. */
  api?: string;
  /** The version of the catalogue. */
  version: string;
  /** The piece that this page shows. */
  item?: string;
  items: Item[];
};

const mailto = (email: string, subject: string) =>
  `mailto:${email}?subject=${encodeURIComponent(subject)}`;

export const soldOut = (item: Item) =>
  item.variants.length > 0 && item.variants.every((v) => v.stock === 0);

type Content = {
  /** The address in the language folder, "" for the start page. */
  path: string;
  title?: string;
  description?: string;
  image?: string;
  item?: string;
  main: ReturnType<typeof html>;
};

/** All pages of one language: address and HTML. */
export async function render(
  site: Site,
  view: View,
  version: string,
  /** The site has its own script.js. */
  script: boolean,
): Promise<Map<string, string>> {
  const { config } = site;
  const { lang, items } = view;
  // "home" is the text above the pieces, "legal" goes in the footer.
  const intro = view.pages.find((p) => p.id === "home");
  const pages = view.pages.filter((p) => p !== intro);
  const t = strings[lang];
  const goods = catalogue(site);
  const folder = prefix(config.langs, lang);
  const sells = items.some((item) => item.variants.length);
  const result = new Map<string, string>();
  const url = config.url?.replace(/\/?$/, "/");
  const icon = existsSync(`${site.dir}/static/favicon.svg`);

  async function add(content: Content) {
    const { path, title, image, main } = content;
    const root = "../".repeat((folder + path).split("/").length - 1) || "./";
    const home = root + folder;
    const description = content.description || view.description;
    const heading = title ? `${title}, ${config.name}` : config.name;
    const here = (to: string) =>
      to === path ? raw(' aria-current="page"') : "";
    const link = (page: Page) =>
      html`<a href="${home}${page.id}/" ${here(`${page.id}/`)}
        >${page.title}</a
      >`;
    const data: Data = {
      lang,
      root,
      email: config.email,
      // The preview has the backend in the site itself.
      api: config.api === "api" ? `${root}api` : config.api,
      version: goods.version,
      shipping: view.shipping,
      categories: view.categories,
      item: content.item,
      items,
    };
    const brand = html`<a id="brand" href="${home}" ${here("")}
      >${config.name}</a
    >`;
    const page = html`<!doctype html>
      <html lang="${lang}">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width,initial-scale=1" />
          <meta name="color-scheme" content="light dark" />
          <title>${heading}</title>
          <meta name="description" content="${description}" />
          <meta property="og:title" content="${heading}" />
          <meta property="og:description" content="${description}" />
          ${
            url && image
              ? html`<meta property="og:image" content="${url}${image}" />`
              : ""
          }
          ${
            url && config.langs.length > 1
              ? config.langs.map(
                  (other) =>
                    html`<link
                      rel="alternate"
                      hreflang="${other}"
                      href="${url}${prefix(config.langs, other)}${path}"
                    />`,
                )
              : ""
          }
          <link
            rel="icon"
            href="${icon ? `${root}static/favicon.svg` : "data:,"}"
          />
          <link rel="stylesheet" href="${root}style.css?${version}" />
          <noscript
            ><style>
              .js {
                display: none !important;
              }
            </style></noscript
          >
          <script type="application/json" id="data">
            ${raw(JSON.stringify(data).replaceAll("<", "\\u003c"))}
          </script>
          <script type="module" src="${root}shop.js?${version}"></script>
          ${
            script
              ? html`<script
                  type="module"
                  src="${root}script.js?${version}"
                ></script>`
              : ""
          }
        </head>
        <body>
          <a class="skip" href="#main">${t.skip}</a>
          <header>
            <div>
              ${path ? brand : html`<h1>${brand}</h1>`}
              ${
                config.langs.length > 1
                  ? html`<nav id="langs" aria-label="${t.language}">
                      ${config.langs.map(
                        (other) =>
                          html`<a
                            href="${root}${prefix(config.langs, other)}${path}"
                            lang="${other}"
                            hreflang="${other}"
                            aria-label="${other}, ${languages[other]}"
                            ${other === lang ? raw('aria-current="true"') : ""}
                            >${other}</a
                          >`,
                      )}
                    </nav>`
                  : ""
              }
            </div>
            <nav aria-label="${t.pages}">
              ${pages.filter((p) => p.id !== "legal").map(link)}
              ${
                sells
                  ? html`<a id="bag" href="${home}bag/" ${here("bag/")}
                      >${t.bag} <span id="count" class="js"></span
                    ></a>`
                  : ""
              }
            </nav>
          </header>
          ${
            sells
              ? html`<div
                  id="panel"
                  class="js"
                  popover
                  role="dialog"
                  aria-labelledby="panel-title"
                >
                  <h2 id="panel-title" tabindex="-1">${t.bag}</h2>
                  <ul id="panel-lines"></ul>
                  <a class="action" href="${home}bag/">${t.checkout}</a>
                </div>`
              : ""
          }
          ${main}
          <footer>
            <p>
              <a href="mailto:${config.email}">${t.mail}</a>${view.links.map(
                ({ name, url }) => html` / <a href="${url}">${name}</a>`,
              )}
            </p>
            <p class="text">${view.footer || config.name}</p>
            <p>
              ${pages.filter((p) => p.id === "legal").map(link)}
              ${url ? html`<a href="${root}sitemap.xml">${t.sitemap}</a>` : ""}
            </p>
          </footer>
        </body>
      </html>`;
    result.set(folder + path, String(await page));
  }

  await add({
    path: "",
    main: html`<main id="main" tabindex="-1">
      ${
        intro
          ? html`<div class="intro">
              ${intro.title ? html`<h2>${intro.title}</h2>` : ""}
              <div class="page">${raw(intro.html)}</div>
            </div>`
          : ""
      }
      <div
        id="categories"
        class="js"
        role="group"
        aria-label="${t.categories}"
      ></div>
      <p id="status" class="hidden" role="status"></p>
      ${items.length ? "" : html`<p>${t.nothing}</p>`}
      <ul class="grid" role="list">
        ${items.map((item, i) => {
          const image = item.images[0]!;
          return html`<li data-item="${item.id}">
            <a
              href="items/${item.id}/"
              ${soldOut(item) ? raw('class="sold-out"') : ""}
            >
              <img
                src="${folder ? "../" : ""}items/${item.id}/small/${image.file}"
                alt="${item.title}"
                ${i > 7 ? raw('loading="lazy"') : ""}
              />
              ${
                soldOut(item)
                  ? html`<span class="hidden">${t.soldOut}</span>`
                  : ""
              }
            </a>
          </li>`;
        })}
      </ul>
    </main>`,
  });

  for (const item of items) {
    const root = folder ? "../../../" : "../../";
    const { variants } = item;
    const free = variants.find((v) => v.stock !== 0);
    await add({
      path: `items/${item.id}/`,
      title: item.title,
      description: item.description,
      image: `items/${item.id}/${item.images[0]!.file}`,
      item: item.id,
      main: html`<main id="main" class="split" tabindex="-1">
        <div class="order">
          <h1>${item.title}</h1>
          ${
            item.description
              ? html`<p class="text">${item.description}</p>`
              : ""
          }
          ${
            variants.length === 1 && !variants[0]!.name
              ? html`<p class="price">${price(variants[0]!.cents, lang)}</p>`
              : ""
          }
          ${
            variants.length
              ? html`<p id="sold-out" ${free ? raw("hidden") : ""}>
                    ${t.soldOut}
                  </p>
                  <form id="add" class="js" ${free ? "" : raw("hidden")}>
                    ${
                      variants[0]!.name
                        ? html`<label for="variant">${t.variant}</label>
                            <select id="variant">
                              ${variants.map(
                                (v) =>
                                  html`<option
                                    value="${v.id}"
                                    ${v.stock === 0 ? raw("disabled") : ""}
                                    ${v === free ? raw("selected") : ""}
                                  >
                                    ${v.name},
                                    ${price(v.cents, lang)}${
                                      v.stock === 0 ? ` (${t.soldOut})` : ""
                                    }
                                  </option>`,
                              )}
                            </select>`
                        : ""
                    }
                    <button class="action">${t.add}</button>
                  </form>
                  <noscript>
                    ${
                      variants[0]!.name
                        ? variants.map(
                            (v) =>
                              html`<p>
                                ${v.name},
                                ${price(v.cents, lang)}${
                                  v.stock === 0 ? ` (${t.soldOut})` : ""
                                }
                              </p>`,
                          )
                        : ""
                    }
                  </noscript>
                  <noscript
                    ><a
                      class="action"
                      href="${mailto(config.email, item.title)}"
                      >${t.emailOrder}</a
                    ></noscript
                  >`
              : ""
          }
          ${
            item.enquiry
              ? html`<a
                  class="action"
                  href="${mailto(config.email, item.title)}"
                  >${t.enquire}</a
                >`
              : ""
          }
        </div>
        <div class="images">
          ${item.images.map(
            ({ file, alt }, i) =>
              html`<img
                src="${root}items/${item.id}/${file}"
                alt="${alt}"
                ${i ? raw('loading="lazy"') : ""}
              />`,
          )}
        </div>
      </main>`,
    });
  }

  for (const page of pages)
    await add({
      path: `${page.id}/`,
      title: page.title,
      main: html`<main id="main" data-page="${page.id}" tabindex="-1">
        <h1>${page.title}</h1>
        <div class="page">${raw(page.html)}</div>
      </main>`,
    });

  if (sells)
    await add({
      path: "bag/",
      title: t.bag,
      main: html`<main id="main" class="split" tabindex="-1">
        <h1 id="title" tabindex="-1">${t.bag}</h1>
        <ul id="lines" role="list"></ul>
        <div class="order">
          <div id="order"></div>
          <p id="status" class="hidden" role="status"></p>
          <noscript
            ><a class="action" href="${mailto(config.email, t.order)}"
              >${t.emailOrder}</a
            ></noscript
          >
        </div>
      </main>`,
    });
  return result;
}
