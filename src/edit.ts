// The text editor of the preview: every page, one column per language.
// It writes pages/<id>.<lang>.md. It exists only on the machine of the author.
import {
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { Hono } from "hono";
import { html } from "hono/html";
import { prefix } from "./page";
import { loadConfig } from "./site";
import { languages } from "./strings";

const style = `
:root { color-scheme: light dark; }
body { margin: 1rem; font: 1rem/1.4 "Helvetica Neue", Arial, sans-serif; }
h1, h2 { font-size: 1.25rem; font-weight: normal; margin: 1.5rem 0 0; }
p { margin: 0.25rem 0 0.75rem; }
.row { display: grid; grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr)); gap: 1rem; }
label { display: block; }
textarea { box-sizing: border-box; width: 100%; height: 14rem; font: 0.95rem/1.4 monospace; }
iframe { width: 100%; height: 22rem; border: 1px solid; }
button { font: inherit; min-height: 2.75rem; padding: 0 1rem; }
`;

export function createEditor(dir: string) {
  const app = new Hono();
  const file = (id: string, lang: string) => `${dir}/pages/${id}.${lang}.md`;
  const ids = () => {
    const names = existsSync(`${dir}/pages`) ? readdirSync(`${dir}/pages`) : [];
    const all = names
      .filter((n) => n.endsWith(".md"))
      .map((n) => n.split(".")[0]!);
    return [...new Set(["home", ...all.sort()])];
  };

  app.get("/", (c) => {
    const { name, langs } = loadConfig(dir);
    return c.html(
      html`<!doctype html>
        <html lang="en">
          <head>
            <meta charset="utf-8" />
            <meta name="viewport" content="width=device-width" />
            <title>Texts, ${name}</title>
            <style>
              ${style}
            </style>
          </head>
          <body>
            <main>
              <h1>Texts of ${name}</h1>
              <p role="status">${c.req.query("message") ?? ""}</p>
              ${ids().map(
                (id) =>
                  html`<form method="post" id="${id}">
                    <h2>
                      ${id === "home" ? "home: the text above the pieces" : id}
                    </h2>
                    <p>
                      ${
                        id === "home"
                          ? "Start with “# Title” for a large title, or write only text. Empty in all languages: no text."
                          : "The first line is “# Title”."
                      }
                    </p>
                    <input type="hidden" name="id" value="${id}" />
                    <div class="row">
                      ${langs.map(
                        (lang) =>
                          html`<div>
                            <label
                              >${languages[lang]}
                              <textarea name="${lang}" lang="${lang}">
${existsSync(file(id, lang)) ? readFileSync(file(id, lang), "utf8") : ""}</textarea>
                            </label>
                            <iframe
                              loading="lazy"
                              title="Preview, ${languages[lang]}"
                              src="/${prefix(langs, lang)}${id === "home" ? "" : `${id}/`}"
                            ></iframe>
                          </div>`,
                      )}
                    </div>
                    <p><button>Save ${id}</button></p>
                  </form>`,
              )}
            </main>
          </body>
        </html>`,
    );
  });

  app.post("/", async (c) => {
    // Another website must not write files here.
    if (c.req.header("Sec-Fetch-Site") !== "same-origin")
      return c.text("Forbidden", 403);
    const form = await c.req.parseBody();
    const id = String(form.id);
    const { langs } = loadConfig(dir);
    const done = (message: string) =>
      c.redirect(`/edit?message=${encodeURIComponent(message)}#${id}`, 303);
    if (!ids().includes(id)) return done("No such page.");
    const texts = langs.map((lang) => ({
      path: file(id, lang),
      text: String(form[lang] ?? "")
        .replaceAll("\r\n", "\n")
        .trim(),
    }));
    const filled = texts.filter(({ text }) => text).length;
    if (id === "home" && !filled) {
      for (const { path } of texts) rmSync(path, { force: true });
      return done("Saved. The start page has no text now.");
    }
    if (filled < langs.length)
      return done(`Not saved: ${id} needs a text in every language.`);
    if (id !== "home" && texts.some(({ text }) => !/^# .+/.test(text)))
      return done(
        `Not saved: ${id} must start with “# Title” in every language.`,
      );
    for (const { path, text } of texts) writeFileSync(path, `${text}\n`);
    return done(`Saved ${id}.`);
  });
  return app;
}
