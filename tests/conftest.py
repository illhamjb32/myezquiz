"""Membersihkan akun + data yang dibuat test kontrak setelah seluruh suite selesai."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
PYTHON_CANDIDATES = [
    os.environ.get("EZQUIZ_PYTHON"),
    "C:/Users/ILHAM-PC/AppData/Local/Programs/Python/Python310/python.exe",
]


@pytest.fixture(scope="session", autouse=True)
def _cleanup_test_data():
    yield
    node = os.environ.get("EZQUIZ_NODE", "node")
    result = subprocess.run(
        [node, "scripts/cleanup-test-data.mjs"],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    print(result.stdout.strip() or result.stderr.strip())
