# GTM, GA4 en Consent Mode v2 — veilige website-QA

Status: herbruikbare QA-procedure (2026-11-23). Dit is geen klantconfiguratie, live-runbewijs of automatische productie-GO.
Owner: `website-qa-checklist` onder `webactueel-workflow`. Designchecker verzamelt uitsluitend read-only evidence.

## 1. Nulmeting: containers en cache
- Leg exact de bedoelde GTM-container, de live gepubliceerde versie en de conceptwerkruimte vast. Preview van een concept is geen publicatie.
- Controleer HTML, netwerk, WordPress/theme/plugin-injectie en, indien actief, Site Kit op extra `gtm.js`/`gtag.js`-injecties. Tel unieke container- en measurement-ID's.
- Vergelijk na een beheerste cacheverversing HTML én browsernetwerk in een schone sessie; een oude container in een cachebewijs zegt niet automatisch iets over alle gebruikers of latere loads.
- Geen wijziging van caching, tagcode of scripts zonder site-eigenaar, baseline, rollback en gerichte hertest.

## 2. GTM Preview / Tag Assistant
- Open de **bedoelde conceptwerkruimte** in GTM en start Preview voor de exacte website-URL; controleer of het juiste GTM-ID daadwerkelijk laadt.
- Bij "Could not connect": test eerst website-URL en script-load, daarna Retry; probeer de optie **Include debug signal in the URL** uit wanneer de debugparameter de site stoort. Controleer redirects, CSP en blockers.
- Een CMP kan Google-tags blokkeren tot toestemming: test in een nieuwe sessie en controleer of de preview na toestemming verbinding kan maken. Het ontbreken van een verbinding is geen bewijs dat tracking werkt of faalt.
- Maak onderscheid tussen Tag Assistant-preview, live container en GA4 DebugView. Noteer status en tijd van elke evidencebron.

## 3. Consent Mode v2
- Verifieer dat vóór andere meettags op Consent Initialization alle vier de defaults zijn gezet: `ad_storage`, `analytics_storage`, `ad_user_data`, `ad_personalization`.
- Gebruik bij een GTM-CMP-template de consent-API in die template, niet een Custom HTML-tag met `gtag('consent','update',...)` als vervanger.
- Herhaal in schone context: eerste bezoek, weigeren, accepteren, selectief toestaan, wijzigen/intrekken, refresh en navigeren. Vergelijk consentstatus, netwerk, cookies en storage.
- Bij **basic** consent kunnen tags vóór toestemming volledig geblokkeerd zijn; bij **advanced** kunnen cookieloze pings optreden. `HTTP request` is niet hetzelfde als `cookie geplaatst`.

## 4. Succesconversies en deduplicatie
- Vuur een lead-/boekingsconversie pas op bewezen succesvolle server-/platformstatus; geen bewijs uit alleen klik, AJAX-start of rechtstreeks te openen bedankpagina.
- Koppel bij serverbevestiging een unieke, stabiele submission-/booking-ID aan exact één logische actie. Hergebruik dezelfde ID bij redirect, refresh, retry en webhookherlevering.
- Dedupliceer bij de bron én bestemming; een Google Ads transaction-ID is extra bescherming en geen vervanging voor de broncontrole. De Google Ads-instelling `Count: One` dedupliceert niet op dezelfde manier als een unieke transactie-ID.
- Een mislukte betaling en een boeking die nog niet bevestigd is, zijn **geen** bevestigde boeking. Scheid `booking_started` van `booking_confirmed`.
- Telefoon- en WhatsApp-klikken zijn **klikintenties**, geen bewezen gesprekken of verzonden berichten. Valideer werkelijke href/destination en koppel geen primaire conversiewaarde zonder onderliggende bevestiging.

## 5. Veilig uitvoeren en bewijs
- Voer **geen echte klantaanvraag, reservering, betaling of testconversie naar live Google Ads** uit. Gebruik sandbox/staging, lokale payloadfixtures, of onderschepte testaanvragen. Onderschepte calls bewijzen geen serverintegratie.
- Voor elke testcase: target + omgeving + scenario + consentstatus + verwachte eventnaam/count + werkelijke eventnaam/count + request/DOM-bewijs + tijd + PASS/BLOCKED/NOT_RUN.
- Test zowel negatieve paden (mislukking, refresh, direct bezoek, dubbel submit) als positieve paden en desktop/mobiel.
- Geen productie-GO zonder geverifieerd account, Tag Assistant, consent-update, correcte GA4/Ads-destinations, gededupliceerde successen, onafhankelijke QA en rollback.

## Officiële bronnen (gecontroleerd 2026-11-23)
- GTM preview: https://support.google.com/tagmanager/answer/6107056
- Tag Assistant-verbindingsproblemen: https://support.google.com/tagmanager/answer/10039345
- Google consent implementatie: https://developers.google.com/tag-platform/security/guides/consent
- Consent-debugging: https://developers.google.com/tag-platform/security/guides/consent-debugging
- GTM dataLayer events: https://developers.google.com/tag-platform/tag-manager/datalayer
- Google Ads transaction-ID: https://support.google.com/google-ads/answer/6386790
