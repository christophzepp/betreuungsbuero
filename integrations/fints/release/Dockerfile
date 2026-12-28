# Context is the verified, staged server-first package, never the repository.
FROM eclipse-temurin:21-jre-jammy@sha256:c49679030e6d840bd2ec87f6f0fe4bef44f788db4b80128c2b09f71563aa1a7f AS jre
FROM node:24.18.0-bookworm-slim@sha256:6f7b03f7c2c8e2e784dcf9295400527b9b1270fd37b7e9a7285cf83b6951452d AS base
WORKDIR /opt/betreuungsbuero
FROM base AS dependencies
COPY runtime/ ./runtime/
WORKDIR /opt/betreuungsbuero/runtime
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
FROM base
COPY --from=jre /opt/java/openjdk /opt/java-21
COPY --from=dependencies /opt/betreuungsbuero/runtime ./runtime
COPY fints/ ./fints/
COPY LICENSE SHA256SUMS README.md Dockerfile compose.yaml check.mjs directory.mjs DIRECTORY.md ./
ENV NODE_ENV=production
WORKDIR /opt/betreuungsbuero/runtime
USER node
RUN node ../check.mjs
CMD ["node","ops/server-main.js","/run/private/installation.json"]
