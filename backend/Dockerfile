FROM node:22.20.0-bookworm-slim AS base
RUN apt-get update \
    && apt-get install --yes --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS setup
RUN npm install --global pnpm@12.4.2
ENV HUSKY=0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY frontend/package.json frontend/
COPY backend backend
RUN pnpm install --frozen-lockfile --filter backend \
    && pnpm --filter backend build
ENV pnpm_config_verify_deps_before_run=false
USER node
CMD ["pnpm", "db:setup"]

FROM setup AS production-dependencies
USER root
RUN mv node_modules/.pnpm/@prisma+client@*/node_modules/.prisma /tmp/ \
    && rm -rf node_modules backend/node_modules \
    && pnpm install --prod --frozen-lockfile --ignore-scripts --filter backend \
    && mv /tmp/.prisma node_modules/.pnpm/@prisma+client@*/node_modules/

FROM base AS api
ENV NODE_ENV=production
COPY --from=production-dependencies /app/node_modules node_modules
COPY --from=production-dependencies /app/backend/node_modules backend/node_modules
COPY --from=setup /app/backend/package.json backend/
COPY --from=setup /app/backend/dist backend/dist
USER node
CMD ["node", "backend/dist/main.js"]
