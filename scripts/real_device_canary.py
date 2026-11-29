#!/usr/bin/env python3
"""Optional owner-operated BrowserStack fixture canary; no client targets."""
import argparse
import base64
import hashlib
import json
import os
import re
import sys
from urllib.request import Request, build_opener, HTTPRedirectHandler, ProxyHandler
from urllib.error import HTTPError, URLError

HUB = "https://hub-cloud.browserstack.com/wd/hub"
API = "https://api.browserstack.com/automate/sessions/"
FIXTURE = "https://example.com/"
class Blocked(Exception):
    pass

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        raise Blocked("REDIRECT_BLOCKED")

def capabilities(platform, device, version):
    if platform not in ("ios","android") or not re.fullmatch(r"[A-Za-z0-9 .()+-]{1,80}",device) or not re.fullmatch(r"[0-9]{1,2}(\.[0-9]{1,2}){0,2}",version):
        raise Blocked("INVALID_DEVICE")
    if platform == "ios" and not device.startswith(("iPhone ","iPad ")):
        raise Blocked("INVALID_IOS_DEVICE")
    if platform == "android" and device.startswith(("iPhone ","iPad ")):
        raise Blocked("INVALID_ANDROID_DEVICE")
    return {"browserName":"safari" if platform=="ios" else "chrome",
            "acceptInsecureCerts":False,
            "bstack:options":{"deviceName":device,"osVersion":version,"realMobile":True,
                              "local":False,"video":False,"debug":False,"networkLogs":False,
                              "seleniumLogs":False,"appiumLogs":False,
                              "projectName":"Designchecker synthetic canary","sessionName":"Fixed public fixture",
                              "idleTimeout":60}}

def identifier(value):
    if not isinstance(value,str) or not re.fullmatch(r"[A-Za-z0-9-]{8,128}",value):
        raise Blocked("INVALID_SESSION")
    return value

def unique_pairs(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise Blocked("INVALID_RESPONSE")
        result[key] = value
    return result

def transport(method, url, body, auth):
    session_path = re.escape(HUB) + r"/session/[A-Za-z0-9-]{8,128}"
    allowed = (
        (method == "POST" and url == HUB + "/session") or
        (method == "POST" and re.fullmatch(session_path + r"/(?:timeouts|url)", url)) or
        (method == "GET" and re.fullmatch(session_path + r"/(?:url|title)", url)) or
        (method == "DELETE" and re.fullmatch(session_path, url)) or
        (method == "GET" and re.fullmatch(re.escape(API) + r"[A-Za-z0-9-]{8,128}\.json", url))
    )
    if not allowed:
        raise Blocked("UNSUPPORTED_ENDPOINT")
    req = Request(url,data=None if body is None else json.dumps(body).encode(),
                  headers={"Authorization":auth,"Accept":"application/json","Content-Type":"application/json"},
                  method=method)
    try:
        with build_opener(NoRedirect(),ProxyHandler({})).open(req,timeout=90) as reply:
            raw=reply.read(1_000_001)
    except HTTPError as exc:
        raise Blocked("HTTP_"+str(exc.code)) from None
    except (URLError,OSError,TimeoutError):
        raise Blocked("PROVIDER_UNAVAILABLE") from None
    if len(raw)>1_000_000:
        raise Blocked("OVERSIZED_RESPONSE")
    if not raw and method=="DELETE":
        return {}
    try:
        data=json.loads(raw, object_pairs_hook=unique_pairs)
        stack=[iter((data,))]
        while stack:
            try:
                item=next(stack[-1])
            except StopIteration:
                stack.pop()
                continue
            if isinstance(item,(dict,list)):
                if len(stack)>128:
                    raise Blocked("INVALID_RESPONSE")
                stack.append(iter(item.values() if isinstance(item,dict) else item))
    except (ValueError,UnicodeError,RecursionError):
        raise Blocked("INVALID_RESPONSE") from None
    if not isinstance(data,dict) or "error" in data or (isinstance(data.get("value"),dict) and data["value"].get("error")):
        raise Blocked("PROVIDER_ERROR")
    return data

def correlate(metadata, session, platform, device, version, returned_caps=None):
    row=metadata.get("automation_session")
    if not isinstance(row,dict):
        raise Blocked("MISSING_PROVIDER_METADATA")
    if row.get("hashed_id")!=session or str(row.get("os","")).lower()!=platform or row.get("device")!=device:
        raise Blocked("DEVICE_MISMATCH")
    actual=row.get("os_version")
    if not isinstance(actual,str) or not re.fullmatch(r"[0-9]{1,2}(\.[0-9]{1,2}){0,2}",actual) or (actual!=version and not actual.startswith(version+".")):
        raise Blocked("OS_VERSION_MISMATCH")
    expected="safari" if platform=="ios" else "chrome"
    caps = returned_caps if isinstance(returned_caps,dict) else {}
    observed = [("session_metadata",row.get("browser")),("webdriver_returned_capabilities",caps.get("browserName"))]
    observed = [(origin,name) for origin,name in observed if name is not None and name != ""]
    if not observed or any(not isinstance(name,str) or name.lower()!=expected for _,name in observed):
        raise Blocked("BROWSER_UNCONFIRMED")
    versions = [v for v in (row.get("browser_version"),caps.get("browserVersion")) if v is not None and v != ""]
    if any(not isinstance(v,str) or not re.fullmatch(r"[0-9]{1,5}(\.[0-9]{1,5}){0,4}",v) for v in versions):
        raise Blocked("INVALID_BROWSER_VERSION")
    if not versions:
        raise Blocked("BROWSER_VERSION_UNCONFIRMED")
    browser_version = max(versions, key=lambda v: len(v.split(".")))
    if any(browser_version != v and not browser_version.startswith(v+".") for v in versions):
        raise Blocked("BROWSER_VERSION_MISMATCH")
    if row.get("status") not in ("done","passed","completed"):
        raise Blocked("SESSION_NOT_COMPLETED")
    # Provider metadata confirms device identity, not independent hardware attestation.
    return {"evidence_class":"provider_device_metadata","platform":platform,"device":device,
            "os_version":actual,"browser":expected,"browser_version":browser_version,
            "browser_evidence_sources":[origin for origin,_ in observed],
            "session_sha256":hashlib.sha256(session.encode()).hexdigest(),
            "physical_hardware_independently_verified":False}

def run(platform,device,version,auth,request=transport):
    caps=capabilities(platform,device,version)
    response=request("POST",HUB+"/session",{"capabilities":{"alwaysMatch":caps}},auth)
    value=response.get("value")
    if not isinstance(value,dict):
        raise Blocked("INVALID_SESSION_RESPONSE")
    session=identifier(value.get("sessionId"))
    endpoint=HUB+"/session/"+session
    try:
        request("POST",endpoint+"/timeouts",{"pageLoad":30000,"script":10000,"implicit":0},auth)
        request("POST",endpoint+"/url",{"url":FIXTURE},auth)
        url=request("GET",endpoint+"/url",None,auth).get("value")
        title=request("GET",endpoint+"/title",None,auth).get("value")
        if url!=FIXTURE or title!="Example Domain":
            raise Blocked("FIXTURE_MISMATCH")
    finally:
        request("DELETE",endpoint,None,auth)
    result=correlate(request("GET",API+session+".json",None,auth),session,platform,device,version,value.get("capabilities"))
    result.update({"status":"FIXTURE_OBSERVED","target":"fixed_public_example",
                   "client_site_tested":False,"full_qa_pass":False})
    return result

def main(argv=None):
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--platform",required=True,choices=("ios","android"))
    p.add_argument("--device",required=True)
    p.add_argument("--os-version",required=True)
    p.add_argument("--execute",action="store_true")
    p.add_argument("--approve-one-billable-fixture-session",action="store_true")
    a=p.parse_args(argv)
    try:
        capabilities(a.platform,a.device,a.os_version)
        if not a.execute:
            print(json.dumps({"status":"PLAN_ONLY","sessions":1,"live_verified":False}))
            return 0
        if os.environ.get("CI") or os.environ.get("GITHUB_ACTIONS") or not a.approve_one_billable_fixture_session:
            raise Blocked("LOCAL_OWNER_APPROVAL_REQUIRED")
        user=os.environ.get("BROWSERSTACK_USERNAME","")
        key=os.environ.get("BROWSERSTACK_ACCESS_KEY","")
        if not re.fullmatch(r"[A-Za-z0-9_.@-]{1,200}",user) or not re.fullmatch(r"[A-Za-z0-9_-]{8,200}",key):
            raise Blocked("CREDENTIALS_MISSING")
        auth="Basic "+base64.b64encode((user+":"+key).encode()).decode()
        print(json.dumps(run(a.platform,a.device,a.os_version,auth)))
        return 0
    except Blocked as exc:
        print(json.dumps({"status":"BLOCKED","reason":str(exc),"live_verified":False}),file=sys.stderr)
        return 2

if __name__=="__main__":
    sys.exit(main())
