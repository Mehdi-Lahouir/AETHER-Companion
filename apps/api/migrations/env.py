from alembic import context

from history import engine

with engine.begin() as connection:
    connection.exec_driver_sql("SELECT pg_advisory_xact_lock(5781001)")
    context.configure(connection=connection)
    with context.begin_transaction():
        context.run_migrations()
