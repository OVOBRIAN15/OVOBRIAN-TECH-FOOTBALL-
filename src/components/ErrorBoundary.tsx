import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('App ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#080808] text-white flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-6 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#DDAA18] flex items-center justify-center">
              <AlertTriangle className="w-6 h-6 text-[#080808]" />
            </div>
            <h2 className="text-[#DDAA18] font-extrabold text-lg">
              Something Went Wrong
            </h2>
            <p className="text-white/80 text-xs leading-relaxed break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase tracking-wider cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Recover View</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
