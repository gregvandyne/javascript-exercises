# Oomba Academy: Node 22 + SQLite on a persistent disk.
ARG NODE_IMAGE=node:22-bookworm-slim
# Litestream (optional continuous backup of the database to S3 or Azure Blob). Pinned by version and digest; only its
# binary is copied.
ARG LITESTREAM_IMAGE=litestream/litestream:0.5.17@sha256:4b02b9859a6b6b4087d8b8944e15f7e984bd7957cba322bbeee38b0e27b9656a

FROM ${LITESTREAM_IMAGE} AS litestream

FROM ${NODE_IMAGE} AS deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# The reading fluency tool's speech runtime and model (docs/decisions.md "Reading fluency (2 Dec 2026)"): fetched here, every
# file checked against the checksums pinned in deploy/asr-assets.json, and served from our own origin (/vendor/asr/), so the
# browser never fetches them from a CDN or Hugging Face. About 55 MB. A failure leaves them out with a warning and the build
# goes on (the tool then says the speech model is not installed); ASR_STRICT=1 makes it fail the build instead.
FROM ${NODE_IMAGE} AS asr
ARG ASR_STRICT=0
WORKDIR /asr
COPY deploy/asr-assets.json ./
COPY scripts/fetch-asr-assets.js ./fetch-asr-assets.mjs
RUN mkdir -p out && node fetch-asr-assets.mjs --lock asr-assets.json --out out $( [ "$ASR_STRICT" = "1" ] && echo --strict )

FROM ${NODE_IMAGE}
ENV NODE_ENV=production PORT=3000 BRB_DATA_DIR=/data PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
# tini (PID 1: passes signals on, reaps zombies) and headless Chromium (plus its fonts, emoji included) for game
# screenshots: cover pictures and the Builder's playtests (in the app on Render, in the worker container elsewhere).
# ffmpeg (with libass) and the CJK fallback font: the Story Builder voices its lines and assembles each video here when
# the scenes are rendered elsewhere (docs/story-builder.md; it is off unless STORY_BUILDER=1).
# LibreOffice (Impress and Writer, no Java) and the fonts PowerPoint decks use most (Carlito and Caladea draw Calibri and
# Cambria at the same size, Liberation Arial and Times): a deck dropped on the Hub becomes a PDF here
# (server/services/office-pdf.js, docs/decisions.md "Hub: PowerPoint slides open (4 Dec 2026)"). About 450 MB.
RUN apt-get update && apt-get install -y --no-install-recommends tini ffmpeg fonts-noto-cjk \
  libreoffice-impress libreoffice-writer fonts-crosextra-carlito fonts-crosextra-caladea fonts-liberation2 fonts-dejavu-core \
  && node node_modules/playwright-core/cli.js install --with-deps --only-shell chromium \
  && rm -rf /var/lib/apt/lists/* /tmp/*
COPY --from=litestream /usr/local/bin/litestream /usr/local/bin/litestream
COPY deploy/litestream.yml /etc/litestream.yml
COPY package.json ./
COPY server ./server
# public/ includes vendor/three/ (the pinned Three.js): the app serves it to players, and the screenshot worker, the
# same image started as `node server/shots-worker.js`, answers 3D games' requests for it from these files.
COPY public ./public
COPY --from=asr /asr/out ./public/vendor/asr
COPY scripts ./scripts
COPY seed-games ./seed-games
COPY seed-lessons ./seed-lessons
# The Oomba Kit preview scenes (/kit, server/routes/kit.js reads kit/demo/*.html at run time).
COPY kit/demo ./kit/demo
COPY kit/src ./kit/src
COPY kit/packs ./kit/packs
# Arithmetic Lab's own problem generator and checks (pure TypeScript, loaded by Node as it is): the Oomba chat changes a
# teacher's saved activity with them (server/services/arithmetic-lab-edit.js), as the game's editor does.
COPY tools/box-by-box/src/lib ./tools/box-by-box/src/lib
COPY tools/box-by-box/src/i18n ./tools/box-by-box/src/i18n
# Kit 2's lock: server/services/vendor.js reads it at start for the pinned import map, Phaser tag and theme versions.
COPY kit2/SHIPPED.json ./kit2/SHIPPED.json
# The 2D art lock: server/services/art2d.js reads it at start for the pinned Oomba2D and pack tags; without it the
# server refuses to start.
COPY kit2/ART2D.json ./kit2/ART2D.json
# The figure libraries' lock: server/services/figlibs.js reads it at start for the pinned JSXGraph, SmilesDrawer and
# Oomba Figures tags; without it the server refuses to start.
COPY figures/SHIPPED.json ./figures/SHIPPED.json
# The Science and Math Lab registry: server/learn.js and the chat read labkit/registry.js, labkit/activities.json and each
# labkit/activities/<slug>/activity.json at start (the built pages are in seed-games/); without them the server refuses
# to start.
COPY labkit/registry.js ./labkit/registry.js
COPY labkit/activities.json ./labkit/activities.json
COPY labkit/activities ./labkit/activities
RUN chmod 0755 scripts/entrypoint.sh && mkdir -p /data && chown node:node /data
EXPOSE 3000
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# The entrypoint fixes the data folder's owner if needed (a mounted disk can arrive owned by root), drops to the
# unprivileged "node" user, seeds (idempotent: the admin and the launch games exist after every boot) and starts the
# server, under Litestream when LITESTREAM_REPLICA_URL is set. See scripts/entrypoint.sh.
# tini is started by the entrypoint as the "node" user (see the top of scripts/entrypoint.sh).
ENTRYPOINT ["/app/scripts/entrypoint.sh"]
