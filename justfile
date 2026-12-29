# The commands for this repository. SITE is a name in sites/, "template" (the
# demo), or a path with a slash.

ladae := "bun " + justfile_directory() / "src/cli.ts"

# List the recipes
default:
    @just --list

_deps:
    @bun install --frozen-lockfile --silent

# Make a site in sites/SITE, or next to ladae with ../SITE. NAME is the title: just new irene-merz "Atelier Irène Merz"
[positional-arguments]
new site name="": _deps
    @{{ ladae }} new "$1" "$2"

# Preview a site with drafts and test payments and live reload on http://127.0.0.1:8080
[arg("port", long)]
[positional-arguments]
serve site="template" port="8080": _deps
    @{{ ladae }} serve "$1" "$2"

# Show the new photos, and turn the sorted inbox folders into items
[positional-arguments]
inbox site: _deps
    @{{ ladae }} inbox "$1"

# Write the static site to SITE/public
[positional-arguments]
build site="template": _deps
    @{{ ladae }} build "$1"

# Build and push to the pages branch of the site repository
[positional-arguments]
publish site: _deps
    @{{ ladae }} publish "$1"

# Build the image for the local architecture (smoke test before a release).
image:
    docker buildx build --load -t ladae:dev .

# Tag vX.Y.Z from package.json and push (CI on GitHub publishes the image). --check only validates.
release *flags:
    #!/usr/bin/env bash
    set -euo pipefail
    version="$(jq -r .version package.json)"
    tag="v${version}"
    [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "release: package.json version '$version' is not X.Y.Z" >&2; exit 1; }
    ! git rev-parse -q --verify "refs/tags/$tag" >/dev/null || { echo "release: tag $tag exists; bump package.json" >&2; exit 1; }
    [[ -z "$(git status --porcelain)" ]] || { echo "release: working tree is not clean; commit first" >&2; exit 1; }
    git fetch -q origin
    [[ "$(git rev-parse HEAD)" == "$(git rev-parse '@{u}')" ]] || { echo "release: HEAD differs from upstream; push or pull first" >&2; exit 1; }
    just check
    if [[ "{{ flags }}" == *--check* ]]; then echo "$tag is ready"; exit 0; fi
    git tag -a "$tag" -m "Release $version"
    git push origin "$tag"
    echo "release: pushed $tag; CI publishes ghcr.io/bfeitknecht/ladae"

# Format every file (treefmt.toml). `just fmt --check` only reports (CI uses it).
fmt *flags:
    treefmt {{ if flags == "--check" { "--ci" } else { flags } }}

# Lint (oxlint, ruff) and check the types
lint: _deps
    oxlint --deny-warnings src test web
    bun --bun ./node_modules/.bin/tsc
    ruff check --no-cache src

# Run the tests
test: _deps
    bun test

# Check a site in Chromium: WCAG 2.2 AA, light and dark, narrow screens, keyboard (Linux only)
a11y site="": _deps
    #!/usr/bin/env bash
    set -euo pipefail
    chromium="$(nix --extra-experimental-features "nix-command flakes" build --inputs-from . --no-link --print-out-paths nixpkgs#chromium | head -1)"
    CHROMIUM="$chromium/bin/chromium" bun test/a11y.ts {{ if site == "" { "" } else if site =~ "/" { site } else { "sites/" + site } }}

# What CI runs, except a11y: format check, lint, tests, build
check: (fmt "--check") lint test build
