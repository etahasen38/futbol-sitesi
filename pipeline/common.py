"""Ortak yardımcılar: HTTP, takım kimliği, atomik yazma."""
from __future__ import annotations

import logging
import os
import re
import threading
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pandas as pd
import requests

import config

log = logging.getLogger("pipeline")


class SourceError(Exception):
    """Kaynak yanıt vermedi ya da kullanılamaz veri döndürdü."""


class RateLimitError(SourceError):
    """Kaynak HTTP 429 döndürdü."""


def setup_logging() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)-7s %(message)s")


def http_get(url: str, params: dict | None = None) -> requests.Response:
    """GET; geçici hatalarda yeniden dener, sonunda SourceError fırlatır."""
    error: SourceError = SourceError(f"{url}: denenmedi")
    for attempt in range(config.HTTP_RETRIES):
        wait = config.HTTP_BACKOFF * 2**attempt
        try:
            r = requests.get(url, params=params, timeout=config.HTTP_TIMEOUT,
                             headers={"User-Agent": "Mozilla/5.0 (compatible; elo-pipeline/1.0)"})
        except requests.RequestException as e:
            error = SourceError(f"{url}: {type(e).__name__}")
        else:
            if r.status_code == 200:
                return r
            if r.status_code == 429:
                error = RateLimitError(f"{url}: rate limit (HTTP 429)")
                retry_after = r.headers.get("Retry-After", "")
                if retry_after.isdigit():
                    wait = int(retry_after)
                    if wait > config.MAX_RETRY_AFTER:
                        raise error
            else:
                error = SourceError(f"{url}: HTTP {r.status_code}")
                if r.status_code < 500:
                    raise error
        if attempt < config.HTTP_RETRIES - 1:
            time.sleep(wait)
    raise error


def get_json(url: str, params: dict | None = None) -> dict:
    try:
        return http_get(url, params).json()
    except ValueError as e:
        raise SourceError(f"{url}: geçersiz JSON") from e


def get_many(jobs: list, fetch) -> tuple[dict, dict]:
    """`fetch(iş)` çağrılarını sınırlı sayıda iş parçacığıyla yapar: (sonuçlar, hatalar).

    Kaynak 429 döndürürse kalan işler hiç istenmez; bir sonraki çalıştırma kaldığı yerden sürer.
    """
    results, errors = {}, {}
    limited = threading.Event()

    def run(job):
        if limited.is_set():
            raise RateLimitError("rate limit nedeniyle istenmedi")
        try:
            return fetch(job)
        except RateLimitError:
            limited.set()
            raise

    with ThreadPoolExecutor(config.HTTP_WORKERS) as pool:
        futures = {job: pool.submit(run, job) for job in jobs}
        for job, future in futures.items():
            try:
                results[job] = future.result()
            except SourceError as e:
                errors[job] = e
    return results, errors


def slugify(text: str) -> str:
    text = text.replace("ı", "i").replace("ø", "o").replace("Ø", "O").replace("ß", "ss").replace("ł", "l").replace("đ", "d")
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", text.replace("'", "")).strip("-")


def write_csv_atomic(df: pd.DataFrame, path: Path) -> None:
    """Yarım dosya bırakmaz: önce geçici dosyaya yazar, sonra yerine koyar."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    df.to_csv(tmp, index=False)
    os.replace(tmp, path)
