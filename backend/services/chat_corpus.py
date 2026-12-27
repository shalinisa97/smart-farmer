"""Chatbot knowledge corpus: tokenisation, entity detection, BM25 retrieval and safety checks."""
from __future__ import annotations

import math
import re
from collections import Counter, defaultdict

from backend.services import data_loader

# ---------------------------------------------------------------------------------------------
# Vocabulary & aliases
# ---------------------------------------------------------------------------------------------
GUIDE_SECTIONS = {
    "introduction": "Introduction",
    "suitable_varieties": "Suitable varieties",
    "soil_preparation": "Soil requirements & preparation",
    "land_preparation": "Land preparation",
    "seed_selection": "Seed selection",
    "seed_treatment": "Seed treatment",
    "sowing_method": "Sowing method & time",
    "spacing": "Spacing",
    "irrigation_schedule": "Irrigation schedule",
    "nutrient_management": "Nutrient management (per acre)",
    "fertilizer_guidance": "Fertiliser guidance",
    "weed_management": "Weed management",
    "pest_management": "Pest management (IPM)",
    "disease_prevention": "Disease prevention",
    "growth_stages": "Growth stages & duration",
    "harvesting_methods": "Harvesting",
    "post_harvest_handling": "Post-harvest handling",
    "storage": "Storage",
    "selling_guidance": "Selling guidance",
}

CROP_ALIASES: dict[str, list[str]] = {
    "rice": ["rice", "paddy", "dhan", "chawal", "akki", "nellu"],
    "wheat": ["wheat", "gehun", "gehu", "godhi", "gahu"],
    "maize": ["maize", "corn", "makka", "makai", "makkai", "jowar"],
    "ragi": ["ragi", "finger millet", "mandua", "nachni", "kelvaragu", "ragi millet"],
    "chickpea": ["chickpea", "chana", "bengal gram", "gram", "kabuli", "desi chana", "senagalu", "harbhara"],
    "green_gram": ["green gram", "moong", "mung", "moong dal", "pesalu", "cherupayar", "whole moong"],
    "groundnut": ["groundnut", "peanut", "moongphali", "mungfali", "shengdana", "badam"],
    "soybean": ["soybean", "soya", "soyabean", "soya bean", "bhat"],
    "mustard": ["mustard", "sarson", "sarso", "rai"],
    "cotton": ["cotton", "kapas", "rui"],
    "tomato": ["tomato", "tamatar", "takali"],
    "onion": ["onion", "pyaz", "pyaaz", "kanda", "ulli", "eerulli"],
    "potato": ["potato", "aloo", "alu", "aalugadde", "batata"],
    "chilli": ["chilli", "chili", "chilly", "mirchi", "mirch", "menasinakai", "capsicum"],
}

STOPWORDS = {
    "a", "an", "the", "and", "or", "but", "if", "then", "else", "for", "to", "of", "in", "on", "at", "by", "with",
    "from", "about", "into", "onto", "is", "are", "was", "were", "be", "been", "being", "am", "do", "does", "did",
    "have", "has", "had", "will", "would", "should", "could", "can", "may", "might", "must", "i", "me", "my", "mine",
    "we", "our", "you", "your", "he", "she", "it", "its", "they", "them", "their", "this", "that", "these", "those",
    "what", "which", "who", "whom", "whose", "when", "where", "why", "how", "much", "many", "more", "most", "some",
    "any", "all", "each", "every", "few", "other", "such", "no", "not", "only", "own", "same", "so", "than", "too",
    "very", "just", "also", "there", "here", "now", "up", "out", "off", "over", "under", "again", "once", "please",
    "pls", "plz", "tell", "give", "need", "want", "know", "let", "get", "help", "hai", "hain", "hi", "ho", "hota",
    "hoti", "hote", "ka", "ki", "ke", "ko", "se", "me", "mein", "mai", "main", "aur", "kya", "kaise", "kaisa", "kaisi",
    "kab", "kahan", "kyun", "kyu", "kaun", "kaunsi", "konsi", "konsa", "kitna", "kitni", "kitne", "kar", "karna",
    "karo", "kare", "karen", "krna", "liye", "liya", "mera", "meri", "mere", "mujhe", "muje", "batao", "bata", "bataiye",
    "chahiye", "sakte", "sakta", "sakti", "hoga", "hogi", "honge", "karne", "wala", "wali", "wale", "tha", "thi", "the",
    "karu", "karun", "karta", "karti", "hota", "hain", "hu", "hoon", "tum", "aap", "apna", "apni", "apne",
}

AGRI_TERMS = {
    "farm", "farmer", "farming", "agriculture", "crop", "crops", "cultivation", "cultivate", "grow", "growing", "grows",
    "plant", "plants", "field", "fields", "soil", "mitti", "land", "seed", "seeds", "beej", "sowing", "sow", "sown",
    "transplant", "nursery", "irrigation", "water", "paani", "fertilizer", "fertiliser", "khad", "urea", "dap", "npk",
    "nutrient", "nutrients", "harvest", "harvesting", "yield", "pest", "pests", "disease", "diseases", "insect",
    "insects", "worm", "weeds", "weed", "spray", "spraying", "pesticide", "fungicide", "insecticide", "organic",
    "compost", "manure", "kisan", "mandi", "market", "price", "prices", "rate", "rates", "weather", "rain", "rainfall",
    "monsoon", "temperature", "humidity", "drought", "flood", "harvest", "storage", "store", "sell", "selling",
    "profit", "income", "loan", "subsidy", "scheme", "insurance", "kvk", "krishi", "fasal", "fasal", "kheti", "khet",
    "bhav", "daam", "mausam", "barish", "baarish", "bimari", "keeda", "keede", "kida", "patti", "leaves", "leaf",
    "yellow", "storage", "arrivals", "mandi", "wholesale", "retail", "grain", "cereal", "pulse", "vegetable", "spice",
    "kharif", "rabi", "zaid", "season", "soil test", "organic", "drip", "sprinkler", "subsidy", "pm-kisan", "pm kisan",
    "english", "hindi", "kannada", "language", "crop rotation", "sowing date", "rabi", "kharif",
}

CROP_QUESTIONS_HINT = ["crop", "grow", "sow", "sowing", "variety", "varieties", "duration", "harvest", "soil", "water",
                        "irrigation", "fertilizer", "fertiliser", "spacing", "seed rate", "weed", "pest", "disease",
                        "yield", "storage", "stage", "when", "how"]

MAX_MESSAGE_CHARS = 1200
HISTORY_TURNS_FOR_LLM = 6
MIN_RETRIEVAL_SCORE = 1.6


def word_re(phrase: str) -> str:
    return r"\b" + re.escape(phrase).replace(r"\ ", r"\s+") + r"\b"


def normalize_text(text: str) -> str:
    cleaned = re.sub(r"[^a-z0-9\s]", " ", (text or "").lower())
    return " " + re.sub(r"\s+", " ", cleaned).strip() + " "


def stem(word: str) -> str:
    if len(word) > 4 and word.endswith("ies"):
        return word[:-3] + "y"
    if len(word) > 4 and word.endswith("es") and not word.endswith(("ses", "xes", "zes")):
        return word[:-2]
    if len(word) > 3 and word.endswith("s") and not word.endswith("ss"):
        return word[:-1]
    return word


def tokenize(text: str, drop_stop: bool = True) -> list[str]:
    words = re.findall(r"[a-z0-9]+", (text or "").lower())
    out = []
    for w in words:
        if drop_stop and (w in STOPWORDS or (len(w) < 2 and not w.isdigit())):
            continue
        out.append(stem(w))
    return out


# ---------------------------------------------------------------------------------------------
# Entity detection
# ---------------------------------------------------------------------------------------------
def detect_crop(text: str) -> str | None:
    t = normalize_text(text)
    for slug, aliases in CROP_ALIASES.items():
        for alias in aliases:
            if re.search(word_re(alias), t):
                return slug
    return None


def detect_market(text: str) -> str | None:
    t = normalize_text(text)
    for name in data_loader.market_config()["markets"]:
        if re.search(word_re(name.lower()), t):
            return name
    return None


def detect_threat(text: str) -> str | None:
    t = normalize_text(text)
    for threat in data_loader.threats():
        names = [threat["name"].lower()]
        base = re.sub(r"\(.*?\)", " ", threat["name"].lower())
        names.append(base)
        names.extend(p.strip() for p in re.findall(r"\(([^)]+)\)", threat["name"].lower()))
        for n in names:
            n = re.sub(r"\s+", " ", n).strip()
            if not n or len(n) < 4:
                continue
            if re.search(word_re(n), t):
                return threat["code"]
    return None


def detect_season(text: str) -> str | None:
    t = normalize_text(text)
    if re.search(r"\bkharif\b|\bmonsoon\s+(crop|season|sowing)\b", t):
        return "kharif"
    if re.search(r"\brabi\b|\bwinter\s+(crop|season|sowing)\b", t):
        return "rabi"
    if re.search(r"\bzaid\b|\bsummer\s+(crop|season|sowing)\b", t):
        return "zaid"
    return None


def detect_month(text: str) -> int | None:
    t = (text or "").lower()
    for i, name in enumerate(
        ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"], start=1
    ):
        if re.search(rf"\b{name}\b", t) or re.search(rf"\b{name[:3]}\b", t):
            return i
    return None


# ---------------------------------------------------------------------------------------------
# Safety gate: pesticide product recommendations & chemical doses
# ---------------------------------------------------------------------------------------------
_CHEM = re.compile(
    r"\b(pesticide|pesticides|insecticide|insecticides|fungicide|fungicides|herbicide|herbicides|weedicide|weedicides|"
    r"bactericide|nematicide|miticide|chemical|chemicals|dawa|dawai|dava|dawaai|davai|zeher|spray|spraying|sprays|"
    r"chhidkav|fawwar|spray\s+kar\w*)\b"
)
_DOSAGE = [
    re.compile(r"\b\d+(\.\d+)?\s*(ml|millilit\w*|litre|liter|ltr|gram|gm|g|kg|cc|capful|pump|tablet|sachet|packet)\b"),
    re.compile(r"\b(per|/|in|for|each)\s*(litre|liter|ltr|acre|hectare|ha|pump|tank|15\s*litre|16\s*litre|20\s*litre)\b"),
    re.compile(r"\b(how\s+much|how\s+many|kitna|kitni|kitne|dose|doses|dosage|quantity|matra|maatra|measure|measurement)\b"),
    re.compile(r"\b(mix|mixture|dilute|dilution|ghol|solution|banane\s+ka\s+tarika)\b"),
]
_PRODUCT = [
    re.compile(
        r"\b(which|what|best|recommend|suggest|name|kaun|kaunsi|konsi|konsa|prefer|top)\b.{0,45}\b"
        r"(pesticide|insecticide|fungicide|herbicide|weedicide|miticide|chemical|dawa|dawai|medicine|spray)\b"
    ),
    re.compile(
        r"\b(pesticide|insecticide|fungicide|herbicide|weedicide|miticide|dawa|dawai|chemical)\b.{0,45}\b"
        r"(name|brand|company|product|recommend|suggest|batao|kaunsi|konsi|which|what|best|use\s+k)\w*"
    ),
    re.compile(r"\b(brand|company|product)\b.{0,30}\b(pesticide|insecticide|fungicide|herbicide|dawa|spray)\b"),
    re.compile(r"\b(pesticide|insecticide|fungicide)\s+(for|against)\b"),
]
_UNIT_DOSE = re.compile(r"\b\d+(\.\d+)?\s*(ml|millilit\w*|cc)\b")
_PER_CONTAINER = re.compile(r"\b(per|/|in)\s*(litre|liter|ltr|pump|tank)\b")

# Common pesticide / fungicide / herbicide active ingredients sold in India. Asking for a dose, mix or
# product name for any of these is a pesticide query even when the word "pesticide" itself is absent.
_ACTIVE_INGREDIENT = re.compile(
    r"\b("
    r"imidacloprid|thiamethoxam|acetamiprid|clothianidin|dinotefuran|"
    r"chlorpyrifos|profenofos|monocrotophos|quinalphos|triazophos|ethion|malathion|dimethoate|acephate|phorate|"
    r"dichlorvos|parathion|phosmet|fenitrothion|"
    r"cypermethrin|permethrin|deltamethrin|cyhalothrin|bifenthrin|fenvalerate|esfenvalerate|allethrin|"
    r"fipronil|cartap|thiodicarb|methomyl|carbaryl|carbofuran|indoxacarb|spinosad|spinetoram|emamectin|"
    r"abamectin|milbemectin|ivermectin|chlorantraniliprole|cyantraniliprole|flubendiamide|"
    r"buprofezin|diafenthiuron|spiromesifen|spirotetramat|flonicamid|pymetrozine|fenazaquin|propargite|dicofol|"
    r"hexythiazox|etoxazole|bifenazate|azadirachtin|neem\s+oil|"
    r"mancozeb|zineb|maneb|captan|thiram|carbendazim|benomyl|hexaconazole|propiconazole|tebuconazole|"
    r"difenoconazole|triadimefon|penconazole|myclobutanil|flusilazole|bitertanol|tricyclazole|kresoxim[\s-]?methyl|"
    r"azoxystrobin|trifloxystrobin|pyraclostrobin|metalaxyl|mefenoxam|cymoxanil|dimethomorph|iprovalicarb|"
    r"fosetyl[\s-]?al|copper\s+oxychloride|copper\s+hydroxide|bordeaux(?:\s+mixture)?|streptocycline|streptomycin|"
    r"validamycin|kasugamycin|"
    r"glyphosate|paraquat|diquat|pendimethalin|pretilachlor|butachlor|atrazine|simazine|metribuzin|oxyfluorfen|"
    r"quizalofop|fenoxaprop|clodinafop|2,4[\s-]?d(?:\s+amine)?|metsulfuron|chlorimuron|"
    r"imazethapyr|bispyribac|pyrazosulfuron|ethoxysulfuron|"
    r"aluminium\s+phosphide|zinc\s+phosphide|naphthalene|"
    r"bacillus\s+thuringiensis|wetting\s+agent|sticker|surfactant|spreader"
    r")\b"
)


def safety_check(text: str) -> bool:
    """True when the message asks for a pesticide product recommendation or a chemical dose/mix."""
    t = (text or "").lower()
    chem = bool(_CHEM.search(t) or _ACTIVE_INGREDIENT.search(t))
    dosage = any(p.search(t) for p in _DOSAGE)
    product = any(p.search(t) for p in _PRODUCT)
    if chem and (dosage or product or _UNIT_DOSE.search(t) or _PER_CONTAINER.search(t)):
        return True
    # Explicit dose units per container even if the product/brand is not recognised as a word.
    if _UNIT_DOSE.search(t) and _PER_CONTAINER.search(t):
        return True
    if re.search(r"\b(how\s+to|kaise)\s+(spray|use)\s+\w+\s+(for|on|in)\b", t) and _UNIT_DOSE.search(t):
        return True
    # Named active ingredient with any "how much / mix / dose" phrasing.
    if _ACTIVE_INGREDIENT.search(t) and re.search(r"\b(dose|doses|dosage|dose\s+per|mix|mixture|dilute|dilution|ghol)\b", t):
        return True
    return False


def has_agri_signal(text: str, tokens: list[str]) -> bool:
    norm = normalize_text(text)
    if detect_crop(text) or detect_market(text) or detect_season(text) or detect_threat(text):
        return True
    for w in tokens:
        if w in AGRI_TERMS or stem(w) in AGRI_TERMS:
            return True
    if re.search(r"\b(leaf|leaves|patti|pattiyan|yellowing|wilting|wilting|rot|blight|rust|mildew|borer|aphid|thrips|whitefly|chlorosis)\b", norm):
        return True
    if re.search(r"\b(krishi|kisan|fasal|khet|mandi|bhav|mausam|barish|mitti|khad|beej|sinchai|paidawar|upaj|farming|agriculture)\b", norm):
        return True
    return False


# ---------------------------------------------------------------------------------------------
# Corpus
# ---------------------------------------------------------------------------------------------
def _crop_profile_text(crop: dict) -> str:
    lines = [
        f"{crop['name']} grows in seasons: {', '.join(crop.get('seasons', []))}.",
        f"Sowing window: {crop.get('sowing_window', '')} Harvest window: {crop.get('harvest_window', '')}.",
        f"Crop duration: about {crop.get('duration_min_days')}–{crop.get('duration_max_days')} days depending on variety and conditions.",
        f"Suitable soils: {', '.join(s.replace('_', ' ') for s in crop.get('soil_types', []))}; soil pH {crop.get('ph_min')}–{crop.get('ph_max')}.",
        f"Temperature range {crop.get('temp_min_c')}–{crop.get('temp_max_c')} °C and seasonal rainfall {crop.get('rainfall_min_mm')}–{crop.get('rainfall_max_mm')} mm.",
        f"Water requirement: {crop.get('water_requirement')}. Critical irrigation stages: {', '.join(crop.get('irrigation_critical', []))}.",
        f"Seed rate: {crop.get('seed_rate', '')} Spacing: {crop.get('spacing', '')}",
        f"Nutrient note: {crop.get('npk_note', '')}",
        f"Indicative yield: {crop.get('yield_min')}–{crop.get('yield_max')} quintals per acre ({crop.get('yield_note', '')}). These are indicative ranges, not a guarantee.",
        f"Main producing states in the knowledge base: {', '.join(crop.get('states', []))}.",
        f"Key risks: {'; '.join(crop.get('risks', []))}.",
    ]
    return " ".join(lines)


def build_corpus() -> list[dict]:
    docs: list[dict] = []
    for slug, crop in data_loader.crops_by_slug().items():
        guide = crop.get("guide") or {}
        for key, label in GUIDE_SECTIONS.items():
            text = guide.get(key)
            if not text:
                continue
            docs.append(
                {
                    "id": f"guide:{slug}:{key}",
                    "type": "guide",
                    "title": f"{crop['name']} cultivation guide — {label}",
                    "category": "Cultivation guide",
                    "tags": [slug, crop["name"], label, key.replace("_", " ")],
                    "text": f"{text}",
                    "crop": slug,
                    "crops": [slug],
                    "section": key,
                    "url": f"/cultivation-guide?crop={slug}&section={key}",
                }
            )
        docs.append(
            {
                "id": f"profile:{slug}",
                "type": "profile",
                "title": f"{crop['name']} — crop profile (climate, soil, water, duration, yield range)",
                "category": "Crop profile",
                "tags": [slug, crop["name"], "profile", "requirement", "duration", "yield", "season", "soil", "ph", "temperature", "rainfall", "water", "spacing", "seed rate", "harvest", "sowing window"],
                "text": _crop_profile_text(crop),
                "crop": slug,
                "crops": [slug],
                "section": "profile",
                "url": f"/crop-selection?crop={slug}",
            }
        )
    crops = data_loader.crops_by_slug()
    for t in data_loader.threats():
        codes = t.get("crops") or []
        generic = "*" in codes
        crop_names = "all crops" if generic else ", ".join(crops[c]["name"] for c in codes if c in crops)
        parts = [
            f"{t['name']} ({t['category']}) — affects {crop_names}.",
            t.get("summary", ""),
            "Symptoms: " + "; ".join(t.get("symptoms") or []) + ".",
            "Causes: " + "; ".join(t.get("causes") or []) + ".",
            "Prevention: " + "; ".join(t.get("prevention") or []) + ".",
            "Next steps: " + "; ".join(t.get("next_steps") or []) + ".",
            f"Usual risk window: day {t.get('stage_from')}–{t.get('stage_to')} after sowing.",
            t.get("condition_notes", ""),
        ]
        single = codes[0] if len(codes) == 1 and not generic else None
        url = f"/threats?threat={t['code']}" + (f"&crop={single}" if single else "")
        docs.append(
            {
                "id": f"threat:{t['code']}",
                "type": "threat",
                "title": f"{t['name']} — {t['category']} ({'general' if generic else crop_names})",
                "category": "Crop threat library",
                "tags": [t["name"], t["category"], "pest", "disease", "symptom", "prevention"] + ([single] if single else []),
                "text": " ".join(p for p in parts if p and p.strip()),
                "crop": single,
                "crops": [] if generic else list(codes),
                "threat_code": t["code"],
                "url": url,
            }
        )
    for d in data_loader.knowledge_docs():
        docs.append(
            {
                "id": f"kb:{d['id']}",
                "type": "knowledge",
                "title": d["title"],
                "category": d.get("category", "Knowledge"),
                "tags": list(d.get("tags") or []),
                "text": d["content"],
                "crop": None,
                "crops": [],
                "kb_id": d["id"],
                "url": None,
            }
        )
    return docs


class BM25Index:
    def __init__(self, docs: list[dict], k1: float = 1.5, b: float = 0.75):
        self.docs = docs
        self.k1 = k1
        self.b = b
        self.tokens = [tokenize(d["title"] + " " + " ".join(d.get("tags", [])) + " " + d["text"]) for d in docs]
        self.doc_len = [len(t) for t in self.tokens]
        self.avgdl = (sum(self.doc_len) / len(docs)) if docs else 1.0
        self.N = len(docs)
        self.postings: dict[str, list[tuple[int, int]]] = defaultdict(list)
        df: Counter = Counter()
        for i, toks in enumerate(self.tokens):
            counts = Counter(toks)
            for w, c in counts.items():
                self.postings[w].append((i, c))
                df[w] += 1
        self.idf = {w: math.log(1.0 + (self.N - n + 0.5) / (n + 0.5)) for w, n in df.items()}
        self.vocab = set(df)

    @staticmethod
    def _crop_match(doc: dict, crop: str | None, include_generic: bool = True) -> bool:
        if not crop:
            return True
        if doc.get("crop") == crop or crop in (doc.get("crops") or []):
            return True
        if include_generic and doc["type"] in ("knowledge", "profile"):
            if doc["type"] == "profile":
                return doc.get("crop") == crop
            return True
        if include_generic and doc["type"] == "threat" and not doc.get("crops") and doc.get("crop") is None:
            return True  # generic threats that apply to all crops
        return False

    def search(
        self,
        query: str | list[str],
        top_k: int = 5,
        crop: str | None = None,
        types: tuple[str, ...] | None = None,
        include_generic: bool = True,
        categories: tuple[str, ...] | None = None,
        dedupe_key: str | None = None,
    ) -> list[tuple[float, dict]]:
        qtokens = tokenize(query) if isinstance(query, str) else query
        scores: dict[int, float] = defaultdict(float)
        for w in qtokens:
            if w not in self.postings:
                continue
            idf = self.idf[w]
            for i, tf in self.postings[w]:
                dl = self.doc_len[i] or 1
                denom = tf + self.k1 * (1 - self.b + self.b * dl / self.avgdl)
                scores[i] += idf * (tf * (self.k1 + 1)) / denom
        results: list[tuple[float, dict]] = []
        seen: set = set()
        for i, s in scores.items():
            doc = self.docs[i]
            if types and doc["type"] not in types:
                continue
            if categories and doc.get("category") not in categories:
                continue
            if not self._crop_match(doc, crop, include_generic):
                continue
            if doc["type"] == "threat" and crop and not include_generic:
                # crop-specific threats only (generic '*' threats have empty crops)
                if crop not in (doc.get("crops") or []):
                    continue
            if doc["type"] == "threat" and crop and include_generic:
                # a threat linked to several crops only matches crops in its list (or is generic)
                if (doc.get("crops") or []) and crop not in doc["crops"]:
                    continue
            if dedupe_key:
                key = doc.get(dedupe_key)
                if key is not None and key in seen:
                    continue
                if key is not None:
                    seen.add(key)
            results.append((round(s, 3), doc))
        results.sort(key=lambda x: -x[0])
        return results[:top_k]


_INDEX: BM25Index | None = None


def get_index() -> BM25Index:
    global _INDEX
    if _INDEX is None:
        _INDEX = BM25Index(build_corpus())
    return _INDEX


def reset_index() -> None:
    global _INDEX
    _INDEX = None


# ---------------------------------------------------------------------------------------------
# Helpers shared by the answer engine
# ---------------------------------------------------------------------------------------------
def source_from_doc(doc: dict) -> dict:
    return {
        "title": doc["title"],
        "type": doc["type"],
        "category": doc.get("category"),
        "url": doc.get("url"),
        "detail": None,
    }


def page_source(title: str, url: str, category: str = "Smart Farmer page") -> dict:
    return {"title": title, "type": "page", "category": category, "url": url, "detail": None}


def dedupe_sources(sources: list[dict]) -> list[dict]:
    seen = set()
    out = []
    for s in sources:
        key = (s.get("title"), s.get("url"))
        if key in seen:
            continue
        seen.add(key)
        out.append({k: v for k, v in s.items() if k != "detail"})
    return out[:5]


def trim_text(text: str, limit: int = 750) -> str:
    text = re.sub(r"\s+", " ", text or "").strip()
    if len(text) <= limit:
        return text
    cut = text[:limit]
    idx = max(cut.rfind(". "), cut.rfind("? "), cut.rfind("! "))
    if idx > limit * 0.55:
        return cut[: idx + 1]
    return cut.rstrip() + "…"


def short_crop_name(crop: dict) -> str:
    return crop["name"].split(" (")[0]
