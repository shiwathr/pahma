from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import declarative_base, sessionmaker

from app.core.config import settings

is_sqlite = settings.DATABASE_URL.startswith("sqlite")

connect_args = {"check_same_thread": False} if is_sqlite else {}
engine = create_engine(
    settings.DATABASE_URL,
    connect_args=connect_args,
    future=True,
    pool_pre_ping=True,
)

if is_sqlite:
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_conn, _connection_record):
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON;")
        cursor.execute("PRAGMA journal_mode=WAL;")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_db_capabilities() -> dict:
    """Reports active database dialect and PostGIS availability."""
    info = {
        "dialect": "sqlite" if is_sqlite else "postgresql",
        "postgis_enabled": False,
        "postgis_version": None,
        "schema_migration_file": "database/migrations/001_initial_postgis.sql",
    }
    if not is_sqlite:
        try:
            with engine.connect() as conn:
                row = conn.execute(text("SELECT PostGIS_Version();")).fetchone()
                if row:
                    info["postgis_enabled"] = True
                    info["postgis_version"] = row[0]
        except Exception:
            pass
    return info
