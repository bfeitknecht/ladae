# chauf

Shops and portfolios for artists. The page is a grid of cutouts without names.
Select a piece to see the name, the price and more photos. Buyers need no
account. The pages work in several languages, with a screen reader, with the
keyboard and without JavaScript.

```mermaid
flowchart LR
  photos[photos] --> inbox[(inbox/)]
  inbox -->|just inbox: previews| agent[you or an agent: sort, describe]
  agent -->|folder + manifest.toml| inbox
  inbox -->|just inbox: cut out, convert| items[(items/)]
  items --> build[just build] --> page[static pages, one set per language]
  page -->|just publish| pages[GitHub Pages, Tangled Sites]
  pages -->|catalogue.json| api[backend, if the shop has one: stock, orders, Stripe]
```

## Start

```sh
just dev                              # the demo, http://127.0.0.1:4173
just new irene-merz "Atelier Irène Merz"   # a site in sites/irene-merz
just new ../irene-merz                # or next to chauf
just dev irene-merz
```

Each site is a git repository of its own. chauf ignores `sites/`.
In a site, edit `site.toml`, `pages/*.md` and `style.css`.

## Choose how to sell

| `api` in `site.toml` | Order                                        | Stock                 |
| -------------------- | -------------------------------------------- | --------------------- |
| Not set              | A draft in the buyer's email app. You reply. | You set it by hand    |
| An address           | Guest checkout with payment (cards, TWINT).  | The backend counts it |

Both are static sites: `just publish SITE`. The backend is one image for all shops
(`just image`), with one container per shop.

A piece without a price is a portfolio piece in both cases.

## Develop

```sh
just          # list the commands
just fmt      # format
just check    # format, lint, types, tests, build
just a11y     # WCAG 2.2 AA, narrow screens, keyboard (Linux)
```

CI runs both checks. You need Nix. `direnv` or `nix develop` loads the tools.

## Layout

```text
src/        command line, build, photo pipeline, shop backend (Bun)
web/        CSS and browser script (the HTML is in src/page.ts)
template/   the start of a new site, and the demo
sites/      your sites (ignored by git)
```

## Documentation

- [docs/manual.md](docs/manual.md): photos, manifests, publishing, orders, Stripe
- [docs/design.md](docs/design.md): decisions, limits, and the plan for login
