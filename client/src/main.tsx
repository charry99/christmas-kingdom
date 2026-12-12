import { spaceQueryClient } from "@hatch/space-sdk/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { Component, StrictMode, type ErrorInfo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { setSessionToken } from "./api";
import "./theme.css";

const rootEl = document.querySelector<HTMLElement>("[data-generated-space-root]");
if (!rootEl) {
  throw new Error("missing generated space root element");
}

// Opening-failure guard: without an error boundary, any render crash
// unmounts the whole app and the player sees a blank page ("not opening").
// Show a recovery screen instead — hero progress lives on the server, so
// reloading (or clearing a stale saved session) is always safe.
class KingdomErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Christmas Kingdom render error:", error, info.componentStack);
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-[#071a24] p-6 text-center text-white">
        <p className="ck-gold-text font-serif text-2xl font-black">Christmas Kingdom</p>
        <p className="max-w-sm text-sm text-white/80">
          The kingdom hit a snag while opening. Your hero and progress are saved
          on the server — reloading is safe and loses nothing.
        </p>
        <button
          className="ck-btn-primary rounded-full px-6 py-2.5 font-semibold"
          onClick={() => window.location.reload()}
        >
          Reload the kingdom
        </button>
        <button
          className="rounded-full border border-amber-300/50 px-5 py-2 text-sm font-semibold text-amber-100"
          onClick={() => {
            setSessionToken(null);
            try { sessionStorage.removeItem("ck-entered-for"); } catch { /* ignore */ }
            window.location.reload();
          }}
        >
          Clear saved session &amp; reload
        </button>
      </div>
    );
  }
}

// If you edit this file: keep `<QueryClientProvider client={spaceQueryClient}>`
// wrapping the app (every space shares the SDK's QueryClient), and keep
// BOTH the `hatch-space-root` class AND the `data-hatch-space-root`
// attribute on the outer div. The SDK styles select on
// `.hatch-space-root[data-hatch-space-root]` to apply mobile safe-area
// insets (notches, gesture bars, etc.), correct viewport sizing, and the
// hosting header/chrome offsets — dropping either breaks layout silently.
createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={spaceQueryClient}>
      <div className="hatch-space-root" data-hatch-space-root>
        <KingdomErrorBoundary>
          <App />
        </KingdomErrorBoundary>
      </div>
    </QueryClientProvider>
  </StrictMode>,
);
