FROM node:26-alpine AS build

WORKDIR /app

RUN npm install --global pnpm@11.22.0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build && pnpm prune --prod


FROM node:26-alpine

WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/drizzle ./drizzle
COPY package.json ./

# Default folder for the copies; a named volume mounted here inherits the node user's ownership.
RUN mkdir -p /copies && chown node:node /copies
ENV SERVER_COPIES_DIR=/copies

USER node
EXPOSE 8095

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -qO- http://127.0.0.1:8095/health || exit 1

CMD ["node", "dist/server/main.js"]
