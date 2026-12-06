import * as React from "react"

/**
 * Catches render crashes so a page bug shows a friendly error with a reload
 * instead of a blank white viewport (React unmounts everything without this).
 */
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="mx-auto max-w-xl px-4 py-24 text-center">
          <h1 className="text-lg font-semibold">Something went wrong on this page.</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Reloading usually fixes it. If it keeps happening, tell us which page you were on.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 rounded-md border border-border px-4 py-2 text-sm font-medium transition-colors hover:bg-muted"
          >
            Reload the page
          </button>
        </div>
      )
    }
    return this.props.children
  }
}
