import React from 'react';

/**
 * Shared architectural vault-shield geometric watermark SVG.
 * Pure inline SVG — zero external assets, clean Forge Custom UI CSP.
 */
export function VaultShieldWatermark({ className = '' }) {
    return (
        <svg
            className={`tv-studio-watermark ${className}`.trim()}
            viewBox="0 0 640 640"
            fill="none"
            aria-hidden="true"
            focusable="false"
        >
            {/* Outer blueprint construction rings */}
            <circle
                cx="320"
                cy="320"
                r="286"
                stroke="currentColor"
                strokeWidth="1"
                strokeDasharray="4 8"
                opacity="0.48"
            />
            <circle
                cx="320"
                cy="320"
                r="238"
                stroke="currentColor"
                strokeWidth="1"
                opacity="0.34"
            />

            {/* Architectural crosshair axes */}
            <line x1="320" y1="18" x2="320" y2="622" stroke="currentColor" strokeWidth="1" opacity="0.22" />
            <line x1="18" y1="320" x2="622" y2="320" stroke="currentColor" strokeWidth="1" opacity="0.22" />

            {/* Geometric vault-shield outer perimeter */}
            <path
                d="M320 96 L504 164 V318 C504 432 426 516 320 554 C214 516 136 432 136 318 V164 Z"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
                opacity="0.7"
            />

            {/* Inner chamfered shield chamber */}
            <path
                d="M320 138 L466 192 V314 C466 406 404 474 320 506 C236 474 174 406 174 314 V192 Z"
                stroke="currentColor"
                strokeWidth="1"
                strokeLinejoin="round"
                opacity="0.45"
            />

            {/* Precision vault dial geometry */}
            <circle cx="320" cy="312" r="88" stroke="currentColor" strokeWidth="1.4" opacity="0.6" />
            <circle cx="320" cy="312" r="54" stroke="currentColor" strokeWidth="1" strokeDasharray="3 5" opacity="0.52" />

            {/* TraceVault signature DAG node constellation */}
            <path
                d="M276 268 H320 M320 268 L364 312 M320 268 L276 356 M364 312 L320 356 H276"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.72"
            />
            <circle cx="276" cy="268" r="7" fill="currentColor" opacity="0.68" />
            <circle cx="364" cy="312" r="7" fill="currentColor" opacity="0.68" />
            <circle cx="276" cy="356" r="7" fill="currentColor" opacity="0.68" />
            <circle cx="320" cy="268" r="4" stroke="currentColor" strokeWidth="1.5" opacity="0.55" />

            {/* Cardinal registration ticks */}
            <line x1="320" y1="208" x2="320" y2="224" stroke="currentColor" strokeWidth="1.4" opacity="0.55" />
            <line x1="320" y1="400" x2="320" y2="416" stroke="currentColor" strokeWidth="1.4" opacity="0.55" />
            <line x1="216" y1="312" x2="232" y2="312" stroke="currentColor" strokeWidth="1.4" opacity="0.55" />
            <line x1="408" y1="312" x2="424" y2="312" stroke="currentColor" strokeWidth="1.4" opacity="0.55" />
        </svg>
    );
}

/**
 * Architectural studio corner brackets (⌜ ⌝ ⌞ ⌟).
 */
export function CornerBrackets() {
    return (
        <div className="tv-studio-brackets" aria-hidden="true">
            <span className="tv-studio-bracket is-tl" />
            <span className="tv-studio-bracket is-tr" />
            <span className="tv-studio-bracket is-bl" />
            <span className="tv-studio-bracket is-br" />
        </div>
    );
}

/**
 * Compact TraceVault brand mark matching CommandHeader.
 */
export function TraceVaultLogoMark({ size = 20 }) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
        >
            <rect
                x="1.75"
                y="1.75"
                width="16.5"
                height="16.5"
                rx="3.25"
                stroke="currentColor"
                strokeWidth="1.5"
            />
            <path
                d="M5.5 6.5H10M10 6.5L14.5 10M10 6.5L5.5 13.5M14.5 10L10 13.5H5.5"
                stroke="currentColor"
                strokeWidth="1.35"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
            <circle cx="5.5" cy="6.5" r="1.4" fill="currentColor" />
            <circle cx="14.5" cy="10" r="1.4" fill="currentColor" />
            <circle cx="5.5" cy="13.5" r="1.4" fill="currentColor" />
        </svg>
    );
}
