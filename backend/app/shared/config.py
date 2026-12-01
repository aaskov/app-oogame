"""Settings from the environment (docs/adr/0104, 0105). Architect-owned (CODEOWNERS)."""

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str
    jwt_secret: str
    jwt_expires_minutes: int = 60
    cors_origins: list[str] = ["http://localhost:3000"]
    session_cookie_name: str = "session"
    session_cookie_secure: bool = False
    # Multiplies each production (docs/adr/0111). Set GAME_SPEED=100 in development
    # to see production at once.
    game_speed: float = Field(default=1.0, gt=0)
    # The size of the universe (docs/adr/0118). Each system has 15 positions.
    galaxies: int = Field(default=1, ge=1)
    systems_per_galaxy: int = Field(default=50, ge=1)
    # The fleets in flight that each player can have at one time (docs/adr/0119).
    max_fleets: int = Field(default=3, ge=1)


@lru_cache
def get_settings() -> Settings:
    return Settings()  # pyright: ignore[reportCallIssue] -- the values come from the environment.
