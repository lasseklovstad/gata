FROM node:24-bookworm-slim AS base

LABEL fly_launch_runtime="Remix"
# pnpm 11 ships as a native binary that needs libatomic, which the slim image lacks
RUN apt-get update && apt-get install -y --no-install-recommends libatomic1 && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm

# Remix app lives here
WORKDIR /app

# Set production environment
ENV NODE_ENV=production
ENV APP_DATABASE_URL=/data/sqlite.db
ENV IMAGE_DIR=/data/images
ARG COMMIT_SHA
ENV COMMIT_SHA=$COMMIT_SHA

FROM base AS production-deps
WORKDIR /app
ADD package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm i --prod --frozen-lockfile


# Throw-away build stage to reduce size of final image
FROM base as build
ADD package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm i --frozen-lockfile
# Copy application code
COPY --link . .
# Ensure the package list is updated, then install ca-certificates (Required for uploading sentry source maps)
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates
# Mount the secret and set it as an environment variable and run the build
RUN --mount=type=secret,id=SENTRY_AUTH_TOKEN \
  export SENTRY_AUTH_TOKEN=$(cat /run/secrets/SENTRY_AUTH_TOKEN) && \
  pnpm build


# Final stage for app image
FROM base

# Copy built application
COPY --from=build /app/build /app/build
COPY --from=production-deps /app/node_modules /app/node_modules
COPY --from=build /app/package.json /app/package.json
COPY --from=build /app/instrument.server.mjs /app/instrument.server.mjs
COPY --from=build /app/server.mjs /app/server.mjs
COPY --from=build /app/migrations /app/migrations

RUN mkdir /data
# Start the server by default, this can be overwritten at runtime.
# Invoke node directly instead of `pnpm run start`: pnpm verifies deps before
# running a script and, because node_modules here is a --prod-only install,
# it would trigger a full reinstall (incl. devDependencies) at boot and the
# server would never bind to 3000.
EXPOSE 3000
CMD [ "node", "--import", "./instrument.server.mjs", "./server.mjs" ]