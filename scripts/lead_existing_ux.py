"""Design-owned browser observations for an exact historical lead cohort."""
import json
import os
from pathlib import Path
import subprocess

from lead_batch_design import CHECKER, robots_gate, merge_reports


def observe_ux(records, source_run, robots, browser, merge, row_factory):
    reasons = [robots(r["url"]) if r["seo_confirmed"] else "seo_not_confirmed"
               for r in records]
    ready = [{"key": r["record_key"], "url": r["url"]}
             for r, reason in zip(records, reasons) if reason is None]
    observed = merge(records, reasons, browser(ready) if ready else [])
    if len(observed) != len(records):
        raise RuntimeError("existing_audit_browser_incomplete")
    rows = []
    for record, (key, status, facts) in zip(records, observed):
        if key != record["record_key"]:
            raise RuntimeError("existing_audit_browser_binding")
        rows.append(row_factory(record, source_run, CHECKER, status, facts))
    return rows


def browser(batch):
    script = Path(__file__).with_name("lead-batch-dom.mjs")
    env = {k: os.environ[k] for k in ("PATH", "HOME", "TMPDIR", "PLAYWRIGHT_BROWSERS_PATH")
           if k in os.environ}
    result = subprocess.run(["node", str(script)], input=json.dumps(batch),
                            env=env, capture_output=True, text=True, timeout=600, check=False)
    if result.returncode != 0:
        raise RuntimeError("existing_audit_browser_failed")
    return json.loads(result.stdout)["results"]


def main():
    try:
        from lead_existing_audit import observation_row, run_existing
        run_existing(CHECKER, lambda records, source_run: observe_ux(
            records, source_run, robots_gate, browser, merge_reports, observation_row))
        return 0
    except Exception:
        print("EXISTING_UX_AUDIT=blocked")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
