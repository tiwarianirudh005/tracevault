# TraceVault — Automated SOC2 & ISO-13485 Compliance Gatekeeper

**TraceVault** is an Atlassian Forge + Rovo compliance traceability cockpit built for **Codegeist 2026**. It automatically maps Jira issues, Confluence specifications/risk documents, and QA/Security sign-offs into an interactive release gate—scrubbing leaked secrets and PII deterministically before auditing.

> **Demo Video:** `[Paste your YouTube link here]`  
> **Live Forge App Install Link:** `[Paste your Atlassian Forge shareable install link here]`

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
* **What-If Remediation Simulator:** Toggle `Simulate Fix` on individual findings in the **Findings Ledger** to project Readiness Score improvements (`HOLD` → `READY`) without modifying live Jira data.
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