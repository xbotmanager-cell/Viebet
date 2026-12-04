import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected application error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F4F5F0] text-[#252A2D] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#D4D8D2] rounded-lg p-6 space-y-4 shadow-md">
            <h1 className="text-xl font-extrabold text-[#252A2D]">Something went wrong</h1>
            <p className="text-sm text-[#6F7679] break-words font-mono-num">{this.state.message}</p>
            <p className="text-xs text-[#6F7679]">
              Msaada: Kuchati, kupigiwa simu bure na FAQs masaa 24/7.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded bg-[#9CE800] hover:bg-[#ADFA0D] text-[#1B2023] text-sm font-extrabold transition-colors cursor-pointer"
            >
              Reload VieBet
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
