# chauf

One Bun program builds artist sites. Read [docs/design.md](docs/design.md) before you
change the order flow. Push to `origin` (the knot).
Never push to the GitHub mirror. It builds the backend image from a version tag.

## Boundaries

- `sites/` holds client sites. Each is its own repository. Never commit one here.
- A site for one client gets its look from its own `style.css`. Put only shared
  styles in `web/`.
- The page must work from any sub-path without a server. Use relative addresses.
- The backend image has no products. Put what it needs in `src/catalogue.ts`.
- The site must stay useful when the backend is down.
- The admin page (`src/admin.ts`) shows addresses. Keep it on its own port.
- Never trust a price, a stock count or a payment status from the browser.
- Put each visible text in `src/strings.ts`, in all languages. This includes labels for
  screen readers. The admin page is in English only.
- A page must show its content, its prices and a way to order without JavaScript.
- After a script changes the page, keep the focus in place and announce the change.
- A new manifest key goes in `src/site.ts`, `docs/manual.md` and `template/AGENTS.md`.

## Finish

- Run `just fmt`, then `just check a11y`. CI runs the same checks.
- Use `just dev` for UI changes. Look at a wide and a narrow screen.
- Test a cutout change on real photos and note the memory it needs.
