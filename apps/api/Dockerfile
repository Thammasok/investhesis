# syntax=docker/dockerfile:1
# Investhesis API image. Build from the repo root:
#   docker build -f apps/api/Dockerfile -t investhesis-api .
#
# The workspace layout is kept in the image on purpose: `@investhesis/domain` ships TypeScript
# source (`exports: ./src/index.ts`) and Node strips types only outside node_modules, so the
# package must stay reachable through pnpm's workspace symlink (packages/domain), not copied into
# node_modules (which `pnpm deploy` would do).

ARG NODE_VERSION=26.14.0

FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN npm install -g pnpm@12.5.1 && npm cache clean --force
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY packages/domain/package.json packages/domain/

FROM base AS build
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter @investhesis/api...
COPY packages/domain/src packages/domain/src
COPY apps/api/tsconfig.json apps/api/tsconfig.build.json apps/api/
COPY apps/api/src apps/api/src
RUN pnpm --filter @investhesis/api build

FROM base AS prod-deps
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --prod --filter @investhesis/api...

FROM node:${NODE_VERSION}-bookworm-slim AS runtime
ENV NODE_ENV=production PORT=3000
WORKDIR /app
COPY --from=prod-deps --chown=root:root /repo/package.json ./
COPY --from=prod-deps --chown=root:root /repo/node_modules ./node_modules
COPY --from=prod-deps --chown=root:root /repo/packages/domain/package.json packages/domain/
COPY --from=prod-deps --chown=root:root /repo/packages/domain/node_modules packages/domain/node_modules
COPY --from=build --chown=root:root /repo/packages/domain/src packages/domain/src
COPY --from=prod-deps --chown=root:root /repo/apps/api/package.json apps/api/
COPY --from=prod-deps --chown=root:root /repo/apps/api/node_modules apps/api/node_modules
COPY --from=build --chown=root:root /repo/apps/api/dist apps/api/dist
# Files stay owned by root and read-only to the process.
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "apps/api/dist/main.js"]
