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

  it('takes its name from the label when it holds more than text', () => {
    render(
      <ExternalLink href="https://lichess.org/analysis" label="Lichess">
        <img src="lichess.png" alt="" />
        <span>Lichess</span>
      </ExternalLink>,
    );

    const link = screen.getByRole('link', { name: 'Lichess (opens in new tab)' });
    expect(link.getAttribute('href')).toBe('https://lichess.org/analysis');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.querySelector('img')?.getAttribute('alt')).toBe('');
    expect(link.querySelector('span')?.textContent).toBe('Lichess');
  });

  it('refuses content that is not text when no label is given', () => {
    // The assertion is the compiler's: `tsc -b` fails if this line stops being a type error.
    // @ts-expect-error Non-string children need a label.
    const element = <ExternalLink href="https://lichess.org"><span>Lichess</span></ExternalLink>;
    expect(element).toBeTruthy();
  });
});
