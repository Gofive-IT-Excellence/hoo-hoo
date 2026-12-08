"""Expire only private thumbnails; retain job metrics, text and reviews."""
import logging
import threading
from contextlib import closing
from datetime import datetime, timezone

RETENTION_DAYS = 90
SWEEP_SECONDS = 3600
_lock = threading.Lock()
_thread = None
_stop = threading.Event()


def prune_expired_previews(now=None):
    from admin_history import db
    reference = (now or datetime.now(timezone.utc)).isoformat()
    with closing(db()) as connection, connection:
        connection.execute('PRAGMA secure_delete=ON')
        deleted = connection.execute('''DELETE FROM usage_previews WHERE id IN (
            SELECT id FROM usage_events
            WHERE julianday(timestamp) < julianday(?, '-90 days')
        )''', (reference,)).rowcount
        connection.execute('INSERT OR REPLACE INTO admin_config VALUES (?,?)', ('preview_retention_last_run', reference))
        connection.execute('INSERT OR REPLACE INTO admin_config VALUES (?,?)', ('preview_retention_days', str(RETENTION_DAYS)))
    return deleted


def _run():
    while not _stop.is_set():
        try:
            count = prune_expired_previews()
            logging.getLogger(__name__).info('Thumbnail retention: removed %d expired previews; retention=%d days', count, RETENTION_DAYS)
        except Exception:
            logging.getLogger(__name__).exception('Thumbnail retention failed; retrying next hour')
        _stop.wait(SWEEP_SECONDS)


def start_preview_retention():
    """One daemon per worker; startup sweep also covers application downtime."""
    global _thread
    with _lock:
        if _thread is None or not _thread.is_alive():
            _thread = threading.Thread(target=_run, name='preview-retention', daemon=True)
            _thread.start()
