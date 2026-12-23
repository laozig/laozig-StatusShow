import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { Button } from './ui/button'

interface Props {
  children: ReactNode
  title?: string
  compact?: boolean
  onReset?: () => void
}

interface State {
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (import.meta.env.DEV) {
      console.error('[ErrorBoundary]', error, info.componentStack)
    }
  }

  handleRetry = () => {
    this.setState({ error: null })
    this.props.onReset?.()
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    const { title = '页面渲染出错', compact = false } = this.props

    return (
      <div
        role="alert"
        className={
          compact
            ? 'card-glass rounded-xl p-6 flex flex-col items-center justify-center gap-3 text-center'
            : 'min-h-screen flex items-center justify-center p-6 bg-background text-foreground'
        }
      >
        <div className="max-w-md w-full rounded-xl border border-border/60 bg-popover/90 p-6 flex flex-col items-center gap-3 text-center shadow-lg">
          <div className="p-2.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="text-sm font-semibold">{title}</div>
          <div className="text-xs text-muted-foreground font-mono break-all max-h-24 overflow-auto">
            {error.message || '未知错误'}
          </div>
          <div className="flex items-center gap-2 pt-1">
            <Button variant="outline" size="sm" onClick={this.handleRetry} className="gap-1.5">
              <RefreshCw className="h-3.5 w-3.5" />
              重试
            </Button>
            <Button variant="default" size="sm" onClick={() => window.location.reload()}>
              刷新页面
            </Button>
          </div>
        </div>
      </div>
    )
  }
}
