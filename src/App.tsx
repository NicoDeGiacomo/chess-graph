import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router';
import { Analytics } from '@vercel/analytics/react';
import { ThemeProvider } from './hooks/useTheme.tsx';
import { RepertoireProvider } from './hooks/useRepertoire.tsx';
import { LandingPage } from './pages/LandingPage.tsx';
import { AllGraphsPage } from './pages/AllGraphsPage.tsx';
import { EditorPage } from './pages/EditorPage.tsx';
import { NotFoundPage } from './pages/NotFoundPage.tsx';
import { FeaturesPage } from './pages/FeaturesPage.tsx';
import { PrivacyPage } from './pages/PrivacyPage.tsx';
import { SharedGraphLoading } from './pages/SharedGraphStatus.tsx';
import { useRepertoire } from './hooks/useRepertoire.tsx';
import { redactIds } from './utils/analytics.ts';

// Only those who open a shared link need its page, so the rest don't download it
const SharedGraphPage = lazy(() =>
  import('./pages/SharedGraphPage.tsx').then((module) => ({ default: module.SharedGraphPage })),
);

function AppRoutes() {
  const { state } = useRepertoire();

  if (state.isLoading) {
    return (
      <div className="h-screen bg-page text-primary flex items-center justify-center">
        <div className="text-muted">Loading...</div>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/features" element={<FeaturesPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/repertoires" element={<AllGraphsPage />} />
      <Route path="/repertoire/:id" element={<EditorPage />} />
      <Route
        path="/g/:id"
        element={
          <Suspense fallback={<SharedGraphLoading />}>
            <SharedGraphPage />
          </Suspense>
        }
      />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

function App() {
  return (
    <ThemeProvider>
      <RepertoireProvider>
        <BrowserRouter>
          <AppRoutes />
          <Analytics beforeSend={redactIds} />
        </BrowserRouter>
      </RepertoireProvider>
    </ThemeProvider>
  );
}

export default App;
