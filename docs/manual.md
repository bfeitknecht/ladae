# Manual

`SITE` is a name in `sites/`, `template` (the demo), or a path with a slash.

## Photos

1. Put photos in `SITE/inbox/`. JPEG, PNG, HEIC, AVIF, TIFF and WebP work.
2. Run `just inbox SITE`. It writes a small preview of each photo and shows the date.
3. Make one folder per piece in `inbox/`. Move its photos there. Add `manifest.toml`.
4. Run `just inbox SITE` again. It writes `items/<piece>/`.
5. Run `just dev SITE` and look at the result.

An agent can do steps 2 to 4. Open it in the site folder and say: "Sort the
inbox." The rules for the agent are in the `AGENTS.md` of each site. It marks
new pieces as `draft = true`. Drafts show only in `just dev`. Remove the line to
publish the piece.

The photos sort by file name. The first one is the cutout in the grid. The others
keep their background. Originals stay in `inbox/`, which git ignores: keep a
backup. The conversion removes EXIF and GPS data and keeps the colour profile.

### Fix a cutout

Delete `items/<piece>/`, change `cutout` in `inbox/<piece>/manifest.toml`, and run
`just inbox SITE` again. Or replace `items/<piece>/001.webp` with your own file.

| `cutout`                  | Result                                                                     |
| ------------------------- | -------------------------------------------------------------------------- |
| `true` (default)          | `u2net`. Works for most photos. Needs 1 GB of memory.                      |
| `"isnet-general-use"`     | Sharper edges, but can lose parts of the subject. Needs 1.5 GB.            |
| `"birefnet-general-lite"` | Larger model. Needs more than 6 GB of free memory: too much for `devil`.   |
| `false`                   | No cutout. For flat artwork. Photos with transparency are never cut again. |

The first use downloads the model to `.cache/models`. Photos stay on your machine.

## Languages

`langs = ["de", "en"]` in `site.toml` sets the languages: `de`, `en`, `fr`, `it`. The first
one is at the root of the site, the others are at `/en/` and so on. Each page links to
the same page in the other languages. chauf does not redirect by browser language.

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

The template meets the automatic checks for WCAG 2.2 AA. `just a11y` runs them. These
checks do not find everything. The content is up to you:

- Write an `alt` text for each image. Say what a person sees, in one sentence. Do not start
  with "Image of". The build names the pieces without one.
- In `style.css`, keep a contrast of 4.5 to 1 between text and background.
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
Without a backend nothing counts orders: set `stock = 0` when a piece is sold.

Do not rename a folder or a variant that has orders. The stock count uses the folder and
the variant name in the first language. For the same reason, keep the first language.

## Pages and style

- `pages/<name>.<lang>.md` starts with `# Title` and gets a link in the header, for
  example `pages/about.de.md`. `pages/legal.<lang>.md` goes in the footer. HTML in these
  files is not filtered.
- `pages/legal.*.md` is a draft for a static site in Switzerland. Fill in the `[brackets]`.
  Have it checked by a person who knows the law. A shop with a backend needs [more](#privacy).
- `style.css` in the site comes after the chauf styles. Start with the variables:

```css
:root {
  --ink: #222;
  --paper: #f4f4f4;
  --font: Georgia, serif;
  --piece: 22rem; /* smallest width of a piece in the grid */
}
```

## Publish a static site

1. Commit the site and add its `origin`.
2. Run `just publish SITE`. It pushes the built page to the `pages` branch.
3. Do this once: serve the branch `pages`, folder `/`.
   - GitHub: **Settings → Pages → Deploy from a branch**.
   - Tangled: **Settings → Sites**. Tangled has no custom domains yet.

For your own domain on GitHub Pages, set `url` in `site.toml`. The build writes `CNAME`.

## Run a shop

A shop is the same static site, plus a backend for stock, checkout and orders. The backend
is one image for all shops. It has no products: it reads `catalogue.json` from the
published site. So `just publish SITE` is enough for a new product or price.

```mermaid
flowchart LR
  buyer[browser] -->|pages| site[static site]
  buyer -->|stock, checkout| api[backend]
  api -->|catalogue.json| site
  buyer -->|payment| stripe[Stripe] -->|webhook| api
  seller[seller] -->|login| admin[admin page of the backend]
```

In `site.toml`, set `url` (the public address of the site) and `api` (the address of the
backend). `just dev SITE` then runs the whole shop with fake payments: the orders are at
`/admin`, and the mails appear in the terminal.

The backend looks for a new catalogue every 5 minutes, and when a buyer has another version.
GitHub Pages can keep an old file for about 10 minutes. A buyer with an old page must
load it again before the payment. When the backend does not answer, the site offers the
order by email.

### Stripe

1. Make a Stripe account. Turn on TWINT and cards in the payment method settings.
   For TWINT, Stripe checks that the site shows the business name, the legal form,
   the address, a contact and terms. Put them in `pages/legal.*.md`.
2. Add a webhook for `<api>/stripe` with these events:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed`, `checkout.session.expired`.
3. Do steps 1 and 2 in the Stripe test mode first. Buy something with a test card.

### Backend

`just release` publishes the image as `ghcr.io/bfeitknecht/chauf`: it tags the version from
`package.json`, the mirror copies the tag to GitHub, and GitHub builds the image for amd64 and
arm64. `just image` builds it on your machine. Run one container per shop, with its own volume and secrets.

| Variable                | Value                                                                      |
| ----------------------- | -------------------------------------------------------------------------- |
| `SITE_URL`              | The address of the static site, the same as `url`                          |
| `STRIPE_SECRET_KEY`     | API key                                                                    |
| `STRIPE_WEBHOOK_SECRET` | Signing secret of the webhook                                              |
| `SMTP_URL`              | `smtps://user:password@host`, or `smtp://…:587` for STARTTLS               |
| `MAIL_FROM`             | The sender address that the SMTP account allows. Replies go to the seller. |
| `ADMIN_USER`            | The login name of the seller                                               |
| `DATA_DIR`              | Folder of `orders.sqlite`. In the image: `/data`                           |
| `HOST`, `PORT`          | In the image: `0.0.0.0`, `8080`. The admin page uses `PORT` + 1.           |

What the server around it must do:

- **HTTPS and paths.** Send `<api>/*` to port 8080 without the prefix. For
  `https://api.0xbf.ch/shop`, the backend must get `/stock`, not `/shop/stock`.
- **Login.** Send `<api>/admin` to port 8081 without the prefix, and only after a login. The proxy must set
  `X-authentik-username` and drop this header from outside. Nothing else may reach port
  8081, because the page trusts this header.
- **Rate limit** on `<api>/checkout`. See [design.md](design.md#limits).
- **One replica**, with a volume on `/data`. It holds the only copy of the orders. Back it
  up: `sqlite3 orders.sqlite ".backup orders-backup.sqlite"`.
- **Outgoing connections** to Stripe, the SMTP server and the site. `/health` answers `ok`.

### Orders

The seller and the buyer get a mail after the payment. The admin page lists the orders and
the stock left. "Sent" mails the buyer. "Cancel" puts the pieces back in stock, but does
not refund: do this in the Stripe dashboard.

### Privacy

Add this to `pages/legal.*.md` of a shop with a backend, and have it checked:

- The order: name, address, email and pieces, stored on the server of [host, country].
- The payment: [Stripe Payments Europe, Ltd., Ireland, check your contract] gets the data
  of the payment. The shop never sees card numbers.
- Mails go through [SMTP provider, country].
- Orders stay for ten years as accounting records.

If you run the backend for a client, agree in writing how you handle their data.
