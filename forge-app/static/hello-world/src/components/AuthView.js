import React, { useState } from 'react';
import {
    ArrowLeft,
    ArrowRight,
    Eye,
    EyeOff,
    Lock,
    Mail,
    ShieldCheck,
    User,
} from 'lucide-react';
import {
    CornerBrackets,
    TraceVaultLogoMark,
    VaultShieldWatermark,
} from './BlueprintChrome';

const TEAM_ROLES = ['Compliance', 'Engineering', 'Security'];
export const USER_STORAGE_KEY = 'tracevault_user';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function deriveNameFromEmail(email) {
    const localPart = String(email || '').split('@')[0] || 'User';
    const words = localPart
        .replace(/[._-]+/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    if (words.length === 0) return 'Workspace User';
    return words
        .slice(0, 3)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(' ');
}

const memoryStorage = new Map();

function safeStorageGet(key) {
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            return window.localStorage.getItem(key);
        }
    } catch (_err) {
        // Fallback to in-memory storage inside restricted/sandboxed iframes.
    }
    return memoryStorage.has(key) ? memoryStorage.get(key) : null;
}

function safeStorageSet(key, value) {
    memoryStorage.set(key, value);
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(key, value);
        }
    } catch (_err) {
        // In-memory fallback already updated above.
    }
}

function safeStorageRemove(key) {
    memoryStorage.delete(key);
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.removeItem(key);
        }
    } catch (_err) {
        // In-memory fallback already cleared above.
    }
}

function saveUserProfile(profile) {
    try {
        safeStorageSet(USER_STORAGE_KEY, JSON.stringify(profile));
    } catch (_err) {
        // Ignore serialization/storage errors inside restricted iframes.
    }
}

export function readStoredUser() {
    try {
        const raw = safeStorageGet(USER_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return null;
        const email = typeof parsed.email === 'string' ? parsed.email.trim() : '';
        const name = typeof parsed.name === 'string' ? parsed.name.trim() : '';
        const role = TEAM_ROLES.includes(parsed.role) ? parsed.role : 'Compliance';
        if (!name && !email) return null;
        return {
            name: name || deriveNameFromEmail(email),
            email,
            role,
        };
    } catch (_err) {
        return null;
    }
}

export function clearStoredUser() {
    safeStorageRemove(USER_STORAGE_KEY);
}

function AuthView({
    initialMode = 'signin',
    existingUser = null,
    onAuthenticated,
    onSkipToDashboard,
    onBackToLanding,
}) {
    const [mode, setMode] = useState(initialMode === 'signup' ? 'signup' : 'signin');
    const [fullName, setFullName] = useState('');
    const [email, setEmail] = useState(existingUser?.email || '');
    const [role, setRole] = useState(
        TEAM_ROLES.includes(existingUser?.role) ? existingUser.role : 'Compliance'
    );
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [errors, setErrors] = useState({});

    const isSignUp = mode === 'signup';

    const switchMode = (nextMode) => {
        if (nextMode === mode) return;
        setMode(nextMode);
        setErrors({});
    };

    const validate = () => {
        const nextErrors = {};
        const trimmedName = fullName.trim();
        const trimmedEmail = email.trim();

        if (isSignUp && trimmedName.length < 2) {
            nextErrors.fullName = 'Enter your full name (at least 2 characters).';
        }
        if (!trimmedEmail) {
            nextErrors.email = 'Work email is required.';
        } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
            nextErrors.email = 'Enter a valid work email address.';
        }
        if (!password) {
            nextErrors.password = 'Password is required.';
        } else if (password.length < 6) {
            nextErrors.password = 'Password must be at least 6 characters.';
        }

        return nextErrors;
    };

    const handleSubmit = (event) => {
        event.preventDefault();
        const nextErrors = validate();
        if (Object.keys(nextErrors).length > 0) {
            setErrors(nextErrors);
            return;
        }

        const trimmedEmail = email.trim();
        const resolvedName = isSignUp
            ? fullName.trim()
            : (existingUser && existingUser.email?.toLowerCase() === trimmedEmail.toLowerCase() && existingUser.name
                ? existingUser.name
                : deriveNameFromEmail(trimmedEmail));
        const resolvedRole = isSignUp
            ? role
            : (existingUser && existingUser.email?.toLowerCase() === trimmedEmail.toLowerCase() && TEAM_ROLES.includes(existingUser.role)
                ? existingUser.role
                : 'Compliance');

        const profile = {
            name: resolvedName,
            email: trimmedEmail,
            role: resolvedRole,
        };

        saveUserProfile(profile);
        if (onAuthenticated) {
            onAuthenticated(profile);
        }
    };

    const clearFieldError = (field) => {
        if (errors[field]) {
            setErrors((prev) => {
                const copy = { ...prev };
                delete copy[field];
                return copy;
            });
        }
    };

    return (
        <div className="tv-studio-page tv-auth-page">
            <VaultShieldWatermark className="tv-auth-watermark" />
            <CornerBrackets />

            <div className="tv-studio-topbar">
                <button
                    type="button"
                    className="tv-studio-back-link"
                    onClick={onBackToLanding}
                >
                    <ArrowLeft size={14} strokeWidth={1.75} />
                    <span>Back to Home</span>
                </button>

                <div className="tv-studio-index">
                    <span className="tv-studio-index-num">02 — 03</span>
                    <span className="tv-studio-index-sep" aria-hidden="true">/</span>
                    <span>WORKSPACE ACCESS</span>
                </div>
            </div>

            <div className="tv-auth-center">
                <div className="tv-auth-card" role="region" aria-label={isSignUp ? 'Create Account' : 'Sign In'}>
                    <div className="tv-auth-card-head">
                        <div className="tv-auth-brand">
                            <span className="tv-auth-mark">
                                <TraceVaultLogoMark size={18} />
                            </span>
                            <span className="tv-auth-brand-name">TRACEVAULT</span>
                            <span className="tv-auth-secure-tag">
                                <ShieldCheck size={11} strokeWidth={1.8} />
                                <span>WORKSPACE ACCESS</span>
                            </span>
                        </div>

                        <h1 className="tv-auth-title">
                            {isSignUp ? 'Create your workspace profile' : 'Sign in to TraceVault'}
                        </h1>
                        <p className="tv-auth-subtitle">
                            {isSignUp
                                ? 'Personalize audit exports and traceability ownership for this browser session.'
                                : 'Access the SOC2 & ISO-13485 compliance cockpit, or skip straight to the dashboard.'}
                        </p>
                    </div>

                    <div className="tv-auth-toggle" role="tablist" aria-label="Authentication mode">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={!isSignUp}
                            className={`tv-auth-toggle-btn ${!isSignUp ? 'is-active' : ''}`}
                            onClick={() => switchMode('signin')}
                        >
                            Sign In
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={isSignUp}
                            className={`tv-auth-toggle-btn ${isSignUp ? 'is-active' : ''}`}
                            onClick={() => switchMode('signup')}
                        >
                            Create Account
                        </button>
                    </div>

                    <form className="tv-auth-form" onSubmit={handleSubmit} noValidate>
                        {isSignUp && (
                            <div className="tv-auth-field">
                                <label className="tv-auth-label" htmlFor="tv-auth-name">
                                    Full Name
                                </label>
                                <div className={`tv-auth-input-wrap ${errors.fullName ? 'has-error' : ''}`}>
                                    <User size={14} strokeWidth={1.6} className="tv-auth-input-icon" />
                                    <input
                                        id="tv-auth-name"
                                        type="text"
                                        autoComplete="name"
                                        className="tv-auth-input"
                                        placeholder="Jordan Rivera"
                                        value={fullName}
                                        onChange={(e) => {
                                            setFullName(e.target.value);
                                            clearFieldError('fullName');
                                        }}
                                    />
                                </div>
                                {errors.fullName && (
                                    <span className="tv-auth-error" role="alert">{errors.fullName}</span>
                                )}
                            </div>
                        )}

                        <div className="tv-auth-field">
                            <label className="tv-auth-label" htmlFor="tv-auth-email">
                                Work Email
                            </label>
                            <div className={`tv-auth-input-wrap ${errors.email ? 'has-error' : ''}`}>
                                <Mail size={14} strokeWidth={1.6} className="tv-auth-input-icon" />
                                <input
                                    id="tv-auth-email"
                                    type="email"
                                    autoComplete="email"
                                    className="tv-auth-input"
                                    placeholder="name@company.com"
                                    value={email}
                                    onChange={(e) => {
                                        setEmail(e.target.value);
                                        clearFieldError('email');
                                    }}
                                />
                            </div>
                            {errors.email && (
                                <span className="tv-auth-error" role="alert">{errors.email}</span>
                            )}
                        </div>

                        {isSignUp && (
                            <div className="tv-auth-field">
                                <span className="tv-auth-label">Team Role</span>
                                <div className="tv-auth-roles" role="radiogroup" aria-label="Team Role">
                                    {TEAM_ROLES.map((option) => {
                                        const active = role === option;
                                        return (
                                            <button
                                                key={option}
                                                type="button"
                                                role="radio"
                                                aria-checked={active}
                                                className={`tv-auth-role-btn ${active ? 'is-active' : ''}`}
                                                onClick={() => setRole(option)}
                                            >
                                                {option}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        <div className="tv-auth-field">
                            <label className="tv-auth-label" htmlFor="tv-auth-password">
                                Password
                            </label>
                            <div className={`tv-auth-input-wrap ${errors.password ? 'has-error' : ''}`}>
                                <Lock size={14} strokeWidth={1.6} className="tv-auth-input-icon" />
                                <input
                                    id="tv-auth-password"
                                    type={showPassword ? 'text' : 'password'}
                                    autoComplete={isSignUp ? 'new-password' : 'current-password'}
                                    className="tv-auth-input"
                                    placeholder="Minimum 6 characters"
                                    value={password}
                                    onChange={(e) => {
                                        setPassword(e.target.value);
                                        clearFieldError('password');
                                    }}
                                />
                                <button
                                    type="button"
                                    className="tv-auth-eye-btn"
                                    onClick={() => setShowPassword((prev) => !prev)}
                                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                                >
                                    {showPassword ? (
                                        <EyeOff size={14} strokeWidth={1.6} />
                                    ) : (
                                        <Eye size={14} strokeWidth={1.6} />
                                    )}
                                </button>
                            </div>
                            {errors.password && (
                                <span className="tv-auth-error" role="alert">{errors.password}</span>
                            )}
                        </div>

                        <button type="submit" className="tv-studio-btn tv-studio-btn-primary tv-auth-submit">
                            <span>{isSignUp ? 'Create Account & Continue' : 'Sign In & Continue'}</span>
                            <ArrowRight size={15} strokeWidth={1.85} />
                        </button>
                    </form>

                    <div className="tv-auth-divider">
                        <span>or continue as guest</span>
                    </div>

                    <button
                        type="button"
                        className="tv-studio-btn tv-studio-btn-skip tv-auth-skip"
                        onClick={onSkipToDashboard}
                    >
                        <span>Skip to Dashboard →</span>
                    </button>

                    <div className="tv-auth-card-foot">
                        <span className="tv-auth-foot-note">Atlassian Forge Workspace</span>
                    </div>
                </div>
            </div>

            <div className="tv-studio-bottombar">
                <span className="tv-studio-bottom-meta">ATLASSIAN FORGE + ROVO</span>
                <span className="tv-studio-bottom-meta">SOC2 CC8.1 · ISO-13485 7.3.6</span>
            </div>
        </div>
    );
}

export default AuthView;
