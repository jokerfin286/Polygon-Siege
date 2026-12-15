FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY index.html tsconfig.json vite.config.ts ./
COPY src/ src/
COPY public/ public/
RUN npm run typecheck && npm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/dist/ dist/
COPY package.json ./
COPY server/ server/
COPY src/account/progress.ts src/account/
COPY src/game/defs.ts src/game/meta.ts src/game/
CMD ["node", "server/start.mjs"]
