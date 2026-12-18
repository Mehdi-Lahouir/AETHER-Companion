# First milestone decisions

## 001 Modular monolith
FastAPI owns application policy and serves the compiled Angular app on one loopback port. Keep domain modules under apps/api until reuse warrants packages. No empty future services.

## 002 Process boundaries
Rust in native/resource-governor samples Linux metrics independently. Python reads its private HTTP status with a short timeout. Missing metrics block inference. No Docker socket, host mounts or privileged containers.

## 003 Model runtime
An async provider contract yields text. Ollama runs privately with one loaded model and one generation. Explicit provisioning is the only model download path. Stream errors terminate the response visibly.

## 004 Governor
Sample /proc in Docker Desktop's Linux VM. Require available memory above a configured floor and CPU below threshold before admission. This cannot guarantee host or GPU limits. One API worker accepts one request at a time.

## 005 Storage
Use only a named model volume for this slice. Introduce PostgreSQL and migrations with durable conversations, pgvector with memory. Avoid an idle database and credentials before there are records.

## 006 Privacy
Keep messages in tab memory until reset or reload. No prompt logging, telemetry or automatic memory. Future memories need provenance, approval for sensitive data and verified removal of derived records.

## 007 Tools
No action endpoints. Treat model text as plain untrusted text. Future tools require schemas, execution-time allowlists, sensitive action previews and authorization. Review sandbox isolation before adding code execution.
