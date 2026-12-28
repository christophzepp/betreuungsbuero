ARG NODE_IMAGE=node:24.18.0-bookworm
FROM ${NODE_IMAGE} AS node
FROM postgres:18.4-bookworm
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s /usr/local/lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
 && ln -s /usr/local/lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
 && apt-get update && apt-get install -y --no-install-recommends git python3 ca-certificates \
 && npm install --global npm@11.16.0 --ignore-scripts --no-audit --no-fund \
 && useradd --create-home --uid 1000 runner
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/playwright
RUN npm exec --yes --package=@playwright/test@1.63.0 -- playwright install --with-deps chromium webkit
ENV BACKUP_PG_BIN=/usr/lib/postgresql/18/bin
USER runner
WORKDIR /work
ENTRYPOINT []
