FROM node:22.20.0-bookworm-slim AS build
RUN npm install --global pnpm@12.4.2
ENV HUSKY=0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY backend/package.json backend/
COPY frontend frontend
RUN pnpm install --frozen-lockfile --filter frontend \
    && pnpm --filter frontend build

FROM nginxinc/nginx-unprivileged:1.30.6-alpine-slim
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist/frontend/browser /usr/share/nginx/html
