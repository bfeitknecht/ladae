# ladae

One Bun program builds artist sites. Read [docs/design.md](docs/design.md) before you
change the order flow. Push to `origin` (the knot).
ladae is in development: version 0.0.0, no release. Do not tag or raise the version
unless the owner asks.

## Boundaries

- `sites/` holds client sites. Each is its own repository. Never commit one here.
- A site for one client gets its look from its own `style.css`. Put only shared
  styles in `web/`.
- ladae stays minimal: no effects, no motion, no colors, contrast for WCAG AA. A site adds
  its own look.
- The page must work from any sub-path without a server. Use relative addresses.
- The image has no products. Put what the API needs in `src/catalogue.ts`.
- The pages must stay useful when the API is down.
- The admin page (`src/admin.ts`) shows addresses. Keep it on its own port.
- Never make or ask for an Ed25519 or P-256 key. Prefer a way without a new key, then
  `mldsa44-ed25519`. The rules are in omni `secrets/README.md` and infra `ROADMAP.md`.
- Never trust a price, a stock count or a payment status from the browser.
- Put each visible text in `src/strings.ts`, in all languages. This includes labels for
  screen readers. The admin page is in English only.
- A page must show its content, its prices and a way to order without JavaScript.
- After a script changes the page, keep the focus in place and announce the change.
- A new manifest key goes in `src/site.ts`, `docs/manual.md` and `template/AGENTS.md`.

## Finish

- Run `just fmt`, then `just check a11y`. CI runs the same checks.
- Use `just serve` for UI changes. Look at a wide and a narrow screen.
- Test a cutout change on real photos and note the memory it needs.
