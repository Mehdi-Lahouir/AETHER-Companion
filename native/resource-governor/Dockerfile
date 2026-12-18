FROM rust:1-slim-bookworm AS build
WORKDIR /src
RUN rustup component add rustfmt
COPY main.rs .
RUN rustfmt --check main.rs && rustc -D warnings --test main.rs -o tests && ./tests && rustc -D warnings -O main.rs
FROM debian:bookworm-slim
COPY --from=build /src/main /governor
USER 65534
CMD ["/governor"]
