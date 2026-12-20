FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY index.html vite.config.ts tsconfig.json ./
COPY src/ src/
COPY public/ public/
RUN sed -i "s@/src/main.tsx@/src/coop-preview-main.tsx@" index.html
RUN npm run build
FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/dist/index.html dist/index.html
COPY server/ server/
COPY preview-server.mjs ./
USER node
CMD ["node", "preview-server.mjs"]
