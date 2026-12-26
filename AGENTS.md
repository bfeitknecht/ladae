# chauf

One Bun program builds artist sites. Read [docs/design.md](docs/design.md) before you
change the order flow. Push to `origin` (the knot).

## Boundaries

- `sites/` holds client sites. Each is its own repository. Never commit one here.
- A site for one client gets its look from its own `style.css`. Put only shared
  styles in `web/`.
- The page must work from any sub-path without a server. Use relative addresses.
- Never trust a price, a stock count or a payment status from the browser.
- Put each visible text in `src/strings.ts`, in all languages.
- A new manifest key goes in `src/site.ts`, `docs/manual.md` and `template/AGENTS.md`.

## Finish

- Run `just fmt`, then `just check`. CI runs the same checks.
- Use `just dev` for UI changes. Check a narrow screen and the keyboard.
- Test a cutout change on real photos and note the memory it needs.
