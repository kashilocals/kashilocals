# Kashi Locals: production image (website, /admin and /vendor in one server).
# Build:  docker build -t kashi-local .
# Run:    docker run -p 3000:3000 -e DATABASE_URL=postgres://... -e OTP_SENDER=... kashi-local
# On start it applies any new database migrations, then serves on port 3000.

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S app && adduser -S app -G app
# npm run build also copies public/, .next/static, db/ and the two setup scripts into .next/standalone.
COPY --from=build --chown=app:app /app/.next/standalone ./
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
# exec: the server replaces the shell, so `docker stop` reaches it and it shuts down cleanly.
CMD ["sh", "-c", "node scripts/migrate.mjs && exec node server.js"]
