"""Agriculture-only chatbot API: messages, session history, suggested questions."""
from fastapi import APIRouter, HTTPException, Query, status

from backend.core.config import settings
from backend.core.deps import CurrentUser, DbSession
from backend.routes.common import get_farm
from backend.schemas.chat import ChatMessageIn
from backend.services import chat_corpus, chat_engine, chat_service, data_loader

router = APIRouter(prefix="/api/chat", tags=["chat"])

SAFETY_SUMMARY = (
    "This assistant answers farming and agriculture questions only. It refuses requests for pesticide product names, "
    "brands, chemical doses or mixing quantities and redirects unrelated topics. Answers are guidance, not a substitute "
    "for a soil test, lab diagnosis or your KVK / agriculture extension officer."
)


def _provider_info() -> dict:
    if settings.llm_enabled:
        return {
            "llm_configured": True,
            "provider": f"llm:{settings.llm_model}",
            "label": f"Optional LLM phrasing ({settings.llm_model}) over Smart Farmer's retrieved knowledge passages",
            "fallback": "Every answer falls back to the built-in retrieval engine if the LLM call fails or is blocked by the safety gate.",
        }
    return {
        "llm_configured": False,
        "provider": "retrieval-engine",
        "label": "Built-in retrieval engine (BM25 over the crop guides, threat library and agricultural knowledge base + your farm context)",
        "fallback": "No LLM key is configured on the server; answers are generated deterministically from curated Smart Farmer content.",
    }


@router.get("/suggestions")
def suggestions(
    user: CurrentUser,
    db: DbSession,
    crop: str | None = Query(None, max_length=40),
    market: str | None = Query(None, max_length=120),
):
    ctx = chat_engine.load_context(db, user)
    focus: dict = {}
    crop_slug = crop if crop in data_loader.crops_by_slug() else None
    if not crop_slug and ctx["crops"]:
        crop_slug = ctx["crops"][0].get("slug")
    if crop_slug:
        focus["crop"] = crop_slug
        if crop_slug in data_loader.crops_by_slug():
            focus["crop"] = crop_slug
    if market:
        focus["market"] = market
    questions = chat_service.suggest_questions(ctx, focus)
    return {
        "suggested_questions": questions,
        "context": {
            "has_farm": ctx["farm"] is not None,
            "active_crops": [
                {"name": c["short_name"], "slug": c["slug"], "stage": c["stage"], "das": c["das"]} for c in ctx["crops"]
            ],
            "weather_loaded": ctx["weather"] is not None,
            "weather_is_demo": bool((ctx["weather"] or {}).get("is_demo")) if ctx["weather"] else None,
        },
        "provider": _provider_info(),
        "safety_note": SAFETY_SUMMARY,
    }


@router.post("/message")
def send_message(payload: ChatMessageIn, user: CurrentUser, db: DbSession):
    try:
        return chat_service.answer_chat(db, user, payload.message, session_id=payload.session_id)
    except chat_service.ChatValidationError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))


@router.get("/sessions")
def sessions(user: CurrentUser, db: DbSession):
    return {"sessions": chat_service.get_sessions(db, user)}


@router.get("/sessions/{session_id}")
def session_detail(session_id: str, user: CurrentUser, db: DbSession):
    try:
        return chat_service.get_session(db, user, session_id)
    except chat_service.ChatValidationError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))
    except chat_service.ChatNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))


@router.delete("/sessions/{session_id}")
def remove_session(session_id: str, user: CurrentUser, db: DbSession):
    try:
        deleted = chat_service.delete_session(db, user, session_id)
    except chat_service.ChatValidationError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))
    except chat_service.ChatNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    return {"message": "Chat session deleted.", "deleted_messages": deleted}


@router.delete("/sessions")
def clear_sessions(user: CurrentUser, db: DbSession):
    deleted = chat_service.clear_sessions(db, user)
    return {"message": "Chat history cleared.", "deleted_messages": deleted}
