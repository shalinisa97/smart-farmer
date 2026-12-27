"""Registration, login and profile management."""
from fastapi import APIRouter, HTTPException, status
from sqlalchemy.orm import Session

from backend.core.deps import CurrentUser, DbSession
from backend.core.security import create_access_token, hash_password, verify_password
from backend.models import User
from backend.models.user import default_prefs
from backend.routes.common import user_public
from backend.schemas.auth import LoginIn, PasswordChangeIn, ProfileUpdateIn, RegisterIn
from backend.schemas.farm import resolve_state_district
from backend.services import notification_service

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _token_response(user: User) -> dict:
    return {
        "access_token": create_access_token(user.id),
        "token_type": "bearer",
        "user": user_public(user),
    }


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterIn, db: DbSession):
    email = payload.email.strip().lower()
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists. Please log in instead.",
        )
    try:
        state, district = resolve_state_district(payload.state, payload.district)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))
    user = User(
        full_name=payload.full_name,
        email=email,
        phone=payload.phone,
        password_hash=hash_password(payload.password),
        state=state,
        district=district,
        village=payload.village,
        role="farmer",
        notification_prefs=default_prefs(),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    try:
        notification_service.create_notification(
            db, user, "general", "Welcome to Smart Farmer",
            "Start with Farm Profile so crop selection, weather and market insights use your own land and location. "
            "You can then pick a crop, follow its cultivation guide and track your field progress here.",
            severity="info", link="/farm-profile", dedupe_key=f"welcome:{user.id}",
        )
    except Exception:
        db.rollback()
    return _token_response(user)


@router.post("/login")
def login(payload: LoginIn, db: DbSession):
    email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email).first()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password. Please check and try again.",
        )
    return _token_response(user)


@router.get("/me")
def me(user: CurrentUser):
    return {"user": user_public(user)}


@router.patch("/me")
def update_me(payload: ProfileUpdateIn, user: CurrentUser, db: DbSession):
    data = payload.model_dump(exclude_unset=True)
    if "full_name" in data and data["full_name"] is not None:
        user.full_name = data["full_name"]
    if "phone" in data and data["phone"] is not None:
        user.phone = data["phone"]
    if "village" in data and data["village"] is not None:
        user.village = data["village"]
    new_state = data.get("state") or user.state
    new_district = data.get("district") if "district" in data and data["district"] is not None else None
    if "state" in data or "district" in data:
        if new_district is None and ("state" in data and data["state"] != user.state):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Please choose your district again when changing state.",
            )
        try:
            state, district = resolve_state_district(new_state, new_district or user.district)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))
        user.state, user.district = state, district
    db.commit()
    db.refresh(user)
    return {"user": user_public(user)}


@router.post("/change-password")
def change_password(payload: PasswordChangeIn, user: CurrentUser, db: DbSession):
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect.")
    if payload.current_password == payload.new_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from the current password.",
        )
    user.password_hash = hash_password(payload.new_password)
    db.commit()
    return {"message": "Password updated. Use your new password the next time you log in."}
