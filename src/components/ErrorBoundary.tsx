/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

/**
 * Props for the ErrorBoundary component.
 */
export interface ErrorBoundaryProps {
  children: ReactNode;
}

/**
 * Internal state tracked by the ErrorBoundary.
 */
interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Accessible React ErrorBoundary protecting the application from unexpected render faults
 * without leaking internal stack traces to end users.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  /**
   * Derives error fallback state when a child component throws during render.
   *
   * @returns Updated ErrorBoundaryState
   */
  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  /**
   * Lifecycle hook capturing error metadata safely without printing to console.
   *
   * @param _error Thrown error instance
   * @param _errorInfo React component stack metadata
   */
  public componentDidCatch(_error: Error, _errorInfo: ErrorInfo): void {
    // Fault contained cleanly by boundary state
  }

  /**
   * Resets the error boundary so the user can recover immediately.
   */
  private handleReset = (): void => {
    this.setState({ hasError: false });
  };

  /**
   * Renders either child tree or accessible recovery card on fault.
   *
   * @returns Rendered ReactNode
   */
  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          aria-live="assertive"
          className="flex min-h-screen items-center justify-center p-6 text-[#39313c]"
        >
          <div className="glass-card w-full max-w-md rounded-3xl p-6 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#492564]/10 text-[#492564]">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-lg font-extrabold text-[#39313c]">
              Something went wrong
            </h1>
            <p className="text-xs font-medium text-[#675c68]">
              An unexpected display issue occurred. Your expense calculations remain safely isolated in browser memory.
            </p>
            <button
              type="button"
              onClick={this.handleReset}
              className="btn-plum inline-flex items-center justify-center space-x-2 rounded-xl px-5 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564] focus-visible:ring-offset-2"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Reload Workspace</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
