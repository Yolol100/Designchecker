# Optional real-device evidence candidate

Designchecker remains the accountless default for Chromium, Firefox/WebKit where supported, axe and visual regression. A BrowserStack mobile session is a separate opt-in capability, not a replacement for the existing runtime. The owner and Website QA retain acceptance.

This standalone local-only canary uses the official Selenium W3C remote hub and Automate session metadata. It creates at most one session per invocation, navigates only to the fixed public example.com fixture, checks the returned URL and title, attempts session cleanup in a finally block, and correlates provider session/device/OS/browser/status. It emits a redacted summary, not raw logs, URLs or credentials. No customer site, local tunnel, screenshot, checkout, keyboard or assistive technology test is performed. If Automate session metadata omits its browser (as in the provider's documented mobile example), only the actual returned WebDriver capabilities may supply the missing browser name. Contradictory or wholly missing browser evidence, invalid version data, session mismatch or not-yet-completed provider metadata blocks. The receipt identifies the browser evidence source; requested capabilities alone never count. A timeout creating a session can leave a provider session with no locally known ID; check the provider dashboard and terminate manually before retrying. No automatic retry.

Offline plan and tests:
    python3 scripts/real_device_canary.py --platform ios --device "iPhone 15" --os-version 17
    python3 -m unittest discover -s tests -p test_real_device_canary.py -v

Only after explicit owner approval of the account, mobile-plan entitlement, device/OS availability and cost for one session, supply credentials privately via BROWSERSTACK_USERNAME and BROWSERSTACK_ACCESS_KEY and add --execute --approve-one-billable-fixture-session. Do not put tokens in chat, command history or Git. Live use is blocked in CI. Repeat separately for an authorized Android model. A fixture canary is never target QA, physical-hardware attestation, or full WCAG proof; real target work needs separate privacy review, authorization, private evidence and the independent QA gate.

Official references reviewed 2026-11-28:
- https://www.browserstack.com/docs/automate/selenium/select-browsers-and-devices
- https://www.browserstack.com/docs/automate/api-reference/selenium/session
- https://www.browserstack.com/docs/automate/selenium/debugging-options

Live canary NOT_RUN until verified. The default account-free route stays unchanged.
