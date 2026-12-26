# chauf

A static shop and portfolio for artists. Each site owns its text, images and
prices. One Bun program builds all sites. The browser shows a grid of cutouts.
Select a piece to see its name, description, photos and order options.

## Start a site

Run these commands from chauf. Use a different folder for each site.

```nu
nix flake new -t . ../my-studio
nix develop -c bun chauf.js build ../my-studio
```

Open `../my-studio/public/index.html`. Edit `site.toml` to set the studio
name, email address, biography and categories. Replace the six examples in
`items/`. Run the build again to preview changes. Omit the site path to
build the demo in `template/`.

## Add a piece

Create `inbox/blue-print/` in the site folder. Use lowercase letters, digits
and single hyphens. Add `01-front.jpg`, `02-detail.jpg` and `manifest.toml`:

```toml
title = "Blue print"
category = "Prints"
description = "Signed screen print on cotton paper."
cutout = true
cents = 3500
sizes = ["A4", "A3"]
```

| Use                                      | Fields                                                       |
| ---------------------------------------- | ------------------------------------------------------------ |
| Portfolio, for example Irène Merz's work | Omit `cents`, `sizes` and `enquiry`.                         |
| One-off craft                            | Set `enquiry = true` for an email link.                      |
| Shop, for example shop.0xbf.ch           | Set `cents` in CHF centimes. Optional sizes share one price. |

The bag appears only if a piece has a price.

```nu
nix develop -c bun chauf.js import ../my-studio
nix develop -c bun chauf.js build ../my-studio
```

ImageMagick converts JPEG, PNG, HEIC and WebP files to WebP. It strips
metadata and limits the longest edge to 1800 pixels. Files sort by name.
`cutout = true` runs rembg on the first photo only. The first run downloads
Python packages with uv and the U²-Net small model. Photos stay local.
Omit `cutout` for flat artwork or an existing transparent image.

Review `items/blue-print/001.webp`. Replace it by hand if needed.
Edit the copy of the manifest in `items/`. Import skips existing folders.
Keep original photos in a private backup. Git ignores `inbox/` and `.cache/`.

## Publish

Commit `site.toml` and `items/` in each site repository. Build from a fresh
checkout with Bun. Publish only `public/` to GitHub Pages or Tangled Pages.
Paths are relative. A local rebuild can leave old images in `public/`.

The bag lasts until reload. Order requests open the buyer's email app.
The seller confirms stock, postage and payment. The site takes no payment.

## Check

```nu
nix develop -c bun test
nix develop -c eslint *.js web/shop.js
nix develop -c prettier --check *.js web README.md
nix develop -c ruff check cutout.py
nix develop -c ruff format --check cutout.py
nixfmt --check flake.nix
```
