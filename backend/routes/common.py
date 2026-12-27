"""Shared helpers for API routes."""
from __future__ import annotations

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from backend.models import Farm, User
from backend.services import notification_service


def user_public(user: User) -> dict:
    return {
        "id": user.id,
        "full_name": user.full_name,
        "email": user.email,
        "phone": user.phone,
        "state": user.state,
        "district": user.district,
        "village": user.village,
        "role": user.role,
        "notification_prefs": notification_service.get_prefs(user),
        "created_at": user.created_at.isoformat() if user.created_at else None,
    }


def get_farm(db: Session, user: User) -> Farm | None:
    return db.query(Farm).filter(Farm.user_id == user.id).first()


def bad_request(message: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=message)


def not_found(message: str = "Not found.") -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=message)
