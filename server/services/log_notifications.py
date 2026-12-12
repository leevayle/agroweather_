import logging
import time
from threading import Lock

_notified = {}
_lock = Lock()


def log_once(
    logger: logging.Logger,
    key: str,
    level: int,
    message: str,
    *args,
    ttl_seconds: int = 300,
) -> None:
    now = time.monotonic()
    with _lock:
        expires_at = _notified.get(key)
        if expires_at is not None and now < expires_at:
            return
        _notified[key] = now + ttl_seconds

    logger.log(level, message, *args)
