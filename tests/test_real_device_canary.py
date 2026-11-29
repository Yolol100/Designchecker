import contextlib
import io
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import real_device_canary as c

SESSION="fixture123"
def meta():
    return {"automation_session":{"hashed_id":SESSION,"os":"ios","device":"iPhone 15","os_version":"17.2","browser":"safari","browser_version":"17.2","status":"done","public_url":"secret-url"}}

class TestCanary(unittest.TestCase):
    def test_caps(self):
        for p,d,b in [("ios","iPhone 15","safari"),("android","Samsung Galaxy S20","chrome")]:
            cap=c.capabilities(p,d,"17")
            self.assertEqual(cap["browserName"],b)
            self.assertTrue(cap["bstack:options"]["realMobile"])
            self.assertFalse(cap["bstack:options"]["local"])
    def test_invalid(self):
        for p,d,v in [("ios","Samsung Galaxy S20","17"),("android","iPhone 15","17"),("ios","iPhone 15","17/../../")]:
            with self.assertRaises(c.Blocked):
                c.capabilities(p,d,v)
    def test_metadata_redaction_and_identity(self):
        r=c.correlate(meta(),SESSION,"ios","iPhone 15","17")
        self.assertNotIn("public_url",r)
        self.assertFalse(r["physical_hardware_independently_verified"])
        for field,value in [("hashed_id","different"),("device","other"),("os_version","18"),("browser","chrome"),("status","running")]:
            m=meta();m["automation_session"][field]=value
            with self.assertRaises(c.Blocked):
                c.correlate(m,SESSION,"ios","iPhone 15","17")
    def test_documented_mobile_null_browser(self):
        # The official Automate sample returns null browser and version for mobile.
        m=meta(); m["automation_session"].update(os="android",device="Samsung Galaxy S8",os_version="7.0",browser=None,browser_version=None)
        with self.assertRaises(c.Blocked):
            c.correlate(m,SESSION,"android","Samsung Galaxy S8","7")
        r=c.correlate(m,SESSION,"android","Samsung Galaxy S8","7",{"browserName":"chrome","browserVersion":"84.0"})
        self.assertEqual(r["browser_evidence_sources"],["webdriver_returned_capabilities"])
        self.assertEqual(r["browser_version"],"84.0")
        with self.assertRaises(c.Blocked):
            c.correlate(m,SESSION,"android","Samsung Galaxy S8","7",{"browserName":"safari"})
        with self.assertRaises(c.Blocked):
            c.correlate(meta(),SESSION,"ios","iPhone 15","17",{"browserName":"chrome"})
        with self.assertRaises(c.Blocked):
            c.correlate(meta(),SESSION,"ios","iPhone 15","17",{"browserVersion":"https://secret.example/"})
    def test_browser_version_evidence(self):
        for caps in ({"browserName":"safari","browserVersion":"18.0"},
                     {"browserName":"safari","browserVersion":"17.3"}):
            with self.assertRaisesRegex(c.Blocked,"BROWSER_VERSION_MISMATCH"):
                c.correlate(meta(),SESSION,"ios","iPhone 15","17",caps)
        m=meta(); m["automation_session"]["browser_version"]=None
        with self.assertRaisesRegex(c.Blocked,"BROWSER_VERSION_UNCONFIRMED"):
            c.correlate(m,SESSION,"ios","iPhone 15","17",{"browserName":"safari"})
        r=c.correlate(meta(),SESSION,"ios","iPhone 15","17",
                      {"browserName":"safari","browserVersion":"17.2.1"})
        self.assertEqual(r["browser_version"],"17.2.1")
    def test_transport_invalid_json(self):
        from unittest.mock import MagicMock
        opener=MagicMock()
        reply=opener.open.return_value.__enter__.return_value
        for payload in (b"["*2000+b"0"+b"]"*2000,b'{"x":'*2000+b"0"+b"}"*2000,b'{"value":1,"value":2}',b"{"):
            reply.read.return_value=payload
            with patch.object(c,"build_opener",return_value=opener),self.assertRaisesRegex(c.Blocked,"INVALID_RESPONSE"):
                c.transport("POST",c.HUB+"/session",{},"synthetic")
    def test_transport_timeout(self):
        from unittest.mock import MagicMock
        opener=MagicMock()
        opener.open.side_effect=TimeoutError("private detail")
        with patch.object(c,"build_opener",return_value=opener),self.assertRaisesRegex(c.Blocked,"PROVIDER_UNAVAILABLE"):
            c.transport("POST",c.HUB+"/session",{},"synthetic")
        self.assertEqual(opener.open.call_count,1)
    def test_missing_metadata(self):
        with self.assertRaisesRegex(c.Blocked,"MISSING_PROVIDER_METADATA"):
            c.correlate({},SESSION,"ios","iPhone 15","17")
    def test_android_lifecycle_and_delete_failure(self):
        for fail_delete in (False,True):
            calls=[]
            def request(method,url,body,auth):
                calls.append(method)
                if url==c.HUB+"/session":
                    return {"value":{"sessionId":SESSION,"capabilities":{"browserName":"chrome","browserVersion":"84.0"}}}
                if method=="DELETE" and fail_delete:
                    raise c.Blocked("PROVIDER_UNAVAILABLE")
                if url.endswith("/url") and method=="GET":return {"value":c.FIXTURE}
                if url.endswith("/title"):return {"value":"Example Domain"}
                if url.startswith(c.API):
                    m=meta()
                    m["automation_session"].update(os="android",device="Samsung Galaxy S8",os_version="7.0",browser=None,browser_version=None)
                    return m
                return {"value":None}
            if fail_delete:
                with self.assertRaisesRegex(c.Blocked,"PROVIDER_UNAVAILABLE"):
                    c.run("android","Samsung Galaxy S8","7","synthetic",request)
                self.assertEqual(calls[-1],"DELETE")
            else:
                result=c.run("android","Samsung Galaxy S8","7","synthetic",request)
                self.assertEqual(result["browser"],"chrome")
                self.assertFalse(result["full_qa_pass"])
            self.assertEqual(calls.count("DELETE"),1)
    def test_transport_endpoint_allowlist(self):
        for method,url in [("GET",c.HUB+"/session-extra"),("PUT",c.API+SESSION+".json"),("GET",c.API+"../other"),("POST",c.HUB+"/session/"+SESSION+"/execute/sync")]:
            with self.subTest(method=method,url=url),self.assertRaises(c.Blocked):
                c.transport(method,url,None,"synthetic")
    def test_offline_and_ci(self):
        a=["--platform","ios","--device","iPhone 15","--os-version","17"]
        with patch.object(c,"run",side_effect=AssertionError("network")),contextlib.redirect_stdout(io.StringIO()),contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(c.main(a),0)
            self.assertEqual(c.main(a+["--execute"]),2)
            with patch.dict(os.environ,{"CI":"true"}):
                self.assertEqual(c.main(a+["--execute","--approve-one-billable-fixture-session"]),2)
    def test_session_lifecycle(self):
        calls=[]
        def request(method,url,body,auth):
            calls.append((method,url))
            if url==c.HUB+"/session":return {"value":{"sessionId":SESSION}}
            if url.endswith("/url") and method=="GET":return {"value":c.FIXTURE}
            if url.endswith("/title"):return {"value":"Example Domain"}
            if url.startswith(c.API):return meta()
            return {"value":None}
        r=c.run("ios","iPhone 15","17","synthetic",request)
        self.assertEqual(r["status"],"FIXTURE_OBSERVED")
        self.assertFalse(r["client_site_tested"])
        self.assertEqual(sum(m=="DELETE" for m,u in calls),1)
        self.assertEqual(sum(m=="POST" and u==c.HUB+"/session" for m,u in calls),1)
    def test_cleanup_on_failure(self):
        calls=[]
        def request(method,url,body,auth):
            calls.append(method)
            if url==c.HUB+"/session":return {"value":{"sessionId":SESSION}}
            if method=="DELETE":return {}
            raise c.Blocked("FIXTURE_FAILED")
        with self.assertRaises(c.Blocked):
            c.run("ios","iPhone 15","17","synthetic",request)
        self.assertEqual(calls[-1],"DELETE")
