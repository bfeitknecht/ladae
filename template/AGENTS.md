# Artist site

This site is built with [ladae](https://tangled.org/0xbf.ch/ladae). `site.toml`,
`pages/`, `items/` and `style.css` are the whole source. Run the commands in this
folder. If `ladae` is missing, put `nix run git+https://tangled.org/0xbf.ch/ladae --` in its place.
Run `ladae publish` only on request.

## Sort the inbox

1. Run `ladae inbox`. It prints each new photo, its date and a preview path.
2. Open every preview. Group the photos that show the same piece. Close dates help.
   Different colours or sizes of one design are one piece. When you are not sure, ask.
3. For each piece, make `inbox/<slug>/`. Use `a-z`, `0-9` and single hyphens. Look in
   `items/` first: the name must be new.
4. Move the photos there. Name them in the order to show: `01-front.jpg`, `02-detail.jpg`.
   The first photo shows the whole piece from the front, sharp, on a calm background.
5. Write `inbox/<slug>/manifest.toml`:

   ```toml
   title = "Blue print"
   category = "Drucke"
   description = { de = "Siebdruck auf Papier.", en = "Screen print on paper." }
   alt = [
     { de = "Blauer Druck mit einer Welle", en = "Blue print of a wave" },
     { de = "Signatur mit Bleistift", en = "Signature in pencil" },
   ]
   draft = true
   ```

6. Run `ladae inbox` again. Open each new `items/<slug>/001.webp`. If the cutout is
   wrong, delete `items/<slug>/`, set `cutout` in the inbox manifest and repeat.
   Try `"isnet-general-use"`, or `false` for flat artwork.
7. List the pieces with their open questions: price, sizes, edition, material.

## Rules

- Use only a category from `site.toml`. Ask before you add one.
- Describe what you see. Never invent a price, size, material, edition or date.
- Keep `draft = true` until the owner approves the piece.
- Write each text in every language of `langs` in `site.toml`, in the tone of the existing
  items. A name that is the same everywhere can be one string. `category` uses the first
  language. Tell the owner which translations you made.
- Write one `alt` text per image, in the order of the files. Say what a person sees, in
  one short sentence. Include text on the image. Do not write "image of".
- Never delete an original photo. Git does not have a copy.
- `cents` is CHF centimes. `stock` is the total number made, not the number left.
- Sizes: `variants = [{ name = "M", cents = 5200, stock = 8 }]`.
- `enquiry = true` shows an email link in place of a price.
- Do not rename a folder in `items/` or a variant that was for sale.
