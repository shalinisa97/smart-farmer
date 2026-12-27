"""Application configuration. Secrets are read from the environment / .env only."""
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = ROOT_DIR / "backend"
DATA_DIR = ROOT_DIR / "data"
ML_DIR = ROOT_DIR / "ml"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ROOT_DIR / ".env"), env_file_encoding="utf-8", extra="ignore"
    )

    app_name: str = "Smart Farmer API"
    environment: str = "development"
    secret_key: str = "smart-farmer-dev-secret-change-in-production"
    access_token_expire_minutes: int = 60 * 24 * 7
    database_url: str = ""
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:4173,http://127.0.0.1:4173,http://localhost:8000,http://127.0.0.1:8000,"
        "https://shalinisa97.github.io"
    )

    # Weather (Open-Meteo: free, no key required, includes India coverage)
    weather_live_enabled: bool = True
    weather_timeout_seconds: float = 8.0

    # Market data (data.gov.in / AGMARKNET). Without a key, a clearly-labelled demo dataset is used.
    market_live_enabled: bool = True
    data_gov_api_key: str = ""
    data_gov_resource_id: str = "9ef84268-d588-465a-a308-a864a43d0070"
    data_gov_timeout_seconds: float = 12.0
    market_demo_days: int = 750

    # LLM for the agriculture chatbot. Without a key a deterministic retrieval engine answers.
    llm_api_key: str = ""
    llm_base_url: str = "https://api.openai.com/v1"
    llm_model: str = "gpt-4o-mini"
    llm_timeout_seconds: float = 40.0

    # Optional leaf image classifier (MobileNetV2 / PlantVillage transfer learning)
    disease_model_path: str = ""
    disease_labels_path: str = ""

    # Storage
    upload_dir: str = ""
    seed_demo_user: bool = True

    # Market intelligence thresholds & assumptions (configurable)
    price_slight_threshold_pct: float = 0.5
    price_trend_threshold_pct: float = 2.0
    default_transport_rate: float = 1.6  # INR per quintal per km (editable assumption)
    default_loading_cost: float = 30.0  # INR per quintal
    default_market_charge_pct: float = 2.0  # % of gross value

    @property
    def sql_database_url(self) -> str:
        if self.database_url:
            url = self.database_url
            if url.startswith("postgres://"):
                url = url.replace("postgres://", "postgresql+psycopg://", 1)
            return url
        return f"sqlite:///{(BACKEND_DIR / 'smart_farmer.db').as_posix()}"

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def uploads_path(self) -> Path:
        p = Path(self.upload_dir) if self.upload_dir else BACKEND_DIR / "uploads"
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def disease_model_file(self) -> Path:
        if self.disease_model_path:
            return Path(self.disease_model_path)
        return ML_DIR / "disease_detection" / "artifacts" / "plant_disease_mobilenetv2.keras"

    @property
    def disease_labels_file(self) -> Path:
        if self.disease_labels_path:
            return Path(self.disease_labels_path)
        return ML_DIR / "disease_detection" / "artifacts" / "labels.json"

    @property
    def llm_enabled(self) -> bool:
        return bool(self.llm_api_key.strip())

    @property
    def data_gov_enabled(self) -> bool:
        return bool(self.data_gov_api_key.strip()) and self.market_live_enabled

    @property
    def weather_live(self) -> bool:
        return self.weather_live_enabled

    @property
    def demo_market_source(self) -> str:
        return "Smart Farmer demonstration dataset (simulated)"


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
