FROM node:25-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json .npmrc ./
COPY vendor ./vendor
COPY prisma ./prisma/
COPY prisma.config.ts ./

RUN npm ci --no-audit --no-fund

COPY . .

RUN npx prisma generate
RUN npm run build && touch RELEASE

FROM node:25-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

COPY package.json package-lock.json .npmrc ./
COPY vendor ./vendor
COPY prisma ./prisma/
COPY prisma.config.ts ./

RUN npm ci --omit=dev --no-audit --no-fund \
  && npm install --no-save --no-audit --no-fund tsx@4.23.1 \
  && npx prisma generate \
  && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/RELEASE ./RELEASE
COPY --from=builder /app/src/billing/plans.catalog.ts ./src/billing/plans.catalog.ts
COPY docker-entrypoint.sh ./
RUN sed -i 's/\r$//' docker-entrypoint.sh && chmod +x docker-entrypoint.sh

EXPOSE 3000

ENTRYPOINT ["./docker-entrypoint.sh"]
