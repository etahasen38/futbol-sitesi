import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import config  # noqa: E402

GALATASARAY, FENERBAHCE = 1, 2


@pytest.fixture(autouse=True)
def sandbox(tmp_path, monkeypatch):
    """Testler gerçek cache'e ve ağa dokunmaz; iki takımlı bir lig ile bir kupa kullanır."""
    league = config.League("T1", "TUR-1", "Test Lig", "Türkiye", "tur.1", 2, 0, "head_to_head", 100_000_000, 1.0)
    cup = config.CUPS["UCL"]
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path / "cache")
    for name in ("MATCHES_DIR", "LINEUPS_DIR", "TEAMS_CSV", "PLAYERS_CSV", "SQUADS_CSV", "NATIONAL_DIR", "STATS_DIR", "INTERVENTIONS_DIR", "INCIDENTS_CSV", "SNAPSHOTS_DIR"):
        monkeypatch.setattr(config, name, tmp_path / "cache" / getattr(config, name).name)
    monkeypatch.setattr(config, "OUTPUT_DIR", tmp_path / "out")
    monkeypatch.setattr(config, "CURRENT_SEASON", 2026)
    monkeypatch.setattr(config, "FIRST_SEASON", 2025)
    monkeypatch.setattr(config, "HISTORY_SEASONS", [2025])
    monkeypatch.setattr(config, "LINEUP_SEASONS", [2025, 2026])
    monkeypatch.setattr(config, "HTTP_BACKOFF", 0)
    monkeypatch.setattr(config, "HTTP_WORKERS", 1)
    monkeypatch.setattr(config, "LEAGUES", {"TUR-1": league})
    monkeypatch.setattr(config, "LEGACY_LEAGUES", ("TUR-1",))
    monkeypatch.setattr(config, "ANCHOR_LEAGUE", "TUR-1")
    monkeypatch.setattr(config, "CUPS", {"UCL": cup})
    monkeypatch.setattr(config, "COMPETITIONS", {"TUR-1": league, "UCL": cup})
