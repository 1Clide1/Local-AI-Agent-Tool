# Local AI Agent for servers. Start it with: docker compose up -d --build
# The steps are in docs/SERVER.md. Models, chats and settings live in volumes, not in this image.
FROM node:22-trixie-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-trixie-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates git libgomp1 libvulkan1 \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# The files of the app belong to root, so that neither the app nor its agents can change them.
COPY --from=build /app/package.json /app/CHANGELOG.md ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/public ./public
RUN mkdir -p .harness models vendor creations /projects && chown node:node .harness models vendor creations /projects
ENV NODE_ENV=production NO_OPEN=1 LOAD_MODEL=1
USER node
# There is no port to open: the app only listens inside, and Tailscale brings it to your devices.
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4317/api/login',{headers:{'x-harness':'1'}}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "dist/server/index.js"]
