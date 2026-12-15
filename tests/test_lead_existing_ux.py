"""Fixture-only verification of missing UX evidence routing."""
import unittest
from unittest.mock import Mock
from lead_existing_ux import observe_ux
from lead_batch_design import CHECKER, merge_reports

RUN = "1234567"


def record(key, confirmed):
    return dict(record_key=key, source_sha256="fixture", url="https://example.invalid/",
                seo_confirmed=confirmed, missing=(CHECKER,))


class HistoricalUXTests(unittest.TestCase):
    def test_failed_seo_blocks_robots_and_browser(self):
        robots, browser, row = Mock(), Mock(), Mock(return_value=["fixture"])
        result = observe_ux([record("key", False)], RUN, robots, browser, merge_reports, row)
        self.assertEqual(result, [["fixture"]])
        robots.assert_not_called()
        browser.assert_not_called()
        self.assertEqual(row.call_args.args[3], "NOT_RUN")
        self.assertEqual(row.call_args.args[4]["reason"], "seo_not_confirmed")

    def test_exact_browser_gate_and_key_binding(self):
        a,b = record("a", True), record("b", True)
        robots = Mock(side_effect=["robots_disallowed",None])
        browser = Mock(return_value=[{"key":"b","status":"BEVESTIGD","paid_ahrefs_units":0}])
        row = Mock(side_effect=lambda r,run,checker,status,facts:(r["record_key"],status))
        result = observe_ux([a,b], RUN, robots, browser, merge_reports, row)
        browser.assert_called_once_with([{"key":"b","url":b["url"]}])
        self.assertEqual(result,[("a","NOT_RUN"),("b","BEVESTIGD")])
        browser.return_value=[{"key":"a","status":"BEVESTIGD"}]
        with self.assertRaises(RuntimeError):
            observe_ux([a,b], RUN, Mock(side_effect=["robots_disallowed",None]), browser, merge_reports, row)


if __name__ == "__main__":
    unittest.main()
