import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { basename, relative, resolve } from "node:path";
import { $ } from "bun";
import { build } from "./build";
import { preview } from "./preview";
import { inbox } from "./inbox";
import { publish } from "./publish";
import { loadSite, slug } from "./site";

const root = resolve(import.meta.dir, "..");
const usage = `ladae <command> <site>

  new <site> [name]            make a site from the template
  inbox <site>                 list new photos, turn sorted folders into items
  serve <site> [port]          preview with drafts and test payments
  build <site>                 write the static site to <site>/public
  publish <site>               build and push to the pages branch

<site> is a name in sites/, "template", or a path with a slash.`;

function locate(site: string | undefined): string {
  if (!site) throw Error(usage);
  if (site.includes("/") || site === ".") return resolve(site);
  return resolve(root, site === "template" ? site : `sites/${site}`);
}

async function create(dir: string, name: string) {
  slug(basename(dir));
  if (existsSync(dir)) throw Error(`${dir} exists`);
  const skip = ["items", "inbox", "public", ".cache"].map((d) =>
    resolve(root, "template", d),
  );
  cpSync(`${root}/template`, dir, {
    recursive: true,
    filter: (path) => !skip.includes(resolve(path)),
  });
  const config = `${dir}/site.toml`;
  writeFileSync(
    config,
    readFileSync(config, "utf8").replace(
      /^name = .*$/m,
      () => `name = ${JSON.stringify(name)}`,
    ),
  );
  for (const folder of ["items", "inbox"]) mkdirSync(`${dir}/${folder}`);
  await $`git init -q -b main ${dir}`;
  console.log(`Made ${dir}\nEdit site.toml and pages/. Put photos in inbox/.`);
}

async function main([command, name, ...rest]: string[]) {
  const dir = locate(name);
  switch (command) {
    case "new":
      return create(dir, rest[0] || basename(dir));
    case "inbox":
      return inbox(dir);
    case "serve":
      return preview(dir, Number(rest[0] ?? 8080));
    case "build":
    case "publish": {
      const site = loadSite(dir);
      const out = `${dir}/public`;
      await build(site, out);
      console.log(
        `Built ${site.views[0]!.items.length} items in ${relative(process.cwd(), out)}`,
      );
      if (command !== "publish") return;
      for (const { lang, pages } of site.views)
        for (const { id, html } of pages)
          if (/\[[^\]]+\]/.test(html))
            console.warn(
              `Warning: pages/${id}.${lang}.md still has [brackets]`,
            );
      return publish(dir, out);
    }
    default:
      throw Error(usage);
  }
}

try {
  await main(Bun.argv.slice(2));
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
