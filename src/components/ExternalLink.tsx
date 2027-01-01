import type { ReactNode } from 'react';

interface ExternalLinkBaseProps {
  href: string;
  /** Replaces the blue link classes, for a link that looks different, such as the one in the footer. */
  className?: string;
}

interface ExternalLinkTextProps extends ExternalLinkBaseProps {
  /** The link's text. Its accessible name is this text followed by "(opens in new tab)". */
  children: string;
  label?: never;
}

interface ExternalLinkLabelledProps extends ExternalLinkBaseProps {
  /** Content that is not plain text, such as a logo and a name. */
  children: ReactNode;
  /** The link's name, in place of its content. Its accessible name is this followed by "(opens in new tab)". */
  label: string;
}

type ExternalLinkProps = ExternalLinkTextProps | ExternalLinkLabelledProps;

/**
 * A link that opens in a new tab. Its accessible name adds "(opens in new tab)" to the text, or to
 * the label when the content is more than text, so screen reader users know before they follow it.
 */
export function ExternalLink({
  href,
  className = 'text-blue-400 hover:text-blue-300 transition-colors',
  children,
  label,
}: ExternalLinkProps) {
  const name: string = label ?? children;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      aria-label={`${name} (opens in new tab)`}
    >
      {children}
    </a>
  );
}
