import { Link } from 'react-router';
import { ExternalLink } from './ExternalLink.tsx';

export function SiteFooter() {
  return (
    <footer className="border-t border-border-subtle py-8">
      <div className="max-w-4xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-muted">
        <span>Chess Graph &middot; MIT License &middot; {new Date().getFullYear()}</span>
        <div className="flex items-center gap-6">
          <Link
            to="/features"
            className="hover:text-secondary transition-colors"
          >
            Features
          </Link>
          <Link
            to="/repertoires"
            className="hover:text-secondary transition-colors"
          >
            My Graphs
          </Link>
          <Link
            to="/privacy"
            className="hover:text-secondary transition-colors"
          >
            Privacy
          </Link>
          <ExternalLink
            href="https://github.com/NicoDeGiacomo/chess-graph"
            className="hover:text-secondary transition-colors"
          >
            GitHub
          </ExternalLink>
        </div>
      </div>
    </footer>
  );
}
