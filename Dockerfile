# syntax=docker/dockerfile:1
#
# MediReach production image, for Cloud Run behind Firebase Hosting.
#
# Three stages so the shipped layer carries neither the build toolchain nor the
# dev dependencies: deps installs, builder compiles, runner holds only the
# standalone output. Built remotely by Cloud Build, so no local Docker needed.

# -----------------------------------------------------------------------------
# 1. Dependencies
# -----------------------------------------------------------------------------
FROM node:22-alpine AS deps

# sharp and the SWC binaries are glibc-linked; this shim lets them load on musl.
RUN apk add --no-cache libc6-compat
WORKDIR /app

# Copied on their own so this layer is only rebuilt when the lockfile moves,
# not on every source edit.
COPY package.json package-lock.json ./
RUN npm ci

# -----------------------------------------------------------------------------
# 2. Build
# -----------------------------------------------------------------------------
FROM node:22-alpine AS builder

RUN apk add --no-cache libc6-compat
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# NEXT_PUBLIC_* values are inlined into the browser bundle by `next build`, so
# they must be present at BUILD time, not merely set on the running service.
# They arrive in .env.production, which scripts/deploy-firebase.mjs generates
# from .env.local and Next loads automatically. That file holds public values
# only -- each is readable in the shipped JavaScript however it gets there.
#
# Real secrets (SUPABASE_SERVICE_ROLE_KEY and the rest) are deliberately absent
# from this stage: .dockerignore keeps .env.local out of the build context, and
# they are injected as Cloud Run environment variables at run time, so they
# never come to rest in a published image layer.

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production

RUN npm run build

# -----------------------------------------------------------------------------
# 3. Runtime
# -----------------------------------------------------------------------------
FROM node:22-alpine AS runner

RUN apk add --no-cache libc6-compat
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
# Cloud Run sends traffic to $PORT and requires a listener on all interfaces.
ENV PORT=8080
ENV HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 nodejs \
 && adduser  --system --uid 1001 --ingroup nodejs nextjs

# The standalone bundle excludes `public` and `.next/static` on the assumption a
# CDN serves them. Firebase Hosting does serve `public`, but the container still
# needs both: Hosting only fronts one of them, and a direct Cloud Run request
# must not 404.
COPY --from=builder --chown=nextjs:nodejs /app/public       ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 8080

CMD ["node", "server.js"]
