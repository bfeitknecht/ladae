# The commands for this repository. SITE is a name in sites/, "template" (the
# demo), or a path with a slash.

chauf := "bun " + justfile_directory() / "src/cli.ts"

# List the recipes
default:
    @just --list

_deps:
    @bun install --frozen-lockfile --silent

# Make a site in sites/SITE, or next to chauf with ../SITE. NAME is the title: just new irene-merz "Atelier Irène Merz"
[positional-arguments]
new site name="": _deps
    @{{ chauf }} new "$1" "$2"

# Preview with drafts and test payments: http://127.0.0.1:4173
[positional-arguments]
dev site="template": _deps
    @{{ chauf }} dev "$1"

# Show the new photos, and turn the sorted inbox folders into items
[positional-arguments]
inbox site: _deps
    @{{ chauf }} inbox "$1"

# Write the static site to SITE/public
[positional-arguments]
build site="template": _deps
    @{{ chauf }} build "$1"

# Build and push to the pages branch of the site repository (orders = "email")
[positional-arguments]
publish site: _deps
    @{{ chauf }} publish "$1"

# List the orders. Also: just orders SITE sent 12, just orders SITE cancel 12
[positional-arguments]
orders site *action: _deps
    @{{ chauf }} orders "$@"

# Build the container image of a shop (orders = "shop")
image site:
    #!/usr/bin/env bash
    set -euo pipefail
    site="{{ site }}"
    [[ "$site" == */* || "$site" == template ]] || site="sites/$site"
    podman build --build-context "site=$site" -t "chauf-$(basename "$site"):dev" .

# Format every file (treefmt.toml). `just fmt --check` only reports (CI uses it).
fmt *flags:
    treefmt {{ if flags == "--check" { "--ci" } else { flags } }}

# Lint and check the types
lint: _deps
    oxlint --deny-warnings src test web
    bun --bun ./node_modules/.bin/tsc
    ruff check --no-cache src

# Run the tests
test: _deps
    bun test

# Check the demo pages in Chromium: WCAG 2.2 AA, narrow screens, keyboard. Linux only: CI runs it too.
a11y: _deps
    #!/usr/bin/env bash
    set -euo pipefail
    chromium="$(nix --extra-experimental-features "nix-command flakes" build --inputs-from . --no-link --print-out-paths nixpkgs#chromium | head -1)"
    CHROMIUM="$chromium/bin/chromium" bun test/a11y.ts

# Format, lint, types, tests and build
check: (fmt "--check") lint test build
