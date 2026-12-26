// Writes one static page plus images. The result works on any static host.
import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { $ } from "bun";
import type { Site } from "./site";

const web = `${import.meta.dir}/../web`;
const escape = (text: string) => Bun.escapeHTML(text);

export type Data = Omit<Site, "dir" | "config"> &
  Pick<
    Site["config"],
    "name" | "email" | "lang" | "categories" | "orders" | "shipping"
  >;

async function script(): Promise<string> {
  const result = await Bun.build({
    entrypoints: [`${web}/shop.ts`],
    minify: true,
  });
  return result.outputs[0]!.text();
}

/** A copy for the grid, at most 800 px. The cache key is the content. */
async function small(site: Site, source: string, target: string) {
  if (source.endsWith(".svg")) return copyFileSync(source, target);
  const hash = Bun.hash(await Bun.file(source).bytes()).toString(16);
  const cached = `${site.dir}/.cache/small/${hash}.webp`;
  if (!existsSync(cached)) {
    mkdirSync(`${site.dir}/.cache/small`, { recursive: true });
    await $`magick ${source} -resize ${"800x800>"} -quality 82 ${cached}`.quiet();
  }
  copyFileSync(cached, target);
}

export async function build(site: Site, out: string) {
  const { config, items, pages } = site;
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const { id, images } of items) {
    mkdirSync(`${out}/items/${id}/small`, { recursive: true });
    for (const image of images)
      copyFileSync(
        `${site.dir}/items/${id}/${image}`,
        `${out}/items/${id}/${image}`,
      );
    const first = images[0]!;
    await small(
      site,
      `${site.dir}/items/${id}/${first}`,
      `${out}/items/${id}/small/${first}`,
    );
  }

  const { name, email, lang, categories, orders, shipping } = config;
  const data: Data = {
    name,
    email,
    lang,
    categories,
    orders,
    shipping,
    items,
    pages,
  };
  const own = Bun.file(`${site.dir}/style.css`);
  const fill: Record<string, string> = {
    lang,
    name: escape(name),
    description: escape(config.description),
    // "</style" and "</script" must not end the element early.
    style:
      (await Bun.file(`${web}/style.css`).text()) +
      ((await own.exists()) ? await own.text() : ""),
    data: JSON.stringify(data).replaceAll("<", "\\u003c"),
    script: await script(),
  };
  const html = (await Bun.file(`${web}/index.html`).text()).replace(
    /\{\{(\w+)\}\}/g,
    (_, key: string) => fill[key]!,
  );
  await Bun.write(`${out}/index.html`, html);
  // GitHub Pages: no Jekyll, and the custom domain.
  await Bun.write(`${out}/.nojekyll`, "");
  const host = config.url && new URL(config.url).hostname;
  if (host && !host.endsWith(".github.io"))
    await Bun.write(`${out}/CNAME`, `${host}\n`);
}
