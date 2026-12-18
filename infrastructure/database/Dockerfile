FROM pgvector/pgvector:pg16
COPY init.sql /docker-entrypoint-initdb.d/
ENV POSTGRES_INITDB_ARGS="--auth-local=peer --auth-host=scram-sha-256"
# No TCP listener. Peer authentication maps the unprivileged API UID to nobody.
ENTRYPOINT ["/bin/sh", "-ec", "export POSTGRES_PASSWORD=$(cat /proc/sys/kernel/random/uuid); exec docker-entrypoint.sh postgres -c listen_addresses= -c shared_buffers=64MB -c max_connections=20 -c log_min_error_statement=panic"]
