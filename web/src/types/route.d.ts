// Type definitions for extending RedwoodJS Route component
import '@cedarjs/router'

declare module '@cedarjs/router' {
  interface RouteProps {
    title?: string
  }
}
