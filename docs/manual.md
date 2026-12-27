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
With `orders = "email"` nothing counts orders: set `stock = 0` when a piece is sold.

Do not rename a folder or a variant that has orders. The stock count uses the folder and
the variant name in the first language. For the same reason, keep the first language.

## Pages and style

- `pages/<name>.<lang>.md` starts with `# Title` and gets a link in the header, for
  example `pages/about.de.md`. `pages/legal.<lang>.md` goes in the footer. HTML in these
  files is not filtered.
- `pages/legal.*.md` is a draft for a static site in Switzerland. Fill in the `[brackets]`.
  Have it checked by a person who knows the law. A shop with a server needs more: Stripe,
  the mail sender, and the host of the server.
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

1. Set `orders = "email"`. Commit the site and add its `origin`.
2. Run `just publish SITE`. It pushes the built page to the `pages` branch.
3. Do this once: serve the branch `pages`, folder `/`.
   - GitHub: **Settings → Pages → Deploy from a branch**.
   - Tangled: **Settings → Sites**. Tangled has no custom domains yet.

For your own domain on GitHub Pages, set `url` in `site.toml`. The build writes `CNAME`.

## Run a shop

`just dev SITE` runs the whole checkout with fake payments and prints the mails.

### Stripe

1. Make a Stripe account. Turn on TWINT and cards in the payment method settings.
   For TWINT, Stripe checks that the site shows the business name, the legal form,
   the address, a contact and terms. Put them in `pages/legal.md`.
2. Add a webhook for `https://<shop>/api/stripe` with these events:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed`, `checkout.session.expired`.
3. Do steps 1 and 2 in the Stripe test mode first. Buy something with a test card.

### Server

Set `orders = "shop"` and `url` in `site.toml`. Then run `just image SITE`. The image
holds the shop and its content. A change to the content needs a new image.

| Variable                | Value                                            |
| ----------------------- | ------------------------------------------------ |
| `STRIPE_SECRET_KEY`     | API key                                          |
| `STRIPE_WEBHOOK_SECRET` | Signing secret of the webhook                    |
| `SMTP_URL`              | `smtps://user:password@host`                     |
| `DATA_DIR`              | Folder of `orders.sqlite`. In the image: `/data` |
| `HOST`, `PORT`          | In the image: `0.0.0.0`, `8080`                  |

- Mount a volume on `/data`. It holds the only copy of the orders. Back it up:
  `sqlite3 orders.sqlite ".backup orders-backup.sqlite"`.
- Run one container per shop. Put a reverse proxy with HTTPS in front.
- Limit the request rate on `/api/checkout` in the proxy. See
  [design.md](design.md#limits).
- `/health` answers `ok`.

### Orders

The seller and the buyer get a mail after the payment. In the container, use
`bun /app/src/cli.ts orders /site`. On your machine, use `just orders SITE`.

| Action                      | Effect                                    |
| --------------------------- | ----------------------------------------- |
| `orders SITE`               | Lists all orders with addresses.          |
| `orders SITE sent NUMBER`   | Marks the order and tells the buyer.      |
| `orders SITE cancel NUMBER` | Puts the pieces back in stock. No refund. |

Refund the payment in the Stripe dashboard.
