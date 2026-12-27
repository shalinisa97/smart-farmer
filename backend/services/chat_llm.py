"""Optional LLM augmentation for the agriculture chatbot.

The chatbot is fully functional without an LLM key (deterministic BM25 retrieval + rule handlers in
`chat_engine`). When `LLM_API_KEY` is configured, the same retrieved passages and the user's farm
context are sent to any OpenAI-compatible chat completions endpoint to phrase a more natural answer.
Any failure (timeout, bad status, malformed body) returns None so the caller falls back silently to
the deterministic answer. Safety refusals and off-topic redirects never reach this module.
"""
from __future__ import annotations

import logging

import httpx

from backend.core.config import settings
from backend.services import chat_corpus as cc

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """You are the Smart Farmer agriculture assistant, helping Indian farmers with practical, \
plain-language guidance on crop selection, cultivation, soil, weather, pests and diseases, market prices and \
selling decisions.

Follow these rules strictly:
1. Only answer questions about farming and agriculture. If the question is not about agriculture, politely say \
you can only help with farming topics and do not answer it.
2. Ground every factual claim in the PASSAGES and FARM CONTEXT provided below. If they do not cover the \
question, say what is missing instead of inventing details.
3. Never recommend pesticide, insecticide, fungicide or herbicide brand names, products, chemical doses, mixing \
quantities or spray schedules. For pest or disease problems, explain integrated pest management (IPM) and \
non-chemical steps first and ask the farmer to confirm any chemical treatment with their KVK or agriculture \
extension officer.
4. Never guarantee yields, incomes or prices. Present any number from the context as an estimate, mention \
whether it comes from live data or a demonstration dataset when the context says so, and point out uncertainty.
5. Reply in the same language the farmer used (for example English, Hindi in Devanagari or Latin script, or \
Kannada; keep common farming words natural).
6. Be concise and practical: short paragraphs or bullet points, no long introductions. Use markdown bold for \
key terms and include units.
7. Remind the farmer to verify money or input decisions with local experts when relevant."""


def is_enabled() -> bool:
    return bool(settings.llm_enabled)


def _format_sources(sources: list[dict] | None) -> str:
    if not sources:
        return "- (none)"
    return "\n".join(f"- {s.get('title') or 'Source'}" for s in sources[:5])


def _format_passages(passages: list[dict] | None) -> str:
    if not passages:
        return "(no passages retrieved)"
    blocks = []
    for i, doc in enumerate(passages[:4], start=1):
        text = cc.trim_text(doc.get("text", ""), 1100)
        blocks.append(f"[{i}] {doc.get('title', 'Passage')}\n{text}")
    return "\n\n".join(blocks)


def build_context_snapshot(user, ctx: dict, focus: dict | None = None) -> str:
    """Compact text snapshot of the farmer's own app context for grounding the LLM."""
    lines: list[str] = []
    if user is not None:
        lines.append(f"Farmer: {user.full_name} from {user.village}, {user.district}, {user.state}.")
    farm = ctx.get("farm")
    if farm is not None:
        parts = [
            f"Farm: {farm.name}, {farm.total_area:g} {farm.area_unit}",
            f"soil type {farm.soil_type}",
        ]
        if farm.soil_ph is not None:
            parts.append(f"soil pH {farm.soil_ph:g} (self-reported, not a lab test)")
        parts.append(f"water availability {farm.water_availability}")
        parts.append(f"irrigation {farm.irrigation_method}")
        parts.append(f"current season {farm.farming_season}")
        if farm.previous_crops:
            parts.append(f"previous crops: {farm.previous_crops}")
        if farm.latitude is not None and farm.longitude is not None:
            parts.append(f"location {farm.latitude:.3f}, {farm.longitude:.3f}")
        lines.append("; ".join(parts) + ".")
    else:
        lines.append("Farm profile: not completed yet.")
    crops = ctx.get("crops") or []
    if crops:
        lines.append("Active crops:")
        for c in crops[:4]:
            bits = [f"{c.get('name') or c.get('short_name')}"]
            if c.get("variety"):
                bits.append(f"variety {c['variety']}")
            if c.get("das") is not None:
                bits.append(f"day {c['das']} after sowing")
            if c.get("stage"):
                bits.append(f"stage: {c['stage']}")
            tasks = c.get("tasks") or []
            if tasks:
                bits.append("next tasks: " + "; ".join(f"{t.title} (due {t.due_date.isoformat()})" for t in tasks[:3]))
            lines.append("- " + ", ".join(bits))
    else:
        lines.append("Active crops: none recorded yet.")
    forecast = ctx.get("weather")
    ws = ctx.get("weather_summary") or {}
    if forecast and ws:
        kind = "DEMONSTRATION forecast (simulated, live service unavailable)" if forecast.get("is_demo") else "live Open-Meteo forecast"
        lines.append(
            f"Weather ({kind}, next 7 days): rain about {ws.get('rain_7d')} mm, temperature "
            f"{ws.get('tmin_min')}–{ws.get('tmax_max')}°C, average humidity {ws.get('avg_humidity')}%, "
            f"max wind {ws.get('max_wind')} km/h."
        )
    elif forecast:
        lines.append("Weather: forecast loaded but summary unavailable.")
    else:
        lines.append("Weather: not available right now.")
    if focus:
        f = {k: focus.get(k) for k in ("crop", "commodity", "market", "threat") if focus.get(k)}
        if f:
            lines.append("Conversation focus: " + ", ".join(f"{k}={v}" for k, v in f.items()) + ".")
    return "\n".join(lines)


def build_messages(
    *,
    user,
    ctx: dict,
    message: str,
    result: dict,
    focus: dict | None = None,
    history: list[dict] | None = None,
) -> list[dict]:
    """Build the chat-completions message list: system prompt, recent history, grounded user turn."""
    snapshot = build_context_snapshot(user, ctx, focus)
    passages = _format_passages(result.get("passages") or [])
    sources = _format_sources(result.get("sources") or [])
    user_turn = (
        f"FARM CONTEXT\n{snapshot}\n\n"
        f"PASSAGES\n{passages}\n\n"
        f"SOURCES\n{sources}\n\n"
        f"FARMER'S QUESTION\n{message}"
    )
    messages: list[dict] = [{"role": "system", "content": SYSTEM_PROMPT}]
    for item in history or []:
        role = item.get("role")
        content = (item.get("content") or "").strip()
        if role not in ("user", "assistant") or not content:
            continue
        messages.append({"role": role, "content": cc.trim_text(content, 700)})
    messages.append({"role": "user", "content": user_turn})
    return messages


def _chat_completion(messages: list[dict]) -> dict | None:
    """Call an OpenAI-compatible chat completions endpoint. Returns {content, model} or None."""
    if not is_enabled():
        return None
    base = (settings.llm_base_url or "https://api.openai.com/v1").rstrip("/")
    url = f"{base}/chat/completions"
    payload = {
        "model": settings.llm_model,
        "messages": messages,
        "temperature": 0.25,
        "max_tokens": 750,
        "stream": False,
    }
    headers = {
        "Authorization": f"Bearer {settings.llm_api_key.strip()}",
        "Content-Type": "application/json",
    }
    try:
        with httpx.Client(timeout=float(settings.llm_timeout_seconds or 40.0)) as client:
            resp = client.post(url, json=payload, headers=headers)
        if resp.status_code >= 400:
            logger.warning("LLM request failed with HTTP %s", resp.status_code)
            return None
        data = resp.json()
        choices = data.get("choices") or []
        if not choices:
            return None
        content = ((choices[0].get("message") or {}).get("content") or "").strip()
        if not content:
            return None
        return {"content": content, "model": data.get("model") or settings.llm_model}
    except Exception as exc:  # noqa: BLE001 - optional augmentation must never break chat
        logger.warning("LLM request error: %s", type(exc).__name__)
        return None


def generate_reply(
    *,
    user,
    ctx: dict,
    message: str,
    result: dict,
    focus: dict | None = None,
    history: list[dict] | None = None,
) -> dict | None:
    """Return an LLM-authored answer for a domain question, or None to keep the deterministic reply.

    The returned content is rejected (falling back to the deterministic answer) if it appears to contain
    pesticide product/dose guidance, so the safety rules hold even if the model drifts.
    """
    if not is_enabled():
        return None
    if not (result.get("passages") or []):
        # Without retrieved grounding the model would be free to hallucinate; keep the engine reply.
        return None
    messages = build_messages(user=user, ctx=ctx, message=message, result=result, focus=focus, history=history)
    out = _chat_completion(messages)
    if not out:
        return None
    if cc.safety_check(out["content"]):
        logger.warning("LLM reply rejected by pesticide safety gate; using deterministic answer")
        return None
    return out
