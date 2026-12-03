# Scanning gateway image (decision P9-22): ClamAV daemon plus the HTTPS-fronted gateway.
# Build from the repository root:  docker build -f packages/scanner/Dockerfile -t scanner .
# Run locally:  docker run -e SCANNER_TOKEN=<32+ random characters> -p 10000:10000 scanner
# Not deployed anywhere. Hosting it (for example a Render Docker service with at least 2 GB RAM)
# needs the founder's spending approval.
FROM node:22-alpine AS build
WORKDIR /src/packages/scanner
COPY tsconfig.base.json /src/
COPY packages/scanner/package.json packages/scanner/tsconfig.json packages/scanner/tsconfig.build.json ./
COPY packages/scanner/src ./src
RUN npm install --no-save --no-audit --no-fund typescript@5.9.3 @types/node@22.20.7 \
  && npx tsc -p tsconfig.build.json

FROM clamav/clamav:1.4
# Node from the build stage (both images are musl-based; the ClamAV image has libstdc++).
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=build /src/packages/scanner/dist /app
COPY packages/scanner/start.sh /start.sh
# ConcurrentDatabaseReload=no: measured 2026-12-03, a default (concurrent) signature reload briefly
# holds two copies of the database (peak 2.06 GiB, above a 2 GB instance); a blocking reload stays at
# about 1.03 GiB and pauses scans for about 12 seconds, well inside the 30-second scan timeout.
ENV CLAMD_URL=tcp://127.0.0.1:3310 \
    CLAMD_CONF_TCPAddr=127.0.0.1 \
    CLAMD_CONF_ConcurrentDatabaseReload=no \
    CLAMD_CONF_StreamMaxLength=25M \
    PORT=10000
EXPOSE 10000
HEALTHCHECK --interval=60s --timeout=10s --start-period=300s \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/healthz" || exit 1
ENTRYPOINT ["/start.sh"]
