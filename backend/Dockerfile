# Stage 1: build the backend binary
FROM rust:1.83-bookworm AS builder
WORKDIR /app

COPY Cargo.toml Cargo.lock* ./
COPY migrations ./migrations
COPY src ./src
COPY tests ./tests

RUN cargo build --release --locked || cargo build --release

# Stage 2: small runtime image
FROM debian:bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=builder /app/target/release/skypilot-backend /usr/local/bin/skypilot-backend
COPY migrations ./migrations

EXPOSE 8080
ENV BIND_ADDR=0.0.0.0:8080
CMD ["skypilot-backend"]
