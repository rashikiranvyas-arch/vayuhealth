import { Component } from "react";
import { RefreshCw } from "lucide-react";

export class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error("VayuHealth UI error:", error);
  }

  componentDidUpdate(prev) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div data-testid="error-fallback" role="alert" className="mx-auto my-16 max-w-md rounded-2xl border border-[#e5eee9] bg-white p-8 text-center shadow-sm">
        <p className="vh-eyebrow mb-2">Something went wrong</p>
        <h2 className="font-display text-xl font-bold text-emerald-950">We couldn't show this page</h2>
        <p className="mt-2 text-sm text-slate-600">An unexpected error occurred. Your account and saved data are safe. Please reload the page and try again.</p>
        <button type="button" data-testid="error-reload-button" onClick={() => window.location.reload()} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800">
          <RefreshCw className="h-4 w-4" />Reload page
        </button>
      </div>
    );
  }
}
