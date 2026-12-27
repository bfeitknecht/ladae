# The backend of a shop. It has no products and no secrets: it reads the
# catalogue from SITE_URL. All shops use this image. See docs/manual.md.
FROM oven/bun:1.4.5-alpine
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production
COPY src ./src
# The code stays root-owned. The runtime user writes only to /data.
RUN mkdir /data && chown bun:bun /data
ENV HOST=0.0.0.0 PORT=8080 DATA_DIR=/data
USER bun
VOLUME /data
# 8080: the public API. 8081: the admin page, only behind a login.
EXPOSE 8080 8081
ENTRYPOINT ["bun", "/app/src/serve.ts"]
