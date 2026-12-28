import React from "react";
import { AlertTriangle, RotateCcw, Home } from "lucide-react";

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error("App error boundary caught:", error, info);
    const msg = String(error?.message || "");
    if (error?.name === "ChunkLoadError" || msg.includes("Loading chunk")) {
      try {
        if (!sessionStorage.getItem("em_chunk_reloaded")) {
          sessionStorage.setItem("em_chunk_reloaded", "1");
          window.location.reload();
        }
      } catch {
        // ignore storage restrictions
      }
    }
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center px-6">
        <div className="max-w-md w-full bg-white border border-[#E7E5E4] rounded-[24px] p-8 text-center bento-shadow">
          <div className="w-12 h-12 rounded-2xl bg-[#FEE2E2] flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-6 h-6 text-[#B91C1C]" />
          </div>
          <h1 className="font-display text-2xl font-bold text-[#292524]">Something went wrong</h1>
          <p className="text-sm text-[#78716C] mt-2 leading-relaxed">
            An unexpected error interrupted this screen. Your saved progress is safe.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 bg-[#7B1E1E] text-white text-sm font-semibold rounded-full px-5 py-2.5"
            >
              <RotateCcw className="w-4 h-4" /> Reload
            </button>
            <a
              href="/"
              className="inline-flex items-center gap-2 border border-[#E7E5E4] text-[#292524] text-sm font-semibold rounded-full px-5 py-2.5"
            >
              <Home className="w-4 h-4" /> Home
            </a>
          </div>
        </div>
      </div>
    );
  }
}
