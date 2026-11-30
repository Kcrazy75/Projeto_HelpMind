import os
from fastapi import FastAPI
from sqlalchemy import create_engine, text

app = FastAPI()
NODE_ID = os.getenv("NODE_ID", "?")


def make_engine(url):
    return create_engine(url, pool_pre_ping=True, connect_args={"connect_timeout": 2})


primary = make_engine(os.environ["DB_PRIMARY_URL"])  # escritas
replica = make_engine(os.environ["DB_REPLICA_URL"])  # leituras


def check(engine):
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return "ok"
    except Exception:
        return "down"


@app.get("/health")
def health():
    return {
        "status": "ok",
        "node": NODE_ID,
        "db_primary": check(primary),
        "db_replica": check(replica),
    }