import React, { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { AUDIT_STEPS } from '../utils/formatters';

function AuditProgress({ isAuditing, isSeeding }) {
    const [elapsedMs, setElapsedMs] = useState(0);

    useEffect(() => {
        if (!isAuditing && !isSeeding) {
            setElapsedMs(0);
            return undefined;
        }
        const startedAt = Date.now();
        setElapsedMs(0);
        const timer = setInterval(() => {
            setElapsedMs(Date.now() - startedAt);
        }, 200);
        return () => clearInterval(timer);
    }, [isAuditing, isSeeding]);

    if (!isAuditing && !isSeeding) {
        return null;
    }

    const seconds = (elapsedMs / 1000).toFixed(1);

    if (isSeeding) {
        return (
            <div className="tv-progress" role="status" aria-live="polite">
                <div className="tv-progress-track">
                    <div
                        className="tv-progress-fill"
                        style={{ width: `${Math.min(92, 24 + elapsedMs / 80)}%` }}
                    />
                </div>
                <div className="tv-progress-meta">
                    <div className="tv-progress-status">
                        <Loader2 size={13} strokeWidth={1.5} className="tv-spin" />
                        <span>Seeding 4 compliance scenarios and Confluence specifications...</span>
                    </div>
                    <span className="tv-progress-elapsed">{seconds}s</span>
                </div>
            </div>
        );
    }

    let activeIndex = 0;
    for (let i = 0; i < AUDIT_STEPS.length; i += 1) {
        if (elapsedMs >= AUDIT_STEPS[i].afterMs) {
            activeIndex = i;
        }
    }
    const activeStep = AUDIT_STEPS[activeIndex];
    const visibleSteps = AUDIT_STEPS.slice(0, 3);

    return (
        <div className="tv-progress" role="status" aria-live="polite">
            <div className="tv-progress-track">
                <div
                    className="tv-progress-fill"
                    style={{ width: `${activeStep.percent}%` }}
                />
            </div>
            <div className="tv-progress-meta">
                <div className="tv-progress-status">
                    <Loader2 size={13} strokeWidth={1.5} className="tv-spin" />
                    <span>{activeStep.label}</span>
                </div>

                <div className="tv-progress-steps" aria-hidden="true">
                    {visibleSteps.map((step, idx) => {
                        const isDone = activeIndex > idx;
                        const isCurrent = activeIndex === idx || (idx === 2 && activeIndex >= 2);
                        return (
                            <span
                                key={step.key}
                                className={`tv-progress-step ${isDone ? 'is-done' : ''} ${isCurrent ? 'is-active' : ''}`}
                            >
                                {isDone && <Check size={11} strokeWidth={1.75} />}
                                <span>{step.label.replace('...', '')}</span>
                            </span>
                        );
                    })}
                    <span className="tv-progress-elapsed">{seconds}s</span>
                </div>
            </div>
        </div>
    );
}

export default AuditProgress;

