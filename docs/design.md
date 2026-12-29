# Design

## Decisions

- **Every site is built the same way.** `ladae publish` pushes static pages to the `pages`
  branch. Without `api` in `site.toml`, GitHub Pages or Tangled Sites serve them, and orders
  come by email. With `api`, the ladae container serves them and takes the payment.
- **One container per shop, one image for all.** Pages, API and admin page are in one
  process. Orders and secrets of two shops never mix.
- **No products in the image.** The container fetches the published site with git. Pages and
  prices come from the same commit, so they always match. It keeps the last good copy.
- **The API has its own address.** The pages are at `shop.0xbf.ch`, the API is at
  `api.0xbf.ch/shop`. Other APIs can use other paths there, in any runtime.
- **The buyer pays the price they see.** The browser sends the version of its catalogue. When
  the backend has another one, the buyer must load the page again.
- **Real pages, one set per language.** Each piece has an address that people can share,
  a title that a screen reader announces, and a working back button. The script adds only
  the bag, the categories and the live stock. The HTML of a page is in `src/page.ts`.
- **IDs do not change with the language.** A variant, a shipping method and a category are
  known by their name in the first language. All languages share one bag and one stock.
- **Files are the catalogue.** Items, prices and stock are TOML and images in git. An
  agent can edit them, and git shows the change. The admin page is only for orders.
- **No passwords.** The admin page has its own port. The proxy checks the login, as for
  the upload page of exhib. The page then checks the name again.
- **Small parts, not a shop platform.** Medusa, Vendure and Saleor are open source, but
  need a database server and an admin app for each shop. ladae uses
  [Hono](https://hono.dev) (HTTP), [Zod](https://zod.dev) (input checks),
  [Nodemailer](https://nodemailer.com) (mail) and the SQLite in Bun.
- **Stripe takes the payment.** The service is not open source, the library is. Its hosted
  page needs no buyer account, has TWINT, and keeps card data away from ladae.
  `src/payments.ts` is the only file that makes payments. Another provider needs the
  same two functions and its own webhook.
- **The server decides.** The browser sends item names and quantities. Prices, stock
  and shipping come from the files on the server.
- **Shipping before payment.** The buyer picks the method in the bag. The Stripe page
  then accepts only the countries of that method.

## Life of an order

```mermaid
stateDiagram-v2
  [*] --> open: checkout, pieces reserved
  open --> paid: Stripe webhook, mails sent
  open --> cancelled: 31 minutes, buyer goes back, or payment fails
  paid --> sent: seller
  paid --> cancelled: seller
  sent --> cancelled: seller
```

The stock left is `stock` minus all orders that are not cancelled. One SQLite
transaction checks and reserves, so two buyers cannot get the last piece.
Only the signed webhook marks an order as paid. When a mail fails, the webhook
answers 500 and Stripe sends the event again.

## Limits

- A script can start many checkouts and reserve all stock for 31 minutes. The reverse
  proxy must limit the rate.
- One server process per shop. SQLite is on a local disk.
- The currency is CHF. ladae does not calculate VAT.
- Orders keep names and addresses until you delete the database. Write this in the
  privacy text.
- A static page cannot count stock.

## Login, later

Not built. Guest checkout stays the default, and login must never be required to buy.
Login would add an order history and a saved address.

Plan:

1. **Library:** [Better Auth](https://better-auth.com) (MIT). It runs in the same Hono
   app and SQLite file, has Google and Apple built in, and takes any other
   OpenID Connect provider through its generic OAuth plugin. Mount it on `/api/auth/*`.
2. **Database:** let Better Auth make its tables. Add a `user` column to `orders` that can
   be empty. Empty means guest.
3. **Old guest orders:** link them by email only when the provider says that the email is
   verified. Without this check, a person can read the orders of another person.
4. **Checkout:** store the user when there is a session. Give Stripe the email as
   `customer_email`. Change nothing for guests.
5. **Page:** show "Log in" only when the server has a provider. Static sites have none.

Each provider needs a client ID, a secret and the callback address
`https://<shop>/api/auth/callback/<provider>`. Configure them with environment
variables for each shop.

| Provider  | Watch out                                                                                                                                                |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google    | The consent screen needs a privacy page and a verified domain.                                                                                           |
| Apple     | Paid developer account. The secret is a signed token that expires after 6 months at most. Buyers can hide their email: orders then do not link by email. |
| Microsoft | Do not trust the email of any tenant as verified.                                                                                                        |
| Others    | Use the discovery address of the provider (`/.well-known/openid-configuration`).                                                                         |

Check before the start: CSRF protection for cookies on `/api/checkout` and
`/api/orders/*`, deletion of an account, and the privacy text.
