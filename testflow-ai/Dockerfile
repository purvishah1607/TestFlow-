# Production image. Build needs devDependencies (TypeScript, Tailwind, ESLint, etc.).
FROM node:20-slim

RUN apt-get update -y && apt-get install -y openssl ca-certificates && rm -rf /var/lib/apt/lists/*

RUN npx playwright install-deps
RUN npx playwright install chromium

WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci

COPY . .
RUN mkdir -p /data
ENV DATABASE_URL="file:/data/testflow.db"

# Runtime: set NEXTAUTH_SECRET, NEXTAUTH_URL (and other vars from .env.example) via `-e` or compose `environment`.
RUN npm run build

EXPOSE 3000

# No prisma/migrations in this repo — sync schema at boot (same as local `npm run db:push`).
CMD ["sh", "-c", "npx prisma db push && npm start"]
