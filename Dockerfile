# syntax=docker/dockerfile:1

# ---------------------------------------------------------------
# Stage 1 — install dependencies (cached until package*.json change)
# ---------------------------------------------------------------
FROM node:22-alpine AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# ---------------------------------------------------------------
# Stage 2 — build
#
# The Docker image is environment-agnostic (build once, run anywhere).
# Supabase URL and anon key are injected at request runtime from the
# container stack environment (see RootLayout + src/lib/supabase/client.ts),
# so NO Supabase credentials are baked into the image.
# ---------------------------------------------------------------
FROM node:22-alpine AS builder
RUN apk add --no-cache libc6-compat
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_APP_LOCALE=pt
ARG NEXT_PUBLIC_BRAND_NAME="Wootech CRM"
ARG NEXT_PUBLIC_BRAND_SHORT="Wootech"
ARG NEXT_PUBLIC_BRAND_ORG="Wootech"
ARG NEXT_PUBLIC_BRAND_URL="https://wootech.com.br"
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_PUBLIC_APP_LOCALE=$NEXT_PUBLIC_APP_LOCALE \
    NEXT_PUBLIC_BRAND_NAME=$NEXT_PUBLIC_BRAND_NAME \
    NEXT_PUBLIC_BRAND_SHORT=$NEXT_PUBLIC_BRAND_SHORT \
    NEXT_PUBLIC_BRAND_ORG=$NEXT_PUBLIC_BRAND_ORG \
    NEXT_PUBLIC_BRAND_URL=$NEXT_PUBLIC_BRAND_URL \
    NEXT_TELEMETRY_DISABLED=1

RUN npm run build

# ---------------------------------------------------------------
# Stage 3 — minimal runtime (standalone output)
# ---------------------------------------------------------------
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN addgroup -S nextjs && adduser -S nextjs -G nextjs

COPY --from=builder --chown=nextjs:nextjs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nextjs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nextjs /app/public ./public
COPY --from=builder --chown=nextjs:nextjs /app/supabase/migrations ./supabase/migrations

USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
