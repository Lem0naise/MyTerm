import { Component, type ErrorInfo, type ReactNode } from "react";
import { BrandLockup } from "./Brand";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Unhandled app error", error, info);
  }

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-cream p-6 text-center">
        <BrandLockup size="md" />
        <div>
          <h1 className="font-hand text-3xl text-stone-700">something went wrong</h1>
          <p className="mt-1 max-w-sm text-sm text-stone-500">
            Your data is safe. Reload the page to keep going.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => this.setState({ hasError: false })}
            className="rounded-xl border border-cream-200 bg-white px-5 py-2 text-sm font-bold text-stone-600 transition-colors hover:bg-cream-50"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-xl bg-rose-400 px-5 py-2 text-sm font-bold text-white transition-colors hover:bg-rose-500"
          >
            Reload
          </button>
        </div>
      </div>
    );
  }
}
