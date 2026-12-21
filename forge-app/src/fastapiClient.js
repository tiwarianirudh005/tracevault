import { fetch } from '@forge/api';

const DEFAULT_API_URL = 'https://tracevault-3zez.onrender.com';
const AUDIT_ENDPOINT_PATH = '/api/v1/audit';

/**
 * Structured error thrown when the TraceVault FastAPI backend cannot complete an audit.
 */
export class FastApiClientError extends Error {
    constructor(message, { code = 'BACKEND_ERROR', status = null, hint = null, endpointUsed = '', backendLatencyMs = 0, details = null } = {}) {
        super(message);
        this.name = 'FastApiClientError';
        this.code = code;
        this.status = status;
        this.hint = hint;
        this.endpointUsed = endpointUsed;
        this.backendLatencyMs = backendLatencyMs;
        this.details = details;
    }

    toJSON() {
        return {
            code: this.code,
            status: this.status,
            message: this.message,
            hint: this.hint,
            endpointUsed: this.endpointUsed,
            backendLatencyMs: this.backendLatencyMs,
            details: this.details,
        };
    }
}

function resolveApiBaseUrl() {
    const configured = typeof process.env.TRACEVAULT_API_URL === 'string'
        ? process.env.TRACEVAULT_API_URL.trim()
        : '';
    const baseUrl = configured || DEFAULT_API_URL;
    return baseUrl.replace(/\/+$/, '');
}

function resolveApiKey() {
    return typeof process.env.TRACEVAULT_API_KEY === 'string'
        ? process.env.TRACEVAULT_API_KEY.trim()
        : '';
}

function buildErrorMessage(status, rawBody, apiKeyConfigured) {
    if (status === 401 || status === 403) {
        return {
            code: 'AUTH_ERROR',
            message: `TraceVault backend rejected the request (HTTP ${status}).`,
            hint: apiKeyConfigured
                ? 'Verify that Forge environment variable TRACEVAULT_API_KEY matches the FastAPI backend key.'
                : 'Set TRACEVAULT_API_KEY via `forge variables set TRACEVAULT_API_KEY <key>` (or match the backend configuration).',
        };
    }

    if (status === 422) {
        return {
            code: 'VALIDATION_ERROR',
            message: `TraceVault backend rejected the audit payload schema (HTTP 422).`,
            hint: rawBody || 'Check that Jira issues, Confluence pages, and graph edges match backend/app/schemas.py.',
        };
    }

    if (status === 502 || status === 503 || status === 504) {
        return {
            code: 'BACKEND_COLD_START_OR_UNAVAILABLE',
            message: `TraceVault backend is waking up or temporarily unavailable (HTTP ${status}).`,
            hint: 'Render free-tier instances may take 30-60 seconds to cold-start. Wait briefly and retry the audit.',
        };
    }

    if (status === 404) {
        return {
            code: 'ENDPOINT_NOT_FOUND',
            message: `Audit endpoint was not found on the TraceVault backend (HTTP 404).`,
            hint: 'Verify TRACEVAULT_API_URL points to the FastAPI root URL without a trailing /api/v1/audit path.',
        };
    }

    return {
        code: 'HTTP_ERROR',
        message: `TraceVault backend returned HTTP ${status}.`,
        hint: rawBody ? rawBody.slice(0, 300) : 'Inspect backend logs for more details.',
    };
}

/**
 * Send an AuditRequest payload to the TraceVault FastAPI backend (`POST /api/v1/audit`).
 *
 * Returns `{ audit, backendLatencyMs, endpointUsed }` where `audit` matches `AuditResponse`
 * in `backend/app/schemas.py`.
 */
export async function runFastApiAudit(auditRequest) {
    const baseUrl = resolveApiBaseUrl();
    const endpointUsed = `${baseUrl}${AUDIT_ENDPOINT_PATH}`;
    const apiKey = resolveApiKey();
    const headers = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
    };

    if (apiKey) {
        headers['X-API-Key'] = apiKey;
    }

    const startedAt = Date.now();
    let response;

    try {
        response = await fetch(endpointUsed, {
            method: 'POST',
            headers,
            body: JSON.stringify(auditRequest),
        });
    } catch (err) {
        const backendLatencyMs = Date.now() - startedAt;
        const rawMessage = err?.message || String(err);
        const isTimeout = /timeout|timed out|abort|etimedout/i.test(rawMessage);

        throw new FastApiClientError(
            isTimeout
                ? 'TraceVault backend request timed out while waiting for a response.'
                : `Failed to reach TraceVault backend: ${rawMessage}`,
            {
                code: isTimeout ? 'BACKEND_TIMEOUT' : 'NETWORK_ERROR',
                hint: isTimeout
                    ? 'If hosted on Render free tier, the service may be cold-starting. Retry in ~30 seconds.'
                    : 'Confirm the backend URL is listed in manifest.yml under permissions.external.fetch.backend and is reachable.',
                endpointUsed,
                backendLatencyMs,
                details: rawMessage,
            }
        );
    }

    const backendLatencyMs = Date.now() - startedAt;
    let rawText = '';

    try {
        rawText = await response.text();
    } catch (err) {
        throw new FastApiClientError(
            `Failed to read response body from TraceVault backend (HTTP ${response.status}).`,
            {
                code: 'INVALID_RESPONSE',
                status: response.status,
                endpointUsed,
                backendLatencyMs,
                details: err?.message || String(err),
            }
        );
    }

    if (!response.ok) {
        let parsedDetail = rawText;
        try {
            const errJson = JSON.parse(rawText);
            if (errJson?.detail) {
                parsedDetail = typeof errJson.detail === 'string'
                    ? errJson.detail
                    : JSON.stringify(errJson.detail);
            }
        } catch {
            // Keep rawText when body is plain text or HTML (common during Render cold starts).
        }

        const { code, message, hint } = buildErrorMessage(response.status, parsedDetail, Boolean(apiKey));

        throw new FastApiClientError(message, {
            code,
            status: response.status,
            hint,
            endpointUsed,
            backendLatencyMs,
            details: parsedDetail ? parsedDetail.slice(0, 500) : null,
        });
    }

    let parsedAudit;
    try {
        parsedAudit = JSON.parse(rawText);
    } catch (err) {
        throw new FastApiClientError(
            'TraceVault backend returned invalid JSON for /api/v1/audit.',
            {
                code: 'INVALID_JSON',
                status: response.status,
                hint: 'The host may have returned an HTML wake-up or proxy page instead of the FastAPI response.',
                endpointUsed,
                backendLatencyMs,
                details: rawText.slice(0, 300),
            }
        );
    }

    return {
        audit: parsedAudit,
        backendLatencyMs,
        endpointUsed,
    };
}
