import { Component } from "react";
import { useConfigStore } from "../stores/useConfigStore";

/**
 * Global error boundary — catches render errors in any child tree and shows
 * a recovery UI instead of a blank white screen.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error("[ErrorBoundary] Uncaught render error:", error, info?.componentStack);
  }

  handleReload = () => {
    // Clear any stuck project path before re-mounting — a bad path is the most
    // common cause of a render crash loop (project open fails, MainLayout mounts
    // in a broken state, ErrorBoundary fires, user clicks recover, repeat).
    try {
      useConfigStore.getState().update({ lastOpenedProjectPath: null });
    } catch {}
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            height: "100vh",
            width: "100vw",
            fontFamily: "system-ui, sans-serif",
            color: "#e0e0e0",
            backgroundColor: "#1a1a1a",
            padding: 32,
            textAlign: "center",
            gap: 16,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 22 }}>Something went wrong</h2>
          <p style={{ margin: 0, color: "#999", fontSize: 14, maxWidth: 480 }}>
            An unexpected error occurred. You can try recovering, or restart the app if the issue persists.
          </p>
          {this.state.error?.message && (
            <pre
              style={{
                margin: 0,
                padding: "8px 16px",
                background: "#2a2a2a",
                borderRadius: 6,
                fontSize: 12,
                color: "#f87171",
                maxWidth: 600,
                overflow: "auto",
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
              }}
            >
              {this.state.error.message}
            </pre>
          )}
          <button
            onClick={this.handleReload}
            style={{
              marginTop: 8,
              padding: "8px 24px",
              fontSize: 14,
              border: "none",
              borderRadius: 6,
              cursor: "pointer",
              background: "#3b82f6",
              color: "#fff",
            }}
          >
            Try to recover
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
