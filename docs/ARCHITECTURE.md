# Architectuur

## Principe

Volg altijd:

`doel → eigenaar → live projectbron → benodigde evidence → kleinste capability → bewijs`

Designchecker is een gedeelde, target-read-only browser- en evidence-runtime. Hij verandert geen inhoudelijk eigenaarschap, vervangt geen projectbron en wordt geen universele uitvoerder voor andere specialistische repositories.

## Verantwoordelijkheid

Designchecker levert waar nodig:

- publieke browserobservatie;
- accessibility-signalen via axe;
- Lighthouse-labmetingen;
- HTML-validatie en linkchecks;
- screenshots, baselines en deterministische visual diffs;
- run-scoped evidence voor `design` en `website-qa-checklist`.

De ontvangende Skill interpreteert het bewijs. Website QA blijft eigenaar van acceptatie op bewijs en Go/No-Go.

## Wat Designchecker niet vervangt

- `Yolol100/seochecker` — volledige technische SEO-crawl en regressiebundel.
- `Yolol100/elementorjson` — importer-roundtrip, pinned Elementor-runtime en native Kit-contracten.
- `Yolol100/programmeren` — WordPress-code-, dependency-, Plugin Check- en controlled-runtime-audit.
- `Yolol100/Leadscanner` — bedrijfsontdekking, officiële bronverificatie en privéregisters. De controller kan aanvullend visueel bewijs bij Design aanvragen; Designchecker heeft geen eigen leadkwalificatie- of verkooproute.
- `Yolol100/wordpressconnector` — live WordPress read/write/rollback.

De Website-QA-adapter `checklist` draait na bewezen compatibility/evidence-parity en controllercutover in `Yolol100/Designchecker`. `Yolol100/Checklist` blijft uitsluitend beschikbaar voor expliciete rollback, met de bevroren migratiebron en herstelroute behouden. De resterende regressie-, afhankelijkheids- en rollbackpoorten voor archivering staan in [Checklist #31](https://github.com/Yolol100/Checklist/issues/31). De acceptatie betreft het controlled-runtime compatibility/evidence-contract, niet een website- of productie-Go. Zie [CHECKLIST-MIGRATION.md](CHECKLIST-MIGRATION.md).

## Lagen

1. `config/` — capability-, route-, bronbinding- en migratiecontracten. Voor Design-directe routes is `config/direct-command-registry.json` canoniek; `config/designchecker-integration-contract.json` is een compatibiliteits-/triggerweergave die door `scripts/sync-config.mjs` tegen de canonieke routes wordt gecontroleerd.
2. `src/core/` — gedeelde URL-, DNS-, evidence- en browserveiligheid.
3. `src/tools/` — begrensde read-only meetfuncties.
4. `scripts/run-command.mjs` — Design-only direct-command dispatcher.
5. `.github/workflows/command.yml` — gecontroleerde GitHub Actions-runtime.
6. `tests/` en CI — routing-, contract-, browser- en regressiegates.
7. `src/mcp/` — optionele backwards-compatible interface; niet vereist voor ChatGPT Web.

## Veiligheid

- Alleen publieke HTTP(S)-targets.
- Blokkeer localhost, private/special-purpose ranges en DNS-resolutie naar geblokkeerde adressen.
- Voer geen formulieren, login, accountenumeratie of sitewijzigingen uit.
- Bewaar geen secrets of projectwaarheid in registries of artifacts.
- Een technisch gezonde run mag bron-, owner-, privacy- of acceptatiepoorten nooit omzeilen.
