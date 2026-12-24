# OpenCrew self-hosted server
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json* ./
COPY packages ./packages
COPY apps ./apps
COPY tsconfig.base.json ./
RUN npm install --no-audit --no-fund
RUN npm run build --workspace apps/web

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
ENV OPENCREW_HOST=0.0.0.0
ENV OPENCREW_PORT=4777
ENV OPENCREW_DATA_DIR=/data
COPY --from=build /app /app
RUN mkdir -p /data && chown node:node /data
VOLUME ["/data"]
USER node
EXPOSE 4777
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:4777/api/auth/status').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--import", "tsx", "apps/server/src/index.ts"]
