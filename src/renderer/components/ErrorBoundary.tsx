import { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  onRetry?: () => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
  retryCount: number;
}

const MAX_RETRIES = 3;
const RETRY_DELAYS = [1000, 2000, 4000];

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, error: null, retryCount: 0 };
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, retryCount: 0 };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error.message, info.componentStack);
    this.scheduleRetry();
  }

  componentWillUnmount() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
  }

  private scheduleRetry() {
    const { retryCount } = this.state;
    if (retryCount >= MAX_RETRIES) return;
    const delay = RETRY_DELAYS[retryCount] || 4000;
    this.retryTimer = setTimeout(() => {
      this.setState((prev) => ({
        hasError: false,
        error: null,
        retryCount: prev.retryCount + 1,
      }));
    }, delay);
  }

  private handleRetry = () => {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.setState({ hasError: false, error: null, retryCount: 0 });
    this.props.onRetry?.();
  };

  render() {
    if (this.state.hasError) {
      const canRetry = this.state.retryCount < MAX_RETRIES;
      return this.props.fallback || (
        <div className="card p-6 text-center">
          <p className="text-red-400 text-sm font-semibold mb-1">Something went wrong</p>
          <p className="text-xs text-slate-500 mb-2">{this.state.error?.message}</p>
          {canRetry && (
            <p className="text-xs text-slate-600 mb-3">
              Auto-retry in {RETRY_DELAYS[this.state.retryCount] / 1000}s...
              (attempt {this.state.retryCount + 1}/{MAX_RETRIES})
            </p>
          )}
          <div className="flex gap-2 justify-center">
            <button onClick={this.handleRetry} className="btn-secondary text-xs">
              Retry Now
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
