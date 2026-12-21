---
name: compliance-traceability-auditor
description: Audit Jira projects and linked Confluence specifications for SOC2 and ISO-13485 compliance traceability gaps, readiness scores, and missing approval evidence.
allowed-tools: run-compliance-audit get-traceability-gaps
---

# Compliance Traceability Auditor

Use this skill to evaluate whether a Jira project meets **SOC2** or **ISO-13485** traceability requirements using verified data from TraceVault actions. Never invent audit results, scores, or approval evidence.

## Workflow

1. **Confirm inputs.** Identify the target `projectKey` and `framework` (`SOC2` or `ISO13485`). Ask the user if the project key is missing; default to `SOC2` only if the user asks for a general compliance check and state that assumption clearly.
2. **Fetch evidence.**
   - Call `run-compliance-audit` with `projectKey` and `framework` for a full readiness assessment (score, verdict, and gap list).
   - Call `get-traceability-gaps` with `projectKey` when the user only asks for open missing links, approvals, or specifications.
3. **Evaluate controls.**
   - **SOC2:** Verify change management traceability (Jira issue to specification page), documented approval before completion/release, and peer/security review evidence.
   - **ISO-13485:** Verify design control traceability (requirement/spec to risk record to implementation issue), formal QA/design approval evidence, and complete bidirectional links.
4. **Report findings concisely.**
   - State the `projectKey`, `framework`, `readiness_score` (0–100), and `verdict` (`CLEAR`, `CAUTION`, or `HOLD`).
   - Group gaps by severity (`CRITICAL`, `HIGH`, `MEDIUM`) with gap ID, control reference, affected Jira issue key or Confluence page ID, and specific remediation steps.
   - Flag stub or incomplete responses explicitly rather than presenting placeholder data as a passing audit.
