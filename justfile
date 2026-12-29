# The commands for this repository.

version := `jq -r .version package.json`

# List the commands
default:
    @just --list

# Serve the demo site with live reload on http://127.0.0.1:8080. A path serves another site.
[arg("port", long)]
serve site="template" port="8080": _deps
    bun src/cli.ts serve {{ quote(site) }} --port {{ quote(port) }}

# Build the demo site in template/public/. --image: build the container image.
[arg("image", long, value="yes")]
build image="": _deps
    #!/usr/bin/env bash
    set -euo pipefail
    if [[ -z "{{ image }}" ]]; then
        bun src/cli.ts build template
        exit
    fi
    docker buildx build --load -t ladae:dev .

# Format every file (treefmt.toml). --check only reports.
[arg("check", long, value="--ci")]
fmt check="":
    treefmt {{ check }}

# Run the tests. --a11y: check a site in Chromium: WCAG 2.2 AA, light and dark, narrow screens, keyboard (Linux only)
[arg("a11y", long, value="yes")]
test site="template" a11y="": _deps
    #!/usr/bin/env bash
    set -euo pipefail
    if [[ -z "{{ a11y }}" ]]; then exec bun test; fi
    chromium="$(nix --extra-experimental-features "nix-command flakes" build --inputs-from . --no-link --print-out-paths nixpkgs#chromium | head -1)"
    CHROMIUM="$chromium/bin/chromium" bun test/a11y.ts {{ quote(site) }}

# Everything CI runs: format, lint, tests, build. CI also runs `just test --a11y`.
check: (fmt "--ci") _lint test build

# Remove build output
clean:
    rm -rf template/.cache template/public

# Write the next version and date CHANGELOG.md. Review and commit it. Pre-release: --pre rc
[arg("major", long, value="major")]
[arg("minor", long, value="minor")]
[arg("patch", long, value="patch")]
[arg("pre", long)]
bump major="" minor="" patch="" pre="":
    #!/usr/bin/env bash
    set -euo pipefail
    old="{{ version }}"
    new="$(just _next "${old}" "{{ major + minor + patch }}" {{ quote(pre) }})"
    [[ -z "$(git status --porcelain)" ]] || { echo "bump: the working tree is not clean; commit first" >&2; exit 1; }
    sed -i.bak "s/^  \"version\": \"${old}\"/  \"version\": \"${new}\"/" package.json
    rm package.json.bak
    awk -v new="${new}" -v date="$(date +%Y-%m-%d)" '{ print } /^## \[Unreleased\]$/ { print ""; print "## [" new "] - " date }' CHANGELOG.md > CHANGELOG.md.new
    mv CHANGELOG.md.new CHANGELOG.md
    echo "bump: ${old} -> ${new}. Review the diff, commit, push, then run just release."

# Install the `ladae` command from the working copy into your Nix profile
install:
    nix profile install .

# Remove the `ladae` command from your Nix profile
uninstall:
    nix profile remove ladae

# Tag the version in package.json and push. CI publishes the image. --check only validates.
[arg("check", long, value="yes")]
[group("on request")]
release check="":
    #!/usr/bin/env bash
    set -euo pipefail
    version="{{ version }}"
    tag="v${version}"
    stop() { echo "release: $1" >&2; exit 1; }
    if git ls-remote --exit-code --tags origin "refs/tags/${tag}" >/dev/null; then stop "tag ${tag} exists; run just bump"; fi
    grep -Eq "^## \[${version}\] - [0-9]{4}-[0-9]{2}-[0-9]{2}$" CHANGELOG.md || stop "CHANGELOG.md has no dated section ${version}; run just bump"
    notes="$(awk -v v="${version}" '/^## \[/ { if (found) exit; found = (index($0, "## [" v "]") == 1); next } found' CHANGELOG.md)"
    [[ -n "${notes//[[:space:]]/}" ]] || stop "the CHANGELOG.md section ${version} is empty"
    git fetch -q origin
    head="$(git rev-parse HEAD)"
    [[ -z "$(git status --porcelain)" ]] || stop "the working tree is not clean; commit first"
    [[ "${head}" == "$(git rev-parse origin/main)" ]] || stop "HEAD differs from origin/main; push or pull first"
    just check
    [[ -z "$(git status --porcelain)" && "${head}" == "$(git rev-parse HEAD)" ]] || stop "the checkout changed during the checks"
    if [[ -n "{{ check }}" ]]; then echo "release: ${tag} is ready"; exit; fi
    git tag -a --cleanup=whitespace "${tag}" "${head}" -m "Release ${version}" -m "${notes}"
    git push origin "refs/tags/${tag}"
    echo "release: pushed ${tag}; CI publishes the image"

_deps:
    @bun install --frozen-lockfile --silent

# Lint (oxlint, ruff) and check the types
_lint: _deps
    oxlint --deny-warnings src test web
    bun --bun ./node_modules/.bin/tsc
    ruff check src

# Print the version after `current`. A level ends a pre-release: 0.3.0-rc.1, minor, gives 0.3.0.
[positional-arguments]
_next current level pre="":
    #!/usr/bin/env bash
    set -euo pipefail
    [[ "$1" =~ ^([0-9]+)\.([0-9]+)\.([0-9]+)(-([a-z]+)\.([0-9]+))?$ ]] || { echo "version '$1' is not X.Y.Z or X.Y.Z-name.N" >&2; exit 1; }
    major="${BASH_REMATCH[1]}" minor="${BASH_REMATCH[2]}" patch="${BASH_REMATCH[3]}" name="${BASH_REMATCH[5]}" number="${BASH_REMATCH[6]}"
    [[ "$3" =~ ^[a-z]*$ ]] || { echo "--pre takes a name such as rc, alpha or preview" >&2; exit 1; }
    end=""
    if [[ -n "$name" && -z "$3" ]]; then end=yes; fi
    case "$2" in
        major) if [[ -z "$end" || "$minor.$patch" != 0.0 ]]; then major=$((major + 1)); fi; minor=0 patch=0 ;;
        minor) if [[ -z "$end" || "$patch" != 0 ]]; then minor=$((minor + 1)); fi; patch=0 ;;
        patch) if [[ -z "$end" ]]; then patch=$((patch + 1)); fi ;;
        "") [[ -n "$name" && -n "$3" ]] || { echo "choose one: --major, --minor or --patch" >&2; exit 1; } ;;
        *) echo "choose only one: --major, --minor or --patch" >&2; exit 1 ;;
    esac
    if [[ -z "$3" ]]; then echo "$major.$minor.$patch"
    elif [[ -z "$2" && "$name" == "$3" ]]; then echo "$major.$minor.$patch-$3.$((number + 1))"
    else echo "$major.$minor.$patch-$3.1"; fi
