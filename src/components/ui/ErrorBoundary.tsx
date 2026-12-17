import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  message: string
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('GPL ErrorBoundary caught:', error, info)
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="mx-auto max-w-xl px-4 py-20 text-center">
          <div className="border border-[#E53935]/60 bg-[#17181A] p-8">
            <AlertTriangle className="mx-auto h-8 w-8 text-[#E53935]" />
            <h1 className="mt-4 font-display text-4xl tracking-wider text-[#F2F0E9]">
              BROADCAST INTERRUPTED
            </h1>
            <p className="mt-2 text-sm text-[#A3A096]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex items-center gap-2 bg-[#E53935] px-6 py-3 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9]"
            >
              <RotateCcw className="h-4 w-4" />
              Reload Platform
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
