// Reads one site folder: site.toml, pages/*.md and items/*/manifest.toml.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { z } from "zod";
import { type Lang, languages, strings } from "./strings";

const text = z.string().trim().min(1);
const Lang = z.enum(Object.keys(languages) as [Lang, ...Lang[]]);
/** One text for all languages, or one per language: { de = "", en = "" }. */
const Text = z.union([text, z.partialRecord(Lang, text)]);
type Text = z.infer<typeof Text>;
const cents = z.int().positive();
const stock = z.int().nonnegative().optional();
const address = z
  .url({ protocol: /^https?$/ })
  .transform((url) => url.replace(/\/+$/, ""));
const unique = (names: string[]) => new Set(names).size === names.length;

const Config = z
  .strictObject({
    name: text,
    description: Text,
    email: z.email(),
    /** Next to the mail link in the footer: socials, other sites. */
    links: z.array(z.strictObject({ name: Text, url: address })).default([]),
    /** Text in the footer. Without it, the name of the site. */
    footer: Text.optional(),
    /** The first one is at the root of the site. */
    langs: z
      .array(Lang)
      .min(1)
      .refine((all) => unique(all), "Duplicate language")
      .default(["de"]),
    categories: z.array(Text).default([]),
    url: address.optional(),
    /** The backend. Without it, buyers order by email. */
    api: address.optional(),
    shipping: z
      .array(
        z
          .strictObject({
            name: Text,
            cents: z.int().nonnegative(),
            countries: z.array(z.string().regex(/^[A-Z]{2}$/)),
          })
          .refine((s) => s.countries.length || !s.cents, {
            error: "Pickup (no countries) must cost 0 cents",
          }),
      )
      .default([]),
  })
  .refine((c) => !c.api || (c.url && c.shipping.length), {
    error: "api needs url and at least one [[shipping]]",
  });

const Manifest = z
  .strictObject({
    title: Text,
    description: Text.optional(),
    /** What each image shows, in the order of the images. */
    alt: z.array(Text).default([]),
    category: text.optional(),
    cents: cents.optional(),
    stock,
    variants: z
      .array(z.strictObject({ name: Text, cents: cents.optional(), stock }))
      .min(1)
      .optional(),
    enquiry: z.boolean().default(false),
    draft: z.boolean().default(false),
    /** true: the model that works for most photos. */
    cutout: z
      .union([
        z.boolean(),
        z.enum(["u2net", "isnet-general-use", "birefnet-general-lite"]),
      ])
      .default(true),
  })
  .superRefine((m, ctx) => {
    const issue = (message: string) =>
      ctx.addIssue({ code: "custom", message });
    const priced = m.cents !== undefined || m.variants !== undefined;
    if (m.enquiry && priced) issue("Use enquiry or a price, not both");
    if (m.stock !== undefined && m.variants) issue("Set stock on each variant");
    if (m.stock !== undefined && !priced) issue("stock needs a price");
    if (m.variants?.some((v) => (v.cents ?? m.cents) === undefined))
      issue("Set cents on the item or on each variant");
  });

export type Config = z.infer<typeof Config>;

// Below, `id` stays the same in all languages: the name in the first one.
export type Named = { id: string; name: string };
export type Shipping = Named & { cents: number; countries: string[] };
export type Variant = Named & { cents: number; stock?: number };
export type Item = {
  id: string;
  title: string;
  description: string;
  category?: string;
  enquiry: boolean;
  /** Empty: the item is not for sale. One unnamed variant: one price. */
  variants: Variant[];
  images: { file: string; alt: string }[];
};
export type Page = { id: string; title: string; html: string };
/** The site in one language. */
export type View = {
  lang: Lang;
  description: string;
  categories: Named[];
  shipping: Shipping[];
  links: (Named & { url: string })[];
  footer: string;
  items: Item[];
  pages: Page[];
};
export type Site = { dir: string; config: Config; views: View[] };

function parse<T extends z.ZodType>(schema: T, path: string): z.output<T> {
  if (!existsSync(path)) throw Error(`Missing ${path}`);
  let data: unknown;
  try {
    data = Bun.TOML.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw Error(`${path}: ${(error as Error).message}`);
  }
  const result = schema.safeParse(data);
  if (!result.success) throw Error(`${path}\n${z.prettifyError(result.error)}`);
  return result.data;
}

/** The slug folders in `path`, sorted. */
export function folders(path: string): string[] {
  if (!existsSync(path)) return [];
  return readdirSync(path, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("."))
    .map((d) => slug(d.name))
    .sort();
}

export function slug(name: string): string {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name))
    throw Error(
      `Invalid folder name "${name}". Use a-z, 0-9 and single hyphens.`,
    );
  return name;
}

export const loadConfig = (dir: string) => parse(Config, `${dir}/site.toml`);

/** The text in one language. `where` names the place for the error. */
function say(value: Text, lang: Lang, where: string): string {
  const result = typeof value === "string" ? value : value[lang];
  if (!result) throw Error(`${where} has no text for "${lang}"`);
  return result;
}

function named<T extends { name: Text }>(
  list: T[],
  lang: Lang,
  first: Lang,
  where: string,
): (T & Named)[] {
  const result = list.map((entry) => ({
    ...entry,
    id: say(entry.name, first, where),
    name: say(entry.name, lang, where),
  }));
  if (!unique(result.map((entry) => entry.id)))
    throw Error(`${where} has a duplicate name`);
  return result;
}

export function loadManifest(folder: string, { categories, langs }: Config) {
  const path = `${folder}/manifest.toml`;
  const manifest = parse(Manifest, path);
  const known = categories.map((c) => say(c, langs[0]!, "categories"));
  if (manifest.category && !known.includes(manifest.category))
    throw Error(`${path}: category "${manifest.category}" is not in site.toml`);
  return manifest;
}

// These are folders of the built site.
const reserved = [
  "api",
  "bag",
  "items",
  "health",
  "static",
  ...Object.keys(languages),
];

/** pages/<id>.<lang>.md. Files of a language that is off are left out. */
function loadPages(dir: string, langs: Lang[], lang: Lang): Page[] {
  if (!existsSync(`${dir}/pages`)) return [];
  const files = readdirSync(`${dir}/pages`).filter((f) => f.endsWith(".md"));
  const ids = new Set<string>();
  for (const file of files) {
    const [id, code, ...rest] = file.slice(0, -3).split(".");
    if (rest.length || !Lang.safeParse(code).success)
      throw Error(`pages/${file}: use a name like about.de.md`);
    if (reserved.includes(slug(id!)))
      throw Error(`pages/${file}: reserved name`);
    if (langs.includes(code as Lang)) ids.add(id!);
  }
  return [...ids].sort().map((id) => {
    const file = `pages/${id}.${lang}.md`;
    if (!existsSync(`${dir}/${file}`)) throw Error(`Missing ${file}`);
    const source = readFileSync(`${dir}/${file}`, "utf8");
    const title = /^# (.+)\n/.exec(source);
    // The text on the start page can stand without a title.
    if (!title && id !== "home")
      throw Error(`${file} must start with "# Title"`);
    return {
      id,
      title: title?.[1]!.trim() ?? "",
      html: Bun.markdown.html(source.slice(title?.[0].length ?? 0)),
    };
  });
}

/** Drafts are left out unless `drafts` is set (local preview). */
export function loadSite(dir: string, { drafts = false } = {}): Site {
  const config = loadConfig(dir);
  const { langs } = config;
  const first = langs[0]!;
  const sources = folders(`${dir}/items`).flatMap((id) => {
    const folder = `${dir}/items/${id}`;
    const manifest = loadManifest(folder, config);
    if (manifest.draft && !drafts) return [];
    const files = readdirSync(folder)
      .filter((file) => /^[\w-]+\.(webp|png|jpg|svg)$/.test(file))
      .sort();
    if (!files.length) throw Error(`No images in ${folder}`);
    if (manifest.alt.length > files.length)
      throw Error(`${folder}/manifest.toml: more alt texts than images`);
    if (manifest.alt.length < files.length)
      console.warn(
        `items/${id}: ${files.length - manifest.alt.length} image(s) without alt text`,
      );
    return [{ id, manifest, files }];
  });

  const views = langs.map((lang): View => {
    const items = sources.map(({ id, manifest: m, files }): Item => {
      const where = `items/${id}/manifest.toml`;
      const title = say(m.title, lang, where);
      const variants = m.variants
        ? named(m.variants, lang, first, where).map((v) => ({
            ...v,
            cents: (v.cents ?? m.cents)!,
          }))
        : m.cents === undefined
          ? []
          : [{ id: "", name: "", cents: m.cents, stock: m.stock }];
      return {
        id,
        title,
        description: m.description ? say(m.description, lang, where) : "",
        category: m.category,
        enquiry: m.enquiry,
        variants,
        images: files.map((file, i) => ({
          file,
          alt: m.alt[i]
            ? say(m.alt[i], lang, where)
            : `${title}, ${strings[lang].image} ${i + 1}`,
        })),
      };
    });
    return {
      lang,
      description: say(config.description, lang, "site.toml: description"),
      categories: named(
        config.categories.map((name) => ({ name })),
        lang,
        first,
        "site.toml: categories",
      ),
      links: named(config.links, lang, first, "site.toml: links"),
      footer: config.footer
        ? say(config.footer, lang, "site.toml: footer")
        : "",
      shipping: named(config.shipping, lang, first, "site.toml: shipping"),
      items,
      pages: loadPages(dir, langs, lang),
    };
  });
  return { dir, config, views };
}
