# One shop: pages, API and admin page. The image has no products and no
# secrets: it fetches the published site with git. See docs/manual.md.
# The packages are plain JavaScript, so they need no emulator for arm64.
FROM --platform=$BUILDPLATFORM oven/bun:1.4.5-alpine AS packages
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

FROM oven/bun:1.4.5-alpine
RUN apk add --no-cache git
WORKDIR /app
COPY --from=packages /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
# The code stays root-owned. The runtime user writes only to /data.
RUN mkdir /data && chown bun:bun /data
ENV HOST=0.0.0.0 PORT=8080 DATA_DIR=/data
USER bun
VOLUME /data
# 8080: the pages. 8081: the API. 8082: the admin page, only behind a login.
EXPOSE 8080 8081 8082
ENTRYPOINT ["bun", "/app/src/serve.ts"]
