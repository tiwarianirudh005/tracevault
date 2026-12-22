import React from 'react';

class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = {
            hasError: false,
            errorMessage: '',
        };
    }

    static getDerivedStateFromError(error) {
        return {
            hasError: true,
            errorMessage: error && error.message ? String(error.message) : 'Unexpected rendering error.',
        };
    }

    componentDidCatch(_error) {
        // Keep the fallback UI readable without throwing further errors in sandboxed iframes.
    }

    handleReset = () => {
        this.setState({ hasError: false, errorMessage: '' });
    };

    render() {
        if (this.state.hasError) {
            return (
                <div
                    role="alert"
                    style={{
                        minHeight: '100vh',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: 24,
                        background: '#f8fafc',
                        color: '#0f172a',
                        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
                    }}
                >
                    <div
                        style={{
                            maxWidth: 480,
                            width: '100%',
                            padding: 24,
                            background: '#ffffff',
                            border: '1px solid #cbd5e1',
                            borderRadius: 6,
                        }}
                    >
                        <h1 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 700 }}>
                            TraceVault encountered an unexpected error
                        </h1>
                        <p style={{ margin: '0 0 16px', fontSize: 13, lineHeight: 1.5, color: '#475569' }}>
                            {this.state.errorMessage || 'Please reload the page or try again.'}
                        </p>
                        <button
                            type="button"
                            onClick={this.handleReset}
                            style={{
                                appearance: 'none',
                                height: 32,
                                padding: '0 14px',
                                border: '1px solid #0f172a',
                                borderRadius: 4,
                                background: '#0f172a',
                                color: '#f8fafc',
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: 'pointer',
                            }}
                        >
                            Try Again
                        </button>
                    </div>
                </div>
            );
        }

        return this.props.children;
    }
}

export default ErrorBoundary;
