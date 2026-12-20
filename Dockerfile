# ---- Build ----
FROM node:20-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci
COPY . .
# Placeholders, so the build needs no real secrets.
RUN DATABASE_URL="postgresql://postgres:postgres@localhost:5432/cravely" NEXTAUTH_SECRET="build-time-placeholder" npm run build

# ---- Run ----
FROM node:20-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# The database is brought up to date first, then the app starts.
CMD ["sh", "-c", "node scripts/check-env.mjs && npx prisma migrate deploy && exec node node_modules/next/dist/bin/next start -p $PORT"]
