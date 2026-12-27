// What the backend knows about a shop: catalogue.json in the built site. So the
// image has no products.
import { z } from "zod";
import type { Site } from "./site";
import { type Lang, languages } from "./strings";

const Named = z.object({ id: z.string(), name: z.string() });
const cents = z.int().nonnegative();
const Schema = z.object({
  version: z.string(),
  name: z.string(),
  email: z.email(),
  /** The first language is at the root of the site. */
  views: z
    .array(
      z.object({
        lang: z.enum(Object.keys(languages) as [Lang, ...Lang[]]),
        shipping: z.array(
          Named.extend({ cents, countries: z.array(z.string()) }),
        ),
        items: z.array(
          z.object({
            id: z.string(),
            title: z.string(),
            variants: z.array(
              Named.extend({
                cents: cents.positive(),
                stock: cents.optional(),
              }),
            ),
          }),
        ),
      }),
    )
    .min(1),
});
export type Catalogue = z.infer<typeof Schema>;

export function catalogue({ config, views }: Site): Catalogue {
  const content = {
    name: config.name,
    email: config.email,
    views: views.map(({ lang, shipping, items }) => ({
      lang,
      shipping,
      items: items
        .filter((item) => item.variants.length)
        .map(({ id, title, variants }) => ({ id, title, variants })),
    })),
  };
  const version = Bun.hash(JSON.stringify(content)).toString(16);
  return Schema.parse({ version, ...content });
}

export const parseCatalogue = (json: string): Catalogue =>
  Schema.parse(JSON.parse(json));
