import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  copyFileSync,
  renameSync,
} from "node:fs";
import { resolve } from "node:path";
import { $ } from "bun";

const text = (path) => readFileSync(path, "utf8");
const config = (path) => Bun.TOML.parse(text(path));
const slug = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const label = (x) => typeof x === "string" && x.trim().length > 0;
const labels = (x) =>
  Array.isArray(x) && x.every(label) && new Set(x).size === x.length;

function folders(path) {
  return readdirSync(path, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("."))
    .map((d) => {
      if (!slug.test(d.name)) throw Error(`Invalid folder: ${d.name}`);
      return d.name;
    })
    .sort();
}

function product(path, categories) {
  const {
    title,
    description = "",
    category,
    cents,
    enquiry = false,
    sizes = [],
  } = config(`${path}/manifest.toml`);
  if (
    !label(title) ||
    typeof description !== "string" ||
    !categories.includes(category) ||
    typeof enquiry !== "boolean" ||
    !labels(sizes) ||
    (cents === undefined
      ? sizes.length
      : enquiry || !Number.isSafeInteger(cents) || cents <= 0)
  )
    throw Error(`Check ${path}/manifest.toml`);
  return { title, description, category, cents, enquiry, sizes };
}

async function ingest(categories) {
  mkdirSync("inbox", { recursive: true });
  for (const id of folders("inbox")) {
    const source = `inbox/${id}`,
      target = `items/${id}`;
    if (existsSync(target)) {
      console.log(`Skip existing ${target}`);
      continue;
    }
    product(source, categories);
    const manifest = `${source}/manifest.toml`;
    const { cutout = false } = config(manifest);
    const photos = readdirSync(source)
      .filter((x) => /\.(jpe?g|png|webp|heic)$/i.test(x))
      .sort();
    if (!photos.length || typeof cutout !== "boolean")
      throw Error(`Check photos and cutout in ${source}`);
    const stage = `.cache/${id}-${crypto.randomUUID()}`;
    mkdirSync(`${stage}/item`, { recursive: true });
    for (const [i, name] of photos.entries()) {
      const photo = resolve(source, name);
      const input = `${stage}/input.png`;
      const output = `${stage}/cut.png`;
      const image = `${stage}/item/${String(i + 1).padStart(3, "0")}.webp`;
      await $`magick ${photo} -auto-orient -resize '1800x1800>' -strip ${input}`;
      if (cutout && !i) {
        await $`U2NET_HOME=${resolve(".cache")} uv run --locked --script ${import.meta.dir + "/cutout.py"} ${input} ${output}`;
        await $`magick ${output} -trim +repage -strip ${image}`;
      } else await $`magick ${input} -strip ${image}`;
    }
    mkdirSync("items", { recursive: true });
    copyFileSync(manifest, `${stage}/item/manifest.toml`);
    renameSync(`${stage}/item`, target);
    console.log(`Review ${target}`);
  }
}

async function run(command) {
  const { name, email, about, categories } = config("site.toml");
  if (
    !label(name) ||
    !label(about) ||
    !label(email) ||
    !/^[\w.+-]+@[\w.-]+\.\w+$/.test(email) ||
    !labels(categories)
  )
    throw Error("Check site.toml");
  if (command === "import") return ingest(categories);
  if (command !== "build") throw Error("Use build or import");
  const items = folders("items").map((id) => {
    const path = `items/${id}`;
    const images = readdirSync(path)
      .filter((f) => /^[\w-]+\.(webp|png|jpg|svg)$/.test(f))
      .sort()
      .map((f) => `${path}/${f}`);
    if (!images.length) throw Error(`No images in ${path}`);
    return { id, images, ...product(path, categories) };
  });
  const asset = (file) => text(`${import.meta.dir}/web/${file}`);
  const data = JSON.stringify({
    name,
    email,
    about,
    categories,
    items,
  }).replaceAll("<", "\\u003c");
  const html = asset("index.html")
    .replace("/*style*/", () => asset("style.css"))
    .replace("/*app*/", () => asset("shop.js"))
    .replace("/*data*/", () => data);
  for (const { id, images } of items) {
    mkdirSync(`public/items/${id}`, { recursive: true });
    for (const file of images) copyFileSync(file, `public/${file}`);
  }
  await Bun.write("public/index.html", html);
  console.log(`Built ${items.length} items in ${resolve("public")}`);
}
if (import.meta.main) {
  const [command, site = "template"] = Bun.argv.slice(2);
  process.chdir(site);
  await run(command);
}
