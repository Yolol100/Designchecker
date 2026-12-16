"""Private website/UX QA logic: no live network, no marketing, no paid API."""
from types import SimpleNamespace
import unittest

from lead_batch_design import GOALS, robots_gate, merge_reports


class PrivateLeadUXTests(unittest.TestCase):
    def test_goal_support_explicit_15_and_100_200_300(self):
        self.assertEqual(GOALS,{15,100,200,300})
        self.assertNotIn(14,GOALS)
        self.assertNotIn(16,GOALS)
        self.assertNotIn(1000,GOALS)

    def test_robots_fail_closed(self):
        def deny(url, **kwargs):
            return SimpleNamespace(status=200,url=url,body="User-agent: *\nDisallow: /")
        self.assertEqual(robots_gate("https://example.invalid/",fetch=deny),"robots_disallowed")
        def allow(url, **kwargs):
            return SimpleNamespace(status=404,url=url,body="")
        self.assertIsNone(robots_gate("https://example.invalid/",fetch=allow))
        def blocked(url, **kwargs):
            raise RuntimeError("top secret URL")
        self.assertEqual(robots_gate("https://example.invalid/",fetch=blocked),"robots_unavailable")

    def test_exact_record_binding_does_not_fabricate_sales_proof(self):
        record={"record_key":"Approved:abc","url":"https://example.invalid/"}
        browser={"key":"Approved:abc","status":"BEVESTIGD","confirmed_render_issues":["mobile_horizontal_overflow_observed"],"google_reviews":"NOT_RUN_GOOGLE_MAPS_SOURCE","sales_opportunity":"CONTACT_REVIEW_REQUIRED_ONLY_IF_EVIDENCE_CONFIRMED","paid_ahrefs_units":0}
        got=merge_reports([record],[None],[browser])
        self.assertEqual(got[0][1],"BEVESTIGD")
        self.assertEqual(got[0][2]["google_reviews"],"NOT_RUN_GOOGLE_MAPS_SOURCE")
        with self.assertRaisesRegex(RuntimeError,"browser_readback_incomplete"):
            merge_reports([record],[None],[])
        with self.assertRaisesRegex(RuntimeError,"browser_identity_invalid"):
            merge_reports([record],[None],[dict(browser,key="Approved:wrong")])
        with self.assertRaisesRegex(RuntimeError,"paid_api_invalid"):
            merge_reports([record],[None],[dict(browser,paid_ahrefs_units=50)])

    def test_robots_disallow_never_calls_browser_or_claims_sales(self):
        record={"record_key":"Approved:abc","url":"https://example.invalid/"}
        merged=merge_reports([record],["robots_disallowed"],[])
        self.assertEqual(merged[0][1],"NOT_RUN")
        self.assertEqual(merged[0][2]["rendered_ux"],"NOT_RUN")
        self.assertEqual(merged[0][2]["paid_ahrefs_units"],0)


if __name__=="__main__":
    unittest.main()
