import { Component } from "react";

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    // Kept minimal on purpose — no external logging, everything here is client-side only.
    console.error("PDF Studio crashed:", error, info);
  }

  handleReload = () => {
    this.setState({ hasError: false });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-[#0a0a0c] px-4">
          <div className="max-w-sm w-full bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-lg p-6 space-y-4">
            <div className="space-y-1">
              <p className="text-[11px] font-medium uppercase tracking-wider text-rose-600 dark:text-rose-400">
                Unexpected Error
              </p>
              <h1 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                PDF Studio encountered an issue
              </h1>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed pt-1">
                A file may have been too large or corrupted for this device to process. Because
                processing runs locally, nothing was uploaded outside this tab.
              </p>
            </div>
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full h-9 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 active:scale-[0.98] cursor-pointer"
            >
              Reload workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
