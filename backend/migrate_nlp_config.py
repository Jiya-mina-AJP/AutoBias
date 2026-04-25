"""
migrate_nlp_config.py — one-time migration to add nlp_config column to connectors table.

Run ONCE from the backend directory:
    python migrate_nlp_config.py
"""
import asyncio
import os
from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL", "")
# asyncpg URL -> psycopg2-compatible for raw DDL
SYNC_URL = DATABASE_URL.replace("postgresql+asyncpg://", "postgresql://")


async def run():
    import asyncpg

    # Parse the URL manually (asyncpg wants host/user/pass/db separately)
    # Use asyncpg.connect from the DSN after swapping scheme
    dsn = DATABASE_URL.replace("postgresql+asyncpg://", "postgresql://")

    conn = await asyncpg.connect(dsn=dsn)
    try:
        # Add nlp_config column if not exists
        await conn.execute("""
            ALTER TABLE connectors
            ADD COLUMN IF NOT EXISTS nlp_config JSONB;
        """)
        print("OK: nlp_config column added (or already existed).")
    finally:
        await conn.close()


if __name__ == "__main__":
    asyncio.run(run())
