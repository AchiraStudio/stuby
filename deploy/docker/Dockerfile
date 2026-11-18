# Stuby server image (plan H-10): web UI + Rust server in one small, non-root runtime image.
#
#   docker build -f deploy/docker/Dockerfile -t stuby .
#
# Build args:
#   FAST_BUILD=1 (default) turns LTO off so the image builds quickly on small machines.
#                Set FAST_BUILD=0 to use the release profile from Cargo.toml (thin LTO).

# ---- 1. web UI -------------------------------------------------------------------------------
FROM node:22-bookworm-slim AS web
WORKDIR /repo
ENV NODE_OPTIONS=--max-old-space-size=2048
COPY app/package.json app/package-lock.json ./app/
RUN npm --prefix app ci --no-audit --no-fund
COPY app ./app
# `build:standalone`, not `build`: the server serves this bundle from its own origin.
RUN npm --prefix app run build:standalone

# ---- 2. server binary ------------------------------------------------------------------------
FROM rust:1.96.0-slim-bookworm AS build
ARG FAST_BUILD=1
WORKDIR /src
ENV RUSTUP_TOOLCHAIN=1.96.0
COPY Cargo.toml Cargo.lock rust-toolchain.toml clippy.toml ./
COPY crates ./crates
RUN if [ "$FAST_BUILD" = "1" ]; then export CARGO_PROFILE_RELEASE_LTO=off CARGO_PROFILE_RELEASE_CODEGEN_UNITS=8; fi; \
    cargo build --release --locked -p stuby-server \
    && mkdir -p /out && cp target/release/stuby-server /out/stuby-server

# ---- 3. runtime ------------------------------------------------------------------------------
FROM debian:bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl tini \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --home-dir /var/lib/stuby --shell /usr/sbin/nologin stuby \
    && mkdir -p /var/lib/stuby/files /app/web \
    && chown -R stuby:stuby /var/lib/stuby
COPY --from=build /out/stuby-server /usr/local/bin/stuby-server
COPY --from=web /repo/app/dist /app/web
USER stuby
WORKDIR /var/lib/stuby
ENV HOST=0.0.0.0 PORT=8080 STATIC_DIR=/app/web FILES_DIR=/var/lib/stuby/files
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8080/api/v1/health || exit 1
ENTRYPOINT ["tini", "--", "stuby-server"]
