interface ExternalLinkProps {
  href: string;
  /** Replaces the blue link classes, for a link that looks different, such as the one in the footer. */
  className?: string;
  /** The link's text. Its accessible name is this text followed by "(opens in new tab)". */
  children: string;
}

/**
 * A link that opens in a new tab. Its accessible name adds "(opens in new tab)" to the text, so
 * screen reader users know before they follow it.
 */
export function ExternalLink({
  href,
  className = 'text-blue-400 hover:text-blue-300 transition-colors',
  children,
}: ExternalLinkProps) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      aria-label={`${children} (opens in new tab)`}
    >
      {children}
    </a>
  );
}
