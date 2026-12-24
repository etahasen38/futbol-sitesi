import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import config  # noqa: E402


@pytest.fixture(autouse=True)
def sandbox(tmp_path, monkeypatch):
    """Testler gerçek veri dosyalarına ve ağa dokunmaz."""
    for name in ("HISTORY_CSV", "FIXTURES_CSV", "PLAYERS_CSV", "STATUS_JSON", "PLAYERS_SEED_CSV",
                 "PLAYER_HISTORY_CSV"):
        monkeypatch.setattr(config, name, tmp_path / getattr(config, name).name)
    monkeypatch.setattr(config, "DATA_DIR", tmp_path)
    monkeypatch.setattr(config, "OUTPUT_DIR", tmp_path / "out")
    monkeypatch.setattr(config, "CURRENT_SEASON", 2026)
    monkeypatch.setattr(config, "HISTORY_SEASONS", [2025])
    monkeypatch.setattr(config, "HTTP_BACKOFF", 0)
    monkeypatch.setattr(config, "REQUEST_PAUSE", 0)
    monkeypatch.setattr(config, "LEAGUES", {
        "T1": config.League("T1", "TUR-1", "Test Lig", 0.75, "tur.1", "espn", 2,
                            1400, 0, "head_to_head")})
