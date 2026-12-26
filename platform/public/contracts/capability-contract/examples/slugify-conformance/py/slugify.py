#!/usr/bin/env python3
"""kaiwu.text.slugify — Python side of the cross-language conformance example.

The algorithm is intentionally identical to `ts/slugify.ts`:
NFKD normalize -> drop combining marks -> lowercase -> collapse non-[a-z0-9] runs into single hyphens -> trim hyphens.
Keep both implementations in sync; the shared suite is the single source of truth for behaviour.

Standalone use (consumed by the cross-language test):

    echo '{"text": "Crème Brûlée"}' | python3 slugify.py
    {"slug": "creme-brulee"}
"""

from __future__ import annotations

import json
import re
import sys
import unicodedata

_NON_ALNUM = re.compile(r"[^a-z0-9]+")


def slugify(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text)
    without_marks = "".join(ch for ch in decomposed if not unicodedata.category(ch).startswith("M"))
    lowered = without_marks.lower()
    return _NON_ALNUM.sub("-", lowered).strip("-")


def handle_slugify(payload: dict) -> dict:
    return {"slug": slugify(payload["text"])}


def main() -> int:
    payload = json.load(sys.stdin)
    json.dump(handle_slugify(payload), sys.stdout, ensure_ascii=False)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
