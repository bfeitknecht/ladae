# Manual

Run each `ladae` command in the folder of the site, or give a path: `ladae serve <path>`.

## Photos

1. Put photos in `inbox/`. JPEG, PNG, HEIC, AVIF, TIFF and WebP work.
2. Run `ladae inbox`. It writes a small preview of each photo and shows the date.
3. Make one folder per piece in `inbox/`. Move its photos there. Add `manifest.toml`.
4. Run `ladae inbox` again. It writes `items/<piece>/`.
5. Run `ladae serve` and look at the result.

An agent can do steps 2 to 4. Open it in the site folder and say: "Sort the
inbox." The rules for the agent are in the `AGENTS.md` of each site. It marks
new pieces as `draft = true`. Drafts show only in `ladae serve`. Remove the line to
publish the piece.

The photos sort by file name. The first one is the cutout in the grid. The others
keep their background. Originals stay in `inbox/`, which git ignores: keep a
backup. The conversion removes EXIF and GPS data and keeps the colour profile.

### Fix a cutout

Delete `items/<piece>/`, change `cutout` in `inbox/<piece>/manifest.toml`, and run
`ladae inbox` again. Or replace `items/<piece>/001.webp` with your own file.

| `cutout`                  | Result                                                                     |
| ------------------------- | -------------------------------------------------------------------------- |
| `true` (default)          | `u2net`. Works for most photos. Needs 1 GB of memory.                      |
| `"isnet-general-use"`     | Sharper edges, but can lose parts of the subject. Needs 1.5 GB.            |
| `"birefnet-general-lite"` | Larger model. Needs more than 6 GB of free memory: too much for `devil`.   |
| `false`                   | No cutout. For flat artwork. Photos with transparency are never cut again. |

The first use downloads the model to `.cache/models`. Photos stay on your machine.

## Languages

`langs = ["de", "en"]` in `site.toml` sets the languages: `de`, `en`, `fr`, `it` and
`gsw` (Swiss German). The first
one is at the root of the site, the others are at `/en/` and so on. Each page links to
the same page in the other languages. ladae does not redirect by browser language.

A text is one string for all languages, or a table:

```toml
title = "Sonnenbad"
description = { de = "Siebdruck auf Papier.", en = "Screen print on paper." }
```

This works for `title`, `description`, `alt`, the names of variants, shipping methods and
categories. The build stops when a language is missing. A table can have more languages
than `langs`. To turn a language off, remove it from `langs`.

A native speaker has not checked the French and Italian shop texts yet (`src/strings.ts`).

## Accessibility

The template meets the automatic checks for WCAG 2.2 AA. `just test --a11y` runs them, and
`just test --a11y <path>` checks your site. These
checks do not find everything. The content is up to you:

- Write an `alt` text for each image. Say what a person sees, in one sentence. Do not start
  with "Image of". The build names the pieces without one.
- In `style.css`, keep a contrast of 4.5 to 1 between text and background, in light and
  in dark.
- In pages, use `##` headings in order and link texts that make sense alone.
- Test a new site once with VoiceOver and once with the keyboard only.

## manifest.toml

```toml
title = "Blue print"
category = "Prints" # must be in site.toml
description = "Signed screen print on cotton paper."
alt = ["Blue print of a wave", "The signature in pencil"]
variants = [
  { name = "A4", cents = 3500, stock = 30 },
  { name = "A3", cents = 5500, stock = 10 },
]
```

| Key           | Meaning                                                             |
| ------------- | ------------------------------------------------------------------- |
| `title`       | Required. The name of the piece.                                    |
| `description` | Text.                                                               |
| `alt`         | A list: what each image shows, in the order of the images.          |
| `category`    | An entry of `categories` in `site.toml`, in the first language.     |
| `cents`       | Price in CHF centimes. Without a price the piece is not for sale.   |
| `stock`       | Pieces for sale in total. Without it there is no limit.             |
| `variants`    | Sizes. Each has a `name`, and can have its own `cents` and `stock`. |
| `enquiry`     | `true` shows an email link in place of a price.                     |
| `draft`       | `true` hides the piece from the published site.                     |
| `cutout`      | See above.                                                          |

`stock` is the total number ever made, not the number left. The shop subtracts its
own orders. To restock 5 pieces, add 5. For a sale outside the shop, subtract.
Without the API nothing counts orders: set `stock = 0` when a piece is sold.

Do not rename a folder or a variant that has orders. The stock count uses the folder and
the variant name in the first language. For the same reason, keep the first language.

## Pages and style

- `pages/<name>.<lang>.md` starts with `# Title` and gets a link in the header, for
  example `pages/about.de.md`. `pages/legal.<lang>.md` goes in the footer. HTML in these
  files is not filtered.
- `pages/home.<lang>.md` is special: its text goes above the pieces on the start page. It can
  start with a title. Without this file, there is no text.
- `script.js` in the site is optional. It runs on every page. The site must work without it.
- The files in `static/` go to the site as they are, for example fonts for `style.css`.
  `static/favicon.svg` is the icon in the browser tab.
- The footer shows the mail link, `[[links]]`, `footer`, the legal page and the sitemap.
  `[[links]]` and `footer` in `site.toml` are optional. Without `footer`, it shows the name.
- `pages/legal.*.md` is a draft for a static site in Switzerland. Fill in the `[brackets]`.
  Have it checked by a person who knows the law. A shop with payment needs [more](#privacy).
- The site is light or dark, as the system of the visitor. Give each color two values.
- `style.css` in the site comes after the ladae styles. Start with the variables:

```css
:root {
  --ink: light-dark(#222, #eee);
  --paper: light-dark(#f4f4f4, #111);
  --font: Georgia, serif;
  --piece: 22rem; /* smallest width of a piece in the grid */
}
```

## Publish a site without payment

1. Commit the site and add its `origin`.
2. Run `ladae publish`. It pushes the built page to the `pages` branch.
3. Do this once: serve the branch `pages`, folder `/`.
   - GitHub: **Settings → Pages → Deploy from a branch**.
   - Tangled: **Settings → Sites**. Tangled has no custom domains yet.

For your own domain on GitHub Pages, set `url` in `site.toml`. The build writes `CNAME`.

## Run a shop

A shop is one container. It serves the pages, the API and the admin page. The image is the
same for all shops and has no products: each minute, the container fetches the `pages`
branch of the site repository. So `ladae publish` is enough for a new product or price.

```mermaid
flowchart LR
  publish[ladae publish] --> repo[(site repository, pages branch)]
  repo -->|git, each minute| box
  subgraph box[container]
    pages[8080: pages]
    api[8081: API]
    admin[8082: admin page]
  end
  buyer[buyer] --> pages
  buyer --> api
  buyer -->|payment| stripe[Stripe] -->|webhook| api
  seller[seller] -->|login| admin
```

In `site.toml`, set `url` (the address of the pages) and `api` (the address of the API).
`ladae serve` then runs the whole shop with fake payments: the orders are at `/admin`,
and the mails appear in the terminal.

A buyer with an old page must load it again before the payment, so they always pay the
price they see. When only the API is down, the pages offer the order by email.

### Stripe

1. Make a Stripe account. Turn on TWINT and cards in the payment method settings.
   For TWINT, Stripe checks that the site shows the business name, the legal form,
   the address, a contact and terms. Put them in `pages/legal.*.md`.
2. Add a webhook for `<api>/stripe` with these events:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed`, `checkout.session.expired`.
3. Do steps 1 and 2 in the Stripe test mode first. Buy something with a test card.

### Container

ladae is in development. There is no published image yet: `just build --image` builds it on your
machine. Later, `just release` tags the version from `package.json`, and CI on GitHub publishes
`ghcr.io/bfeitknecht/ladae` for amd64 and arm64. Run one container per shop, with its own
volume and secrets.

| Variable                | Value                                                                                          |
| ----------------------- | ---------------------------------------------------------------------------------------------- |
| `SITE_REPO`             | The git address of the site repository. The container must be able to read it without a login. |
| `SITE_URL`              | The address of the pages, the same as `url`                                                    |
| `STRIPE_SECRET_KEY`     | API key                                                                                        |
| `STRIPE_WEBHOOK_SECRET` | Signing secret of the webhook                                                                  |
| `SMTP_URL`              | `smtps://user:password@host`, or `smtp://…:587` for STARTTLS                                   |
| `MAIL_FROM`             | The sender address that the SMTP account allows. Replies go to the seller.                     |
| `ADMIN_USER`            | The login name of the seller                                                                   |
| `DATA_DIR`              | In the image: `/data`                                                                          |
| `HOST`, `PORT`          | In the image: `0.0.0.0`, `8080`. The API uses `PORT` + 1, the admin page `PORT` + 2.           |

What the server around it must do, with your shop as the example:

| Address            | Port | Notes                                                                                                                                                                                                                       |
| ------------------ | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shop.0xbf.ch`     | 8080 | The pages                                                                                                                                                                                                                   |
| `api.0xbf.ch/shop` | 8081 | Remove the prefix: the API must get `/stock`, not `/shop/stock`. Limit the rate of `/checkout`, see [design.md](design.md#limits).                                                                                          |
| `chauf.internal`   | 8082 | The admin page: only from the LAN and Tailscale, and only after a login. The proxy must set `X-authentik-username` and drop this header from outside. Nothing else may reach this port, because the page trusts the header. |

- Use HTTPS, one replica, and a volume on `/data`. `orders.sqlite` is the only copy of the
  orders. Back it up: `sqlite3 orders.sqlite ".backup orders-backup.sqlite"`.
- The container connects to the git server, Stripe and the SMTP server.
- `/health` on ports 8080 and 8081 answers `ok`.

### Orders

The seller and the buyer get a mail after the payment. The admin page lists the orders and
the stock left. "Sent" mails the buyer. "Cancel" puts the pieces back in stock, but does
not refund: do this in the Stripe dashboard.

### Privacy

Add this to `pages/legal.*.md` of a shop with payment, and have it checked:

- The order: name, address, email and pieces, stored on the server of [host, country].
- The payment: [Stripe Payments Europe, Ltd., Ireland, check your contract] gets the data
  of the payment. The shop never sees card numbers.
- Mails go through [SMTP provider, country].
- Orders stay for ten years as accounting records.

If you run the shop of a client, agree in writing how you handle their data.
