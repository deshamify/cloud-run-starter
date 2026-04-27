# syntax=docker/dockerfile:1.7

# ---- Stage 1: build ---------------------------------------------------------
FROM node:22-bookworm-slim AS builder

WORKDIR /app

ENV YARN_ENABLE_GLOBAL_CACHE=false \
    NODE_ENV=development

RUN corepack enable

COPY package.json yarn.lock .yarnrc.yml ./

RUN yarn install --immutable

COPY tsconfig.json ./
COPY src ./src

RUN yarn build

# ---- Stage 2: runtime -------------------------------------------------------
FROM node:22-bookworm-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production

RUN corepack enable

COPY package.json yarn.lock .yarnrc.yml ./

RUN yarn workspaces focus --all --production

COPY --from=builder /app/dist ./dist

USER node

EXPOSE 8080

CMD ["node", "dist/index.js"]
