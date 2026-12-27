"""Small time helpers. We store naive UTC timestamps so SQLite and PostgreSQL behave the same."""
from datetime import date, datetime, timezone


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None, microsecond=0)


def today_ist() -> date:
    """Indian Standard Time date (UTC+05:30) without relying on tzdata."""
    from datetime import timedelta

    return (datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)).date()


def iso(d: date | datetime | None) -> str | None:
    if d is None:
        return None
    return d.isoformat()
