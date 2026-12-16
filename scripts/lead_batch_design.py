"""Owner-only private read-only browser evidence; no Google Maps scrape or paid API."""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
import json
import os
import re
import subprocess
from urllib.parse import urlsplit
from urllib.robotparser import RobotFileParser

CHECKER = "design-ux-v1"
BOT = "WebactueelDesignchecker"
GOALS = frozenset({15, 100, 200, 300})
ALLOWED = frozenset({"BEVESTIGD", "NIET_VERIFIEERBAAR", "NOT_RUN"})


def robots_gate(url, *, fetch=None):
    """Default deny on robots failures, no form/API requests."""
    if fetch is None:
        from safe_http import fetch_text
        fetch = fetch_text
    try:
        parsed = urlsplit(url)
        if (parsed.scheme not in {"https", "http"} or not parsed.hostname or
                parsed.username or parsed.password or parsed.port not in (None, 80, 443)
                or parsed.query or parsed.fragment):
            return "invalid_official_url"
        base = parsed.scheme + "://" + parsed.netloc
        response = fetch(base + "/robots.txt", timeout=12, max_bytes=100_000,
                         headers={"User-Agent": BOT})
        final = urlsplit(response.url)
        if not final.hostname or final.hostname.removeprefix("www.") != parsed.hostname.removeprefix("www."):
            return "robots_cross_origin"
        if response.status == 404:
            return None
        if response.status != 200:
            return "robots_unavailable"
        policy = RobotFileParser()
        policy.parse(str(response.body).splitlines())
        return None if policy.can_fetch(BOT, url) else "robots_disallowed"
    except Exception:
        return "robots_unavailable"


def merge_reports(records, gated, browser_results):
    """Exact-match report binding; no accidental data leaks or fake successes."""
    if len(records) != len(gated) or not isinstance(browser_results, list):
        raise RuntimeError("private_design_shape_invalid")
    keys = {x["record_key"] for x in records}
    if len(keys) != len(records):
        raise RuntimeError("private_design_duplicate_source")
    actual = {}
    for row in browser_results:
        if not isinstance(row, dict) or row.get("key") not in keys or row["key"] in actual:
            raise RuntimeError("private_design_browser_identity_invalid")
        actual[row["key"]] = row
    expected = {rec["record_key"] for rec, reason in zip(records, gated) if reason is None}
    if set(actual) != expected:
        raise RuntimeError("private_design_browser_readback_incomplete")
    merged = []
    for record, reason in zip(records, gated):
        k = record["record_key"]
        if reason:
            merged.append((k, "NOT_RUN", {"reason": reason,
                "rendered_ux": "NOT_RUN",
                "booking_conversions": "NOT_RUN",
                "google_reviews": "NOT_RUN_GOOGLE_MAPS_SOURCE",
                "paid_ahrefs_units": 0}))
            continue
        data = dict(actual[k])
        data.pop("key", None)
        status = data.pop("status", None)
        if status not in ALLOWED:
            raise RuntimeError("private_design_status_invalid")
        if data.get("paid_ahrefs_units", 0) != 0:
            raise RuntimeError("private_design_paid_api_invalid")
        merged.append((k, status, data))
    return merged


def run(*, session=None, robots_fetch=None, browser_runner=None):
    from approved_handoff import _read_history
    from fast_website_evidence import _read as evidence_read
    from lead_batch_technical import select_verified, store_private_evidence
    from leads_chat_command import requested_goal, validate
    from private_candidate_handoff import SHEET_ID, authorized_writer

    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text(encoding="utf-8"))
    goal = requested_goal(validate(event, event_name=os.environ.get("GITHUB_EVENT_NAME")))
    run_id = os.environ.get("GITHUB_RUN_ID", "")
    if (goal not in GOALS or os.environ.get("EXPECTED_LEAD_GOAL") != str(goal)
            or not re.fullmatch(r"[0-9]{1,20}", run_id)
            or os.environ.get("GITHUB_RUN_ATTEMPT") != "1"):
        raise RuntimeError("private_design_owner_gate_invalid")
    conn = session or authorized_writer()
    base = "https://sheets.googleapis.com/v4/spreadsheets/" + SHEET_ID
    def load():
        return select_verified(_read_history(conn, base),
                    evidence_read(conn, "WebsiteEvidence!A1:N2200"), run_id, goal)
    records = load()
    with ThreadPoolExecutor(max_workers=4) as pool:
        gated = list(pool.map(lambda item: robots_gate(item["url"], fetch=robots_fetch),
                              records))
    ready = [{"key":r["record_key"],"url":r["url"]}
             for r, reason in zip(records, gated) if reason is None]
    if browser_runner is None:
        def browser_runner(batch):
            if not batch:
                return []
            source = Path(__file__).with_name("lead-batch-dom.mjs")
            # Browser child process receives NO Sheets keys, GitHub token or other secrets.
            browser_env = {key: os.environ[key] for key in
                           ("PATH", "HOME", "TMPDIR", "PLAYWRIGHT_BROWSERS_PATH")
                           if key in os.environ}
            result = subprocess.run(
                ["node", str(source)], input=json.dumps(batch), env=browser_env,
                capture_output=True, text=True, timeout=158*60, check=False)
            if result.returncode != 0:
                raise RuntimeError("private_browser_runtime_failed")
            report = json.loads(result.stdout)
            if not isinstance(report.get("results"), list):
                raise RuntimeError("private_browser_result_unavailable")
            return report["results"]
    browser = browser_runner(ready)
    combined = merge_reports(records, gated, browser)
    if load() != records:
        raise RuntimeError("private_design_source_changed")
    stamp = datetime.now(timezone.utc).isoformat()
    rows = [[run_id, item["record_key"], item["source_sha256"],
             CHECKER, stamp, status,
             json.dumps(facts, sort_keys=True, ensure_ascii=True, separators=(",",":"))]
            for item, (_, status, facts) in zip(records, combined)]
    added = store_private_evidence(conn, base, rows)
    return {"verified":len(records), "audited":len(combined), "added":added,
            "confirmed":sum(status == "BEVESTIGD" for _,status,_ in combined),
            "not_run":sum(status=="NOT_RUN" for _,status,_ in combined),
            "ahrefs_units":0, "mail_writes":0}


def main():
    try:
        counts = run()
        print("PRIVATE_DESIGN_AUDIT=complete verified=" + str(counts["verified"]) +
              " checked=" + str(counts["audited"]) +
              " confirmed_browser=" + str(counts["confirmed"]) +
              " not_run=" + str(counts["not_run"]) +
              " ahrefs_units=0 mail_writes=0")
        return 0
    except Exception:
        # Never print underlying site errors or customer identities.
        print("PRIVATE_DESIGN_AUDIT=blocked")
        return 1

if __name__ == "__main__":
    raise SystemExit(main())
