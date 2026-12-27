"""Optional leaf-photo classifier (MobileNetV2 transfer learning on PlantVillage).

The ML model is strictly optional. When the model files are not installed (or TensorFlow is not
available) the upload is still stored and the response honestly says the automated model is
unavailable — no diagnosis is ever faked. Even when available, predictions are shown as an
image-based ESTIMATE, never as a confirmed field diagnosis.
"""
from __future__ import annotations

import io
import json
import uuid
from pathlib import Path

import numpy as np
from PIL import Image
from sqlalchemy.orm import Session

from backend.core.config import settings
from backend.models import CropImage, FarmerCrop, User
from backend.services import data_loader

ALLOWED_TYPES = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}
MAX_BYTES = 5 * 1024 * 1024
MODEL_LABEL = "MobileNetV2 transfer-learning leaf classifier (PlantVillage)"
DISCLAIMER = (
    "An automated leaf-photo estimate is not a confirmed diagnosis. Symptoms of different nutrient deficiencies, "
    "pests, diseases and weather damage can look alike. Confirm with your KVK or extension officer before spending "
    "money on treatments. Smart Farmer does not recommend pesticide products or doses."
)
UNAVAILABLE_ADVISORY = (
    "Your photo has been saved, but the automated leaf-image model is not installed on this server, so no automated "
    "diagnosis was made. You can still use the Crop Threat Intelligence page to compare the symptoms you see, and "
    "confirm any suspected disease or pest with your KVK or extension officer before acting. No pesticide product or "
    "dose is recommended by Smart Farmer."
)

_MODEL = None
_MODEL_LOAD_ERROR: str | None = None
_LABELS = None
_MODEL_PATH_LOADED: str | None = None


def model_status() -> dict:
    model_file = settings.disease_model_file
    labels_file = settings.disease_labels_file
    status = {
        "available": False,
        "model_present": model_file.exists(),
        "labels_present": labels_file.exists(),
        "tensorflow_installed": None,
        "labels_count": 0,
        "model_name": MODEL_LABEL,
        "note": "",
    }
    if not model_file.exists() or not labels_file.exists():
        status["note"] = (
            "The optional leaf-image model files are not installed. Uploads are stored safely and you get an honest "
            "'model unavailable' result — no diagnosis is invented."
        )
        return status
    try:
        import tensorflow  # noqa: F401

        status["tensorflow_installed"] = True
    except Exception as exc:  # pragma: no cover - depends on optional install
        status["tensorflow_installed"] = False
        status["note"] = f"Model files exist but TensorFlow could not be imported ({exc.__class__.__name__})."
        return status
    try:
        labels = json.loads(labels_file.read_text(encoding="utf-8"))
        status["labels_count"] = len(labels.get("labels", labels) if isinstance(labels, dict) else labels)
    except Exception:
        status["labels_count"] = 0
    status["available"] = True
    status["note"] = (
        "Optional leaf-image model is installed. Predictions are estimates from a PlantVillage-trained classifier, not a "
        "field diagnosis — confirm any suspected problem locally."
    )
    return status


def _load_model():  # pragma: no cover - exercised only when the optional model is installed
    global _MODEL, _MODEL_LOAD_ERROR, _LABELS, _MODEL_PATH_LOADED
    model_file = settings.disease_model_file
    labels_file = settings.disease_labels_file
    if _MODEL is not None and _MODEL_PATH_LOADED == str(model_file):
        return _MODEL, _LABELS
    if not model_file.exists() or not labels_file.exists():
        raise FileNotFoundError("Leaf-image model files are not installed.")
    import tensorflow as tf  # type: ignore

    _MODEL = tf.keras.models.load_model(model_file)
    data = json.loads(labels_file.read_text(encoding="utf-8"))
    _LABELS = data.get("labels", data) if isinstance(data, dict) else data
    _MODEL_PATH_LOADED = str(model_file)
    _MODEL_LOAD_ERROR = None
    return _MODEL, _LABELS


def _parse_label(label: str) -> tuple[str, str, bool]:
    text = str(label).strip()
    if "___" in text:
        crop_part, cond_part = text.split("___", 1)
    elif "__" in text:
        crop_part, cond_part = text.split("__", 1)
    else:
        crop_part, cond_part = "Plant", text
    crop = crop_part.replace("_", " ").strip()
    condition = cond_part.replace("_", " ").strip()
    is_healthy = "healthy" in condition.lower()
    return crop, condition, is_healthy


def _advisory_for_label(label: str) -> str:
    """Build a safe advisory from the threat library (never any chemical dose or product)."""
    crop_name, condition, is_healthy = _parse_label(label)
    if is_healthy:
        return (
            f"The model estimates the leaf looks healthy ({crop_name} — healthy). Keep scouting the field weekly, "
            "follow the stage-wise practices in your cultivation guide and keep notes of anything unusual. "
            "This is an image-based estimate, not a confirmed diagnosis."
        )
    cond_l = condition.lower()
    crops = data_loader.crops_by_slug()
    crop_slug = None
    for slug, c in crops.items():
        names = [c["name"].lower(), slug.replace("_", " ").lower()] + [str(x).lower() for x in c.get("local_names", [])]
        if any(crop_name.lower() in n or n in crop_name.lower() for n in names if n):
            crop_slug = slug
            break
    match = None
    for t in data_loader.threats():
        t_name = t["name"].lower()
        if crop_slug and crop_slug not in (t.get("crops") or []) and "*" not in (t.get("crops") or []):
            continue
        words = [w.strip("()") for w in cond_l.replace("(", " ").replace(")", " ").split() if len(w) > 3]
        if any(w in t_name for w in words) or t_name in cond_l or cond_l in t_name:
            match = t
            break
    lines = [
        f"Automated image estimate: {crop_name} — {condition} (this is NOT a confirmed diagnosis; leaf images of different problems can look alike)."
    ]
    if match:
        lines.append(f"Possible problem to compare with what you see in the field: {match['name']}.")
        if match.get("symptoms"):
            lines.append("Symptoms to check: " + "; ".join(match["symptoms"][:4]) + ".")
        if match.get("prevention"):
            lines.append("Safe preventive steps: " + "; ".join(match["prevention"][:3]) + ".")
        if match.get("next_steps"):
            lines.append("Next steps: " + "; ".join(match["next_steps"][:3]) + ".")
    else:
        lines.append(
            "Compare the symptoms with the Crop Threat Intelligence page for your crop. Note which leaves are affected, "
            "how fast it is spreading and any recent weather; this helps an extension officer give you a proper answer."
        )
    lines.append(
        "Take 2–3 photos of affected leaves (close-up + whole plant) and show them to your KVK or extension officer. "
        "Smart Farmer does not recommend pesticide products or doses."
    )
    return " ".join(lines)


def _validate_image_bytes(content_type: str, data: bytes) -> str:
    if content_type not in ALLOWED_TYPES:
        raise ValueError("Upload a JPG, PNG or WEBP photo of a single leaf (max 5 MB).")
    if not data:
        raise ValueError("The uploaded file is empty.")
    if len(data) > MAX_BYTES:
        raise ValueError("Photo is larger than 5 MB. Please upload a smaller image.")
    if content_type in ("image/jpeg", "image/jpg") and not data[:3] == b"\xff\xd8\xff":
        raise ValueError("This file does not look like a JPEG image.")
    if content_type == "image/png" and not data[:8] == b"\x89PNG\r\n\x1a\n":
        raise ValueError("This file does not look like a PNG image.")
    if content_type == "image/webp" and not (data[:4] == b"RIFF" and data[8:12] == b"WEBP"):
        raise ValueError("This file does not look like a WEBP image.")
    try:
        with Image.open(io.BytesIO(data)) as img:
            img.verify()
    except Exception:
        raise ValueError("The image could not be read. Please upload a valid JPG, PNG or WEBP photo.")
    return ALLOWED_TYPES[content_type]


def serialize_image(row: CropImage) -> dict:
    return {
        "id": row.id,
        "farmer_crop_id": row.farmer_crop_id,
        "original_name": row.original_name,
        "url": f"/uploads/{row.filename}",
        "content_type": row.content_type,
        "size_bytes": row.size_bytes,
        "predicted_label": row.predicted_label,
        "predicted_crop": row.predicted_crop,
        "predicted_condition": row.predicted_condition,
        "is_healthy": row.is_healthy,
        "confidence": row.confidence,
        "model_name": row.model_name,
        "status": row.status,
        "advisory": row.advisory,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


def analyze_image_bytes(
    db: Session, user: User, data: bytes, content_type: str, original_name: str, farmer_crop_id: int | None = None
) -> dict:
    ext = _validate_image_bytes(content_type, data)
    if farmer_crop_id is not None:
        owns = db.query(FarmerCrop).filter(FarmerCrop.id == farmer_crop_id, FarmerCrop.user_id == user.id).first()
        if not owns:
            raise ValueError("The selected crop was not found in your account.")

    uploads = settings.uploads_path
    subdir = uploads / "crop_images"
    subdir.mkdir(parents=True, exist_ok=True)
    filename = f"crop_images/{uuid.uuid4().hex}{ext}"
    (uploads / filename).write_bytes(data)

    row = CropImage(
        user_id=user.id,
        farmer_crop_id=farmer_crop_id,
        filename=filename,
        original_name=(original_name or "leaf-photo" + ext)[:255],
        content_type="image/jpeg" if content_type == "image/jpg" else content_type,
        size_bytes=len(data),
        model_name=MODEL_LABEL,
        status="model_unavailable",
        advisory=UNAVAILABLE_ADVISORY,
        is_demo_model=False,
    )
    top_predictions: list[dict] = []

    status = model_status()
    if status["available"]:  # pragma: no cover - optional model path
        try:
            model, labels = _load_model()
            with Image.open(io.BytesIO(data)) as img:
                rgb = img.convert("RGB").resize((224, 224))
            arr = np.asarray(rgb, dtype="float32") / 255.0
            batch = np.expand_dims(arr, axis=0)
            probs = model.predict(batch, verbose=0)[0]
            top_idx = np.argsort(probs)[::-1][:3]
            top_predictions = [
                {"label": str(labels[int(i)]), "confidence": round(float(probs[int(i)]) * 100.0, 2)} for i in top_idx
            ]
            best = top_predictions[0]
            crop_name, condition, is_healthy = _parse_label(best["label"])
            row.predicted_label = best["label"]
            row.predicted_crop = crop_name
            row.predicted_condition = condition
            row.is_healthy = is_healthy
            row.confidence = best["confidence"]
            row.status = "completed"
            row.advisory = _advisory_for_label(best["label"])
        except Exception as exc:  # pragma: no cover - optional model path
            row.status = "model_unavailable"
            row.advisory = UNAVAILABLE_ADVISORY + f" (Model loading failed: {exc.__class__.__name__}.)"
    else:
        row.status = "model_unavailable"

    db.add(row)
    db.commit()
    db.refresh(row)
    out = serialize_image(row)
    out["top_predictions"] = top_predictions
    out["model_status"] = status
    out["disclaimer"] = DISCLAIMER
    return out


def list_images(db: Session, user: User, farmer_crop_id: int | None = None) -> list[dict]:
    q = db.query(CropImage).filter(CropImage.user_id == user.id)
    if farmer_crop_id is not None:
        q = q.filter(CropImage.farmer_crop_id == farmer_crop_id)
    rows = q.order_by(CropImage.created_at.desc(), CropImage.id.desc()).all()
    return [serialize_image(r) for r in rows]


def delete_image(db: Session, user: User, image_id: int) -> bool:
    row = db.query(CropImage).filter(CropImage.id == image_id, CropImage.user_id == user.id).first()
    if not row:
        return False
    path = settings.uploads_path / row.filename
    try:
        if path.exists():
            path.unlink()
    except OSError:
        pass
    db.delete(row)
    db.commit()
    return True
