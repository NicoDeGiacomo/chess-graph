// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { ExternalLink } from './ExternalLink.tsx';

describe('ExternalLink', () => {
  afterEach(() => {
    cleanup();
  });

  it('opens its address in a new tab and says so in its name', () => {
    render(<ExternalLink href="https://lcccchess.org">League of Competitive Chess Clubs</ExternalLink>);

    const link = screen.getByRole('link', { name: 'League of Competitive Chess Clubs (opens in new tab)' });
    expect(link.getAttribute('href')).toBe('https://lcccchess.org');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.textContent).toBe('League of Competitive Chess Clubs');
  });

  it('uses the class it is given in place of the blue link colors', () => {
    render(
      <ExternalLink href="https://github.com/NicoDeGiacomo/chess-graph" className="hover:text-secondary transition-colors">
        GitHub
      </ExternalLink>,
    );

    const link = screen.getByRole('link', { name: 'GitHub (opens in new tab)' });
    expect(link.className).toBe('hover:text-secondary transition-colors');
  });
});
