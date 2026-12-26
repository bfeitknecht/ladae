# One image is one whole shop: chauf plus the site's texts and images.
# `just image SITE` passes the site folder as the build context "site".
# Only site.toml, pages/, items/ and style.css go in: no inbox, no secrets.
FROM oven/bun:1.4.5-alpine
RUN apk add --no-cache imagemagick imagemagick-webp imagemagick-jpeg
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production
COPY src ./src
COPY web ./web
COPY --from=site site.tom[l] style.cs[s] /site/
COPY --from=site page[s] /site/pages/
COPY --from=site items /site/items/
# `serve` writes the page at each start. The code stays root-owned.
RUN mkdir -p /data /site/public /site/.cache && chown -R bun:bun /data /site
ENV HOST=0.0.0.0 PORT=8080 DATA_DIR=/data
USER bun
VOLUME /data
EXPOSE 8080
ENTRYPOINT ["bun", "/app/src/cli.ts"]
CMD ["serve", "/site"]
