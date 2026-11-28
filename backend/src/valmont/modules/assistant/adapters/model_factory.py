from valmont.modules.assistant.adapters.fake_model import DeterministicFakeModel
from valmont.modules.assistant.adapters.openrouter_model import OpenRouterModel
from valmont.modules.assistant.application import LanguageModel
from valmont.shared.config import Settings


def get_language_model(settings: Settings) -> LanguageModel | None:
    """`None` = asistente apagado o sin clave: el turno responde degradado (R9, R13)."""
    if settings.assistant_provider == "fake":
        if settings.environment == "prod":
            raise RuntimeError("ASSISTANT_PROVIDER=fake no se permite con ENVIRONMENT=prod")
        return DeterministicFakeModel()
    if settings.assistant_provider != "openrouter":
        return None
    key = (
        settings.openrouter_api_key.get_secret_value().strip()
        if settings.openrouter_api_key
        else ""
    )
    if not key:
        return None
    return OpenRouterModel(
        key,
        base_url=settings.openrouter_base_url,
        model=settings.assistant_model,
        fallback_model=settings.assistant_fallback_model,
        max_tokens=settings.assistant_max_tokens,
        timeout_s=settings.assistant_request_timeout_s,
        max_price_prompt=settings.assistant_max_price_prompt,
        max_price_completion=settings.assistant_max_price_completion,
    )
