# 1) deps: install the packages
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json prisma.config.ts ./
# npm ci also runs "prisma generate" (postinstall), which needs the schema
COPY prisma ./prisma
RUN npm ci

# 2) builder: build the app (docker-compose also uses this stage to run the migrations)
FROM node:24-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate
# The login library won't build without its settings. These are placeholders for this one command;
# the real values are read from .env when the container starts.
RUN KINDE_ISSUER_URL=https://placeholder.invalid \
    KINDE_CLIENT_ID=placeholder \
    KINDE_CLIENT_SECRET=placeholder \
    KINDE_SITE_URL=http://localhost:3000 \
    KINDE_POST_LOGIN_REDIRECT_URL=http://localhost:3000/api/auth/success \
    KINDE_POST_LOGOUT_REDIRECT_URL=http://localhost:3000 \
    npm run build

# 3) runner: only what's needed to run
FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static

EXPOSE 3000
CMD ["node", "server.js"]
