FROM node:22-alpine AS base

FROM base AS deps
WORKDIR /app

RUN apk add --no-cache libc6-compat

COPY package.json package-lock.json* ./
RUN npm ci

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1

# These end up in the page, so they are set at build time. Never add keys here.
ARG NEXT_PUBLIC_DEPLOYMENT_MODE
ARG NEXT_PUBLIC_OLLAMA_URL
ARG NEXT_PUBLIC_DOCLING_URL
ARG NEXT_PUBLIC_CHROMA_URL
ARG NEXT_PUBLIC_FAISS_URL
ARG NEXT_PUBLIC_VLLM_URL
ARG NEXT_PUBLIC_VLLM_AUDIO_URL
ARG NEXT_PUBLIC_VLLM_EMBEDDINGS_URL
ARG NEXT_PUBLIC_CHROMA_TENANT
ARG NEXT_PUBLIC_CHROMA_DATABASE

RUN npm run build

FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public

RUN mkdir .next
RUN chown nextjs:nodejs .next

COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 7432

ENV PORT=7432
ENV HOSTNAME="0.0.0.0"

CMD ["node", "server.js"]
