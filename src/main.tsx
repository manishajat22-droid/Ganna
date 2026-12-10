import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Madhur UI error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0C10] text-[#F4F2EE] flex items-center justify-center p-6">
          <div className="max-w-sm w-full rounded-2xl bg-[#13151C] border border-white/[0.08] p-7 text-center space-y-4">
            <h1 className="font-serif text-2xl text-[#F4F2EE]">Madhur</h1>
            <p className="text-sm text-[#8E92A4]">
              Kuch technical samasya aa gayi thi. Neeche tap karke dobara chalu karein.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E2A2A8] text-[#0B0C10] hover:bg-[#EEB9BE] text-sm font-medium transition-colors"
            >
              Dobara Chalu Karein
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>,
);
