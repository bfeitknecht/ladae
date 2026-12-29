# ladae

Shops and portfolios for artists. The page is a grid of cutouts without names.
Select a piece to see the name, the price and more photos. Buyers need no
account. The pages work in several languages, with a screen reader, with the
keyboard and without JavaScript.

```mermaid
flowchart LR
  photos[photos] --> inbox[(inbox/)]
  inbox -->|ladae inbox: previews| agent[you or an agent: sort, describe]
  agent -->|folder + manifest.toml| inbox
  inbox -->|ladae inbox: cut out, convert| items[(items/)]
  items --> build[ladae build] --> page[static pages, one set per language]
  page -->|ladae publish| branch[(pages branch)]
  branch --> static[GitHub Pages, Tangled Sites: order by email]
  branch --> shop[ladae container: stock, payment, orders]
```

## Start

```sh
just install                                # the `ladae` command, in your Nix profile
cd ~/Projects
ladae new irene-merz "Atelier Irène Merz"   # a new site
cd irene-merz
ladae serve                                 # http://127.0.0.1:8080
```

Without an installation: `nix run git+https://tangled.org/0xbf.ch/ladae -- new irene-merz`.

| In a site       | Task                                               |
| --------------- | -------------------------------------------------- |
| `ladae inbox`   | list new photos, turn sorted folders into items    |
| `ladae serve`   | preview with drafts and test payments (`--port N`) |
| `ladae build`   | write the static site to `public/`                 |
| `ladae publish` | build and push to the `pages` branch               |

Each site is a git repository of its own, in any folder. ladae ignores `sites/`.
In a site, edit `site.toml`, `pages/*.md` and `style.css`.

## Choose how to sell

| `api` in `site.toml` | Order                                        | Stock              | Hosting                       |
| -------------------- | -------------------------------------------- | ------------------ | ----------------------------- |
| Not set              | A draft in the buyer's email app. You reply. | You set it by hand | GitHub Pages or Tangled Sites |
| An address           | Guest checkout with payment (cards, TWINT).  | The shop counts it | The ladae container           |

`ladae publish` updates both. The container image is the same for all shops and has no
products in it.

A piece without a price is a portfolio piece in both cases.

## Develop

```sh
just                 # list the commands
just serve           # the demo site, http://127.0.0.1:8080
just fmt             # format every file
just check           # format, lint, types, tests, build
just test --a11y     # WCAG 2.2 AA, narrow screens, keyboard (Linux)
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

## License

[MIT](LICENSE).
