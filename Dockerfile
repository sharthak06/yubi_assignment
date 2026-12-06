# Multi-stage build. Targets:
#   evaluate (default, last stage): typecheck + tests + CLI batch + benchmark. Needs devDependencies.
#   runtime: slim API + UI server with production dependencies only.
#     docker build --target runtime -t bond-engine:runtime . && docker run --rm -p 3000:3000 bond-engine:runtime

# node:24.12.0-bookworm-slim, pinned by digest so every build uses the same base.
ARG NODE_IMAGE=node:24.12.0-bookworm-slim@sha256:7326fb2dbdce998edd72140946851be64ef4a643e8715e138ca467e8e9d92c99

FROM ${NODE_IMAGE} AS base
WORKDIR /app
RUN chown node:node /app
USER node

# All dependencies, for typecheck, tests, the Vite build and the benchmark.
FROM base AS deps
COPY --chown=node:node package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund

# Runtime dependencies only: fastify, @fastify/static, decimal.js, zod.
FROM base AS prod-deps
COPY --chown=node:node package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --no-audit --no-fund

# Full source plus the built web UI (dist/frontend).
FROM deps AS build
COPY --chown=node:node . .
RUN npm run build:web

# Starts from the plain image, not base, so /app and everything in it stay root-owned:
# the node user can read but not write, and the server never needs to write.
FROM ${NODE_IMAGE} AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY --chown=root:root package.json ./
COPY --chown=root:root --from=prod-deps /app/node_modules ./node_modules
COPY --chown=root:root src/backend ./src/backend
COPY --chown=root:root data ./data
COPY --chown=root:root --from=build /app/dist/frontend ./dist/frontend
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "src/backend/server.ts"]

# Default target: the grader's one command (docker build -t bond-engine . && docker run --rm bond-engine).
FROM build AS evaluate
EXPOSE 3000
CMD ["npm", "run", "evaluate"]
