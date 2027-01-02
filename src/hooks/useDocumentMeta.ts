import { useEffect } from 'react';

const DEFAULT_TITLE = 'Chess Graph — Visualize Your Opening Repertoire';
const DEFAULT_DESCRIPTION =
  'Free chess opening tree visualizer. Explore variations as interactive graphs, import PGN, annotate moves, and master your repertoire — no account needed.';
const DEFAULT_CANONICAL = 'https://www.chessgraph.net/';
const DEFAULT_OG_IMAGE =
  'https://www.chessgraph.net/screenshots/chess-graph-after-e4.png';

interface DocumentMeta {
  title: string;
  description: string;
  canonical?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  /** Keeps the page out of search results, as the prerendered page of the same address does. */
  noindex?: boolean;
}

function setMetaTag(selector: string, attr: string, value: string) {
  const el = document.querySelector(selector);
  if (el) {
    el.setAttribute(attr, value);
  }
}

export function useDocumentMeta(meta: DocumentMeta) {
  useEffect(() => {
    const title = meta.title;
    const description = meta.description;
    const canonical = meta.canonical ?? DEFAULT_CANONICAL;
    const ogTitle = meta.ogTitle ?? title;
    const ogDescription = meta.ogDescription ?? description;
    const ogImage = meta.ogImage ?? DEFAULT_OG_IMAGE;

    document.title = title;
    setMetaTag('meta[name="description"]', 'content', description);
    setMetaTag('link[rel="canonical"]', 'href', canonical);
    setMetaTag('meta[property="og:title"]', 'content', ogTitle);
    setMetaTag('meta[property="og:description"]', 'content', ogDescription);
    setMetaTag('meta[property="og:url"]', 'content', canonical);
    setMetaTag('meta[property="og:image"]', 'content', ogImage);
    setMetaTag('meta[name="twitter:title"]', 'content', ogTitle);
    setMetaTag('meta[name="twitter:description"]', 'content', ogDescription);
    setMetaTag('meta[name="twitter:image"]', 'content', ogImage);

    return () => {
      document.title = DEFAULT_TITLE;
      setMetaTag('meta[name="description"]', 'content', DEFAULT_DESCRIPTION);
      setMetaTag('link[rel="canonical"]', 'href', DEFAULT_CANONICAL);
      setMetaTag('meta[property="og:title"]', 'content', DEFAULT_TITLE);
      setMetaTag('meta[property="og:description"]', 'content', DEFAULT_DESCRIPTION);
      setMetaTag('meta[property="og:url"]', 'content', DEFAULT_CANONICAL);
      setMetaTag('meta[property="og:image"]', 'content', DEFAULT_OG_IMAGE);
      setMetaTag('meta[name="twitter:title"]', 'content', DEFAULT_TITLE);
      setMetaTag('meta[name="twitter:description"]', 'content', DEFAULT_DESCRIPTION);
      setMetaTag('meta[name="twitter:image"]', 'content', DEFAULT_OG_IMAGE);
    };
  }, [meta.title, meta.description, meta.canonical, meta.ogTitle, meta.ogDescription, meta.ogImage]);

  useEffect(() => {
    const robots = document.querySelector('meta[name="robots"]');
    if (!meta.noindex || !robots) return;
    const previous = robots.getAttribute('content');
    robots.setAttribute('content', 'noindex');
    return () => {
      if (previous !== null) robots.setAttribute('content', previous);
    };
  }, [meta.noindex]);
}
