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
    console.error("PDF Utility crashed:", error, info);
  }

  handleReload = () => {
    this.setState({ hasError: false });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-slate-950 px-4">
          <div className="max-w-sm w-full bg-white dark:bg-slate-800 rounded-2xl shadow p-6 text-center space-y-3">
            <p className="text-lg font-semibold text-slate-800 dark:text-slate-100">
              Something went wrong
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              A file may have been too large or corrupted for this device to process. Your
              files were never uploaded anywhere, so nothing was lost outside this tab.
            </p>
            <button
              onClick={this.handleReload}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg transition"
            >
              Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
