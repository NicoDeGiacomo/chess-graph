import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import * as Sentry from '@sentry/react'
import './index.css'
import App from './App.tsx'
import { initErrorMonitoring } from './utils/errorMonitoring.ts'

initErrorMonitoring(import.meta.env.VITE_SENTRY_DSN)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Sentry.ErrorBoundary
      fallback={
        <div className="h-screen bg-page text-primary flex items-center justify-center p-6 text-center">
          <div>
            <p className="text-lg font-semibold">Something went wrong.</p>
            <p className="text-muted mt-2 text-sm">
              Try reloading the page. Your saved graphs are safe in your browser.
            </p>
          </div>
        </div>
      }
    >
      <App />
    </Sentry.ErrorBoundary>
  </StrictMode>,
)
