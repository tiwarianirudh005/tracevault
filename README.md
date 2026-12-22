# TraceVault — Automated SOC2 & ISO-13485 Compliance Gatekeeper

**TraceVault** is an Atlassian Forge + Rovo compliance traceability cockpit built for **Codegeist 2026**. It automatically maps Jira issues, Confluence specifications/risk documents, and QA/Security sign-offs into an interactive release gate—scrubbing leaked secrets and PII deterministically before auditing.

> > **Demo Video:** https://www.youtube.com/watch?v=Lb4byaIzrpQ
> 
> **Live Forge App Install Link:**https://developer.atlassian.com/console/install/5913d607-47e5-4ddb-b0b5-a8e094d44e40?signature=AYABeDJiRobEafMYpY5tB8RhI4oAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBI0k24574Kp3jqScH%2FGtqjwAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDKmDKCmrCArlsF71OgIBEIA7F3wzTVwCuLYfVssWzLft9uAAk5ToyURE6QtOREPpAV676oSHWSvPJ4msmHnSHibNNCR%2BISjomPs4AngAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEpvjj%2BR6w3Ul7lKHJxmCcrAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM4EBz%2BF5Ne27S1gsGAgEQgDvPoTqdEk1j1jc56ozQ%2BliDk5NvmE%2BIcAQkda3p8uNSCC6eDljSneJuY0KtsvjBfoGtOOzAV%2Fsx7Ih82wAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAd3%2BDC%2Fmx%2B%2BDffhl6AbYAYQAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxVw3HODjwJ12gt6QgCARCAO4lKdd5IfE41MQoI%2BDSlb%2BRfAYhDAomPaX5SnMzYDTvbwcL0OKO8fR8UaJon7fDA6J%2BfwY1m86%2FF5sngAgAAAAAMAAAQAAAAAAAAAAAAAAAAALjSdDskeZT4AzB9aBkHRxD%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIj%2FMtNvBfVIE82dNKuWOTzmEg2dRDaOk81fWpk56ANNGxa8D2YMlXVIp3ih4e7jx0yajAs5ySeRXQsPiIKmVfNoMc%3D&product=confluence&product=jira

---

## The Problem

Regulated engineering teams shipping under **SOC2** (fintech/SaaS) or **ISO-13485** (medical software) lose days before every release manually verifying whether:
1. Every ticket marked *Done* or *Ready for Release* has required **QA and Security approvals** (`SOC2 CC8.1`, `ISO-13485 7.3.6`).
2. Every Jira issue links to an active **Confluence specification, RFC, or FMEA risk document** (`SOC2 CC6.1`) with no broken or missing links.
3. Engineers haven't accidentally pasted **API keys, bearer tokens, database URIs, or customer PII** into issue descriptions before audit tools scan them.

---

## Key Features

* **Interactive Traceability Map (DAG):** Visualizes Jira issues, Confluence specs/risk docs, and Security/QA approvers across three columns using Atlassian Teamwork Graph links with automatic Jira fallback, highlighting verified vs. missing edges.
* **Deterministic FastAPI Compliance Engine:** Evaluates live Jira/Confluence artifacts against **SOC2** and **ISO-13485** rules in sub-millisecond engine time with zero external paid LLM API keys required.
* **Pre-Audit PII & Secret Guardrails:** Deterministically redacts AWS access keys, bearer/JWT tokens, credentials, connection strings, and PII prior to evaluation, plus a dedicated interactive **Guardrails Sandbox** (`Guardrails` tab) to test redaction rules live.
* **Rovo Compliance Auditor Agent:** Ask `TraceVault Compliance Auditor` directly inside Jira's **Ask Rovo** panel to evaluate project readiness and summarize blocking compliance gaps in chat.
* **One-Click Demo Seeding & Custom Scenarios:** Works automatically on real Jira projects, includes **Seed Demo Data** (4 compliance scenarios + 2 Confluence specs) for instant judge testing, and supports **Add Custom Data** to test custom ticket scenarios in-app.
* **Multi-Page Blueprint Studio UI:** Custom Atlassian Forge UI featuring an interactive Three.js 3D landing view, clickable 4-stage pipeline architecture, Rule Engine Inspector, Evidence Drawer, and Audit Report export.

---

## Architecture

```text
Jira Issues & Confluence Specs (Atlassian Cloud)
        │
        ▼
Atlassian Forge App (forge-app/)
  ├── Custom UI Cockpit (React + Three.js Blueprint UI)
  ├── Forge Resolvers + Teamwork Graph / Jira / Confluence APIs
  └── Rovo Compliance Auditor Agent (skills/SKILL.md)
        │
        ▼
Deterministic Python Backend (backend/ — FastAPI on Render)
  ├── Pre-Audit Secret & PII Redaction Guardrails
  └── SOC2 & ISO-13485 Rule Evaluation Engine
