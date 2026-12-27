"""Chat orchestration: safety gate -> deterministic engine -> optional LLM -> persistence.

Flow for every message:
1. Validate the message (1..1200 characters) and resolve the session.
2. Derive short-term focus (crop, commodity, market, threat) from the previous assistant turn and the
   entities in the new message, so follow-up questions like "and in Mysuru?" stay on topic.
3. If the message asks for pesticide products / chemical doses -> deterministic refusal handler (never
   sent to an LLM). Otherwise run the deterministic retrieval + rule engine.
4. When an LLM key is configured and the deterministic result is grounded in retrieved passages, ask the
   LLM to phrase the answer from those same passages and the farmer's context; any failure keeps the
   deterministic reply. Greetings, refusals and off-topic redirects are never sent to the LLM.
5. Persist both turns in `chat_history` with the focus, sources, provider and safety flags.
"""
from __future__ import annotations

import re
import uuid

from sqlalchemy.orm import Session

from backend.models import ChatMessage, User
from backend.services import chat_corpus as cc
from backend.services import chat_engine, chat_llm, data_loader
from backend.utils.time import utcnow

SESSION_RE = re.compile(r"^[a-f0-9]{8,32}$")
FOCUS_KEYS = ("crop", "commodity", "market", "threat")
NO_LLM_INTENTS = ("greeting", "thanks", "bye", "refusal", "off_topic")
MAX_SESSIONS = 30
HISTORY_FOR_LLM = cc.HISTORY_TURNS_FOR_LLM


class ChatValidationError(ValueError):
    """Raised for invalid input (empty or too-long message, malformed session id)."""


class ChatNotFoundError(LookupError):
    """Raised when a chat session does not exist for the user."""


# ---------------------------------------------------------------------------------------------
# Serialisation helpers
# ---------------------------------------------------------------------------------------------
def _iso(dt) -> str | None:
    return dt.isoformat() if dt else None


def serialize_message(m: ChatMessage) -> dict:
    used = m.context_used or {}
    return {
        "id": m.id,
        "session_id": m.session_id,
        "role": m.role,
        "content": m.content,
        "sources": m.sources or [],
        "provider": m.provider,
        "intent": used.get("intent"),
        "safety": used.get("safety") or {"pesticide_refused": False, "off_topic": False},
        "created_at": _iso(m.created_at),
    }


def _session_title(text: str, limit: int = 72) -> str:
    t = re.sub(r"\s+", " ", (text or "").strip())
    if len(t) <= limit:
        return t or "New chat"
    return t[: limit - 1].rstrip() + "…"


# ---------------------------------------------------------------------------------------------
# Context focus
# ---------------------------------------------------------------------------------------------
def _detect_entities(message: str) -> dict:
    return {
        "crop": cc.detect_crop(message),
        "market": cc.detect_market(message),
        "threat": cc.detect_threat(message),
        "season": cc.detect_season(message),
        "month": cc.detect_month(message),
    }


def _persistent_focus(focus: dict | None) -> dict:
    if not focus:
        return {}
    return {k: focus.get(k) for k in FOCUS_KEYS if focus.get(k)}


def _previous_focus(db: Session, user: User, session_id: str | None) -> dict:
    """Focus carried from the latest assistant turn in this session that recorded one."""
    if not session_id:
        return {}
    rows = (
        db.query(ChatMessage)
        .filter(
            ChatMessage.user_id == user.id,
            ChatMessage.session_id == session_id,
            ChatMessage.role == "assistant",
        )
        .order_by(ChatMessage.id.desc())
        .limit(8)
        .all()
    )
    for row in rows:
        focus = (row.context_used or {}).get("focus")
        if focus:
            return _persistent_focus(focus)
    return {}


def _entity_focus(ent: dict) -> dict:
    focus: dict = {}
    if ent.get("crop"):
        focus["crop"] = ent["crop"]
        cfg = chat_engine.market_config_for_crop(ent["crop"])
        if cfg:
            focus["commodity"] = cfg["name"]
    if ent.get("market"):
        focus["market"] = ent["market"]
    if ent.get("threat"):
        focus["threat"] = ent["threat"]
    return focus


def _merge_focus(base: dict | None, *updates: dict | None) -> dict:
    out = {k: v for k, v in (base or {}).items() if v not in (None, "")}
    for upd in updates:
        for k, v in (upd or {}).items():
            if v not in (None, ""):
                out[k] = v
    return out


# ---------------------------------------------------------------------------------------------
# Suggested questions
# ---------------------------------------------------------------------------------------------
def suggest_questions(ctx: dict, focus: dict | None = None, intent: str | None = None) -> list[str]:
    focus = focus or {}
    ctx = ctx or {}
    crops = ctx.get("crops") or []
    focus_crop = focus.get("crop")
    if not focus_crop and crops:
        focus_crop = crops[0].get("slug")
    crop_dict = data_loader.crops_by_slug().get(focus_crop) if focus_crop else None
    crop_name = cc.short_crop_name(crop_dict) if crop_dict else None

    commodity = focus.get("commodity")
    if not commodity and focus_crop:
        cfg = chat_engine.market_config_for_crop(focus_crop)
        if cfg:
            commodity = cfg["name"]
    market = focus.get("market")

    out: list[str] = []

    def add(q: str):
        if q and q not in out:
            out.append(q)

    # Intent-specific openers first so the chips stay useful right after an answer.
    if intent == "weather":
        if crop_name:
            add(f"What should I do for my {crop_name} before heavy rain?")
        add("Which weather conditions raise pest risk for my crop?")
        add("How do I save water during a dry spell?")
    elif intent in ("market", "forecast", "selling"):
        if commodity:
            add(f"What is today's {commodity} price" + (f" in {market}?" if market else " in Mysuru?"))
            add(f"Should I sell {commodity} now or wait?")
            add(f"What is the {commodity} price forecast for the next 2 weeks?")
        add("How do transport cost and market charges change my net price?")
    elif intent in ("pest", "refusal"):
        if crop_name:
            add(f"How do I manage pests in {crop_name} without chemicals?")
        add("How do I scout my field for pests and diseases?")
        add("When should I contact my KVK or extension officer?")
    elif intent in ("crop_selection", "soil"):
        add("Which crop fits my soil type and water availability?")
        add("How do I improve soil organic matter before sowing?")
        add("How do I read my soil test report?")
    elif intent == "guide" and crop_name:
        add(f"When should I sow {crop_name} and at what spacing?")
        add(f"How much irrigation does {crop_name} need at each stage?")
        add(f"How do I store {crop_name} after harvest?")

    # Context-driven suggestions
    if commodity:
        add(f"What is today's {commodity} price" + (f" in {market}?" if market else " in Mysuru?"))
        add(f"Should I sell {commodity} now or wait?")
    if crop_name:
        add(f"How do I manage pests in {crop_name} without chemicals?")
        add(f"When should I harvest {crop_name}?")
        add(f"How do I calculate profit for {crop_name}?")
    ws = ctx.get("weather_summary") or {}
    if ws:
        add("Will it rain in the next 7 days?")
    add("Which crop should I grow this season?")
    add("What government schemes can support me?")
    add("How do I improve my soil health?")
    add("How do I calculate my profit per quintal?")
    return out[:6]


# ---------------------------------------------------------------------------------------------
# Core answer pipeline
# ---------------------------------------------------------------------------------------------
def _clean_session_id(session_id: str | None) -> str | None:
    if session_id is None:
        return None
    s = str(session_id).strip().lower()
    if not s:
        return None
    if not SESSION_RE.match(s):
        raise ChatValidationError("Invalid chat session id.")
    return s


def _validate_message(message: str | None) -> str:
    text = (message or "").strip()
    if not text:
        raise ChatValidationError("Please type a question for the agriculture assistant.")
    if len(text) > cc.MAX_MESSAGE_CHARS:
        raise ChatValidationError(f"Message is too long. Please keep it under {cc.MAX_MESSAGE_CHARS} characters.")
    return text


def _history_for_llm(db: Session, user: User, session_id: str | None) -> list[dict]:
    if not session_id:
        return []
    rows = (
        db.query(ChatMessage)
        .filter(ChatMessage.user_id == user.id, ChatMessage.session_id == session_id)
        .order_by(ChatMessage.id.desc())
        .limit(HISTORY_FOR_LLM)
        .all()
    )
    return [{"role": r.role, "content": r.content} for r in reversed(rows)]


def answer_chat(db: Session, user: User, message: str, session_id: str | None = None) -> dict:
    """Answer one farmer message, persist both turns and return the serialized assistant reply."""
    text = _validate_message(message)
    sid = _clean_session_id(session_id) or uuid.uuid4().hex[:16]

    prev_focus = _previous_focus(db, user, sid)
    ent = _detect_entities(text)
    entity_focus = _entity_focus(ent)
    hist_focus = _merge_focus(prev_focus, entity_focus)
    history = _history_for_llm(db, user, sid)

    ctx = chat_engine.load_context(db, user)

    if cc.safety_check(text):
        result = chat_engine.handle_refusal(db, user, text, ent, ctx, hist_focus)
    else:
        result = chat_engine.generate(db, user, text, ent, hist_focus, ctx)

    engine_reply = result["reply"]
    reply = engine_reply
    provider = "retrieval-engine"
    intent = result["intent"]
    focus = _merge_focus(hist_focus, _persistent_focus(result.get("focus")))
    # A refusal/off-topic turn should not pull the conversation back to an old threat/crop focus,
    # but keeping the detected entities lets the user continue where they left off afterwards.

    if (
        chat_llm.is_enabled()
        and intent not in NO_LLM_INTENTS
        and not result["safety"].get("pesticide_refused")
        and not result["safety"].get("off_topic")
        and result.get("passages")
    ):
        try:
            llm_out = chat_llm.generate_reply(
                user=user, ctx=ctx, message=text, result=result, focus=focus, history=history
            )
        except Exception:  # noqa: BLE001 - optional LLM must never break the reply
            llm_out = None
        if llm_out and llm_out.get("content"):
            reply = llm_out["content"]
            provider = f"llm:{llm_out.get('model') or 'configured-model'}"

    now = utcnow()
    user_row = ChatMessage(
        user_id=user.id,
        session_id=sid,
        role="user",
        content=text,
        context_used={"focus": focus, "entities": {k: v for k, v in ent.items() if v}},
        sources=None,
        provider=None,
        created_at=now,
    )
    assistant_row = ChatMessage(
        user_id=user.id,
        session_id=sid,
        role="assistant",
        content=reply,
        context_used={
            "focus": focus,
            "intent": intent,
            "safety": result["safety"],
            "engine_reply": engine_reply if provider != "retrieval-engine" else None,
        },
        sources=result.get("sources") or [],
        provider=provider,
        created_at=now,
    )
    db.add(user_row)
    db.flush()
    db.add(assistant_row)
    db.commit()
    db.refresh(assistant_row)

    return {
        "session_id": sid,
        "message_id": assistant_row.id,
        "user_message_id": user_row.id,
        "reply": reply,
        "sources": result.get("sources") or [],
        "provider": provider,
        "intent": intent,
        "safety": result["safety"],
        "focus": focus,
        "suggested_questions": suggest_questions(ctx, focus, intent),
        "created_at": _iso(assistant_row.created_at),
    }


# ---------------------------------------------------------------------------------------------
# History
# ---------------------------------------------------------------------------------------------
def get_sessions(db: Session, user: User) -> list[dict]:
    rows = (
        db.query(ChatMessage)
        .filter(ChatMessage.user_id == user.id)
        .order_by(ChatMessage.id.asc())
        .all()
    )
    grouped: dict[str, list[ChatMessage]] = {}
    for row in rows:
        grouped.setdefault(row.session_id, []).append(row)
    out = []
    for sid, items in grouped.items():
        first_user = next((m for m in items if m.role == "user"), items[0])
        last = items[-1]
        first_assistant = next((m for m in items if m.role == "assistant"), None)
        out.append(
            {
                "session_id": sid,
                "title": _session_title(first_user.content),
                "preview": cc.trim_text(last.content, 110),
                "message_count": len(items),
                "provider": first_assistant.provider if first_assistant else None,
                "created_at": _iso(first_user.created_at),
                "updated_at": _iso(last.created_at),
                "_sort_id": last.id,
            }
        )
    out.sort(key=lambda s: s["_sort_id"], reverse=True)
    for s in out:
        s.pop("_sort_id", None)
    return out[:MAX_SESSIONS]


def get_session(db: Session, user: User, session_id: str) -> dict:
    sid = _clean_session_id(session_id)
    if not sid:
        raise ChatValidationError("Invalid chat session id.")
    rows = (
        db.query(ChatMessage)
        .filter(ChatMessage.user_id == user.id, ChatMessage.session_id == sid)
        .order_by(ChatMessage.id.asc())
        .all()
    )
    if not rows:
        raise ChatNotFoundError("Chat session not found.")
    first_user = next((m for m in rows if m.role == "user"), rows[0])
    last = rows[-1]
    return {
        "session_id": sid,
        "title": _session_title(first_user.content),
        "message_count": len(rows),
        "created_at": _iso(first_user.created_at),
        "updated_at": _iso(last.created_at),
        "messages": [serialize_message(m) for m in rows],
    }


def delete_session(db: Session, user: User, session_id: str) -> int:
    sid = _clean_session_id(session_id)
    if not sid:
        raise ChatValidationError("Invalid chat session id.")
    deleted = (
        db.query(ChatMessage)
        .filter(ChatMessage.user_id == user.id, ChatMessage.session_id == sid)
        .delete(synchronize_session=False)
    )
    if not deleted:
        raise ChatNotFoundError("Chat session not found.")
    db.commit()
    return int(deleted)


def clear_sessions(db: Session, user: User) -> int:
    deleted = db.query(ChatMessage).filter(ChatMessage.user_id == user.id).delete(synchronize_session=False)
    db.commit()
    return int(deleted)
