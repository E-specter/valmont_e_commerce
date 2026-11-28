from functools import cache
from typing import Literal
from urllib.parse import urlparse

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # extra="ignore": el .env lleva claves que aún no son campos (p. ej. las de otras tareas).
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    environment: Literal["dev", "test", "prod"] = "dev"
    log_level: str = "INFO"
    database_url: str | None = None
    test_database_url: str | None = None
    # Dónde el backend alcanza Supabase Auth (su JWKS) y qué `iss` llevan los tokens. Son dos
    # porque en producción Auth se alcanza por la red interna y el emisor es la URL pública.
    supabase_url: str | None = None
    supabase_jwt_issuer: str | None = None  # None → f"{supabase_url}/auth/v1"
    # Base de las URL públicas de Storage que ve el navegador (SPEC catalog §6). None → supabase_url
    storage_public_url: str | None = None
    # Sube y borra imágenes (D-019). Salta RLS: SecretStr para que no salga en repr ni en logs.
    supabase_service_role_key: SecretStr | None = None
    # Boutique del recojo en tienda (orders, H-1). Sin secretos; si falta alguno, no hay recojo.
    pickup_store_name: str | None = None
    pickup_store_address: str | None = None
    pickup_store_hours: str | None = None
    # Asistente (SPEC §8.1). La clave solo se lee del entorno; los modelos son configuración.
    openrouter_api_key: SecretStr | None = None
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    assistant_provider: Literal["off", "openrouter", "fake"] = "off"
    assistant_model: str = "anthropic/claude-haiku-5.5"
    assistant_fallback_model: str | None = "anthropic/claude-sonnet-5.5"
    assistant_max_tokens: int = Field(1024, gt=0, le=1024)
    assistant_request_timeout_s: float = Field(20, gt=0)
    assistant_daily_budget_usd: float = Field(5.0, ge=0)
    assistant_user_per_min: int = Field(10, gt=0)
    assistant_user_per_day: int = Field(100, gt=0)
    assistant_global_per_min: int = Field(60, gt=0)
    # USD por millón de tokens (provider.max_price de OpenRouter). None = sin tope.
    assistant_max_price_prompt: float | None = Field(None, ge=0)
    assistant_max_price_completion: float | None = Field(None, ge=0)

    @model_validator(mode="after")
    def _https_base_url(self) -> Settings:
        url = self.openrouter_base_url
        local = url.startswith("http://") and urlparse(url).hostname in ("localhost", "127.0.0.1")
        if not url.startswith("https://") and not (local and self.environment != "prod"):
            raise ValueError("OPENROUTER_BASE_URL debe ser https://")
        return self


@cache
def get_settings() -> Settings:
    return Settings()
