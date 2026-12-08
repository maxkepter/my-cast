# ==========================================
# Stage 1: Build source code
# ==========================================
FROM node:22-slim AS builder

WORKDIR /app

COPY package*.json ./

RUN npm ci

COPY . .

RUN npm run build

# ==========================================
# Stage 2: Cài production dependencies
# ==========================================
FROM node:22-slim AS prod-deps

WORKDIR /app

COPY package*.json ./

RUN npm ci --omit=dev && npm cache clean --force

# ==========================================
# Stage 3: Runtime image cuối cùng
# ==========================================
FROM node:22-slim

WORKDIR /app

ENV NODE_ENV=production

COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY package*.json ./

USER node

EXPOSE 3000

CMD ["node", "dist/main.js"]
