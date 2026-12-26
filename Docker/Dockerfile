# syntax=docker/dockerfile:1

# ---------- Build (Rust / Axum) ----------
FROM rust:1-bookworm AS builder
WORKDIR /app

COPY Cargo.toml Cargo.lock build.rs VERSION ./
COPY src ./src
RUN cargo build --release --locked

# ---------- Runtime mínimo ----------
FROM debian:bookworm-slim AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates tzdata curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --create-home --uid 10001 playmax

WORKDIR /app
COPY --from=builder /app/target/release/playmax-roku-api /usr/local/bin/playmax-roku-api
COPY public ./public
RUN mkdir -p /app/data && chown -R playmax:playmax /app
USER playmax

ENV PORT=3081 \
    RUST_LOG=playmax_roku_api=info,tower_http=info

# Porta apenas interna (sem publish no host); Traefik/Dokploy/Tunnel acessam pela rede Docker.
EXPOSE 3081

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -fsS "http://127.0.0.1:${PORT:-3081}/health" >/dev/null || exit 1

CMD ["playmax-roku-api"]
