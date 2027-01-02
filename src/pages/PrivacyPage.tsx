import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useDocumentMeta } from '../hooks/useDocumentMeta.ts';
import { ExternalLink } from '../components/ExternalLink.tsx';
import { SiteFooter } from '../components/SiteFooter.tsx';
import { ThemeToggle } from '../components/ThemeToggle.tsx';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-2xl font-bold mb-6">{title}</h2>
      <div className="bg-card border border-border-subtle rounded-xl p-6 text-sm text-tertiary space-y-4">
        {children}
      </div>
    </section>
  );
}

function List({ children }: { children: ReactNode }) {
  return <ul className="space-y-2 list-disc list-inside">{children}</ul>;
}

// Describes what the app does today. If you change what is stored or sent
// (see utils/analytics.ts and utils/errorMonitoring.ts), update the text and the date.
// The fields and periods under "Vercel hosting" were checked by grouping
// `vercel metrics vercel.request.count` by each field, and finding the oldest date
// it accepts. They depend on the Vercel plan (Pro with Observability Plus), and
// Vercel documents only 30 days, so check them again when you update this page.
export function PrivacyPage() {
  useDocumentMeta({
    title: 'Privacy — Chess Graph',
    description:
      'What Chess Graph keeps on your device, and what Vercel (hosting and analytics) and Sentry receive when you use it. No account and no cookies.',
    canonical: 'https://www.chessgraph.net/privacy',
  });

  return (
    <div className="relative min-h-screen bg-page text-primary">
      <ThemeToggle className="absolute top-4 right-4" />

      {/* Hero */}
      <section className="max-w-4xl mx-auto px-4 pt-24 pb-12 text-center">
        <Link to="/">
          <img
            src="/logo.svg"
            alt="Chess Graph"
            className="h-14 sm:h-18 mx-auto"
          />
        </Link>
        <h1 className="text-3xl sm:text-4xl font-bold mt-6">Privacy</h1>
        <p className="mt-4 text-lg text-tertiary max-w-2xl mx-auto">
          Your repertoires are saved on your device, and a copy of one goes to the server only
          when you share it with a link. The site is hosted by Vercel. It also uses Vercel
          Analytics to count page views and Sentry to report errors. This page lists what each
          of them receives.
        </p>
        <p className="mt-4 text-sm text-muted">
          Last updated: <time dateTime="2027-01-01">January 1, 2027</time>
        </p>
      </section>

      {/* Sections */}
      <main className="max-w-4xl mx-auto px-4 pb-24 space-y-16">
        <Section title="On your device">
          <List>
            <li>Your repertoires and folders are saved in your browser, in a database called IndexedDB. That includes your comments, tags, arrows and highlights.</li>
            <li>The links you make to share a graph are saved in the same database, each with the key that deletes it. Export leaves them out.</li>
            <li>Your choice of light or dark theme is saved in your browser&apos;s localStorage.</li>
            <li>There is no account, and the site sets no cookies.</li>
          </List>
          <p>
            If you clear your browser&apos;s data for this site, your repertoires are deleted
            and there is no other copy to restore. To make a backup, open a repertoire and
            click <strong className="text-secondary">Export</strong> in the top bar. It
            downloads all of them, and your folders, as one file.
          </p>
        </Section>

        <Section title="Vercel hosting">
          <p>
            Vercel hosts the site, so your browser asks Vercel&apos;s servers for each page
            and file it loads. Vercel&apos;s records of those requests include:
          </p>
          <List>
            <li>The time</li>
            <li>Your IP address, and the country and internet provider it belongs to</li>
            <li>The address of the page or file</li>
            <li>The site that linked you here</li>
            <li>Your browser and operating system</li>
            <li>A fingerprint of how your browser sets up its secure connection, which Vercel uses to block bots and attacks</li>
          </List>
          <p>
            Each repertoire has a random ID in its address. If you open that address
            directly or reload the page, Vercel records that ID along with your IP address.
            Opening a repertoire from your list doesn&apos;t send the ID to Vercel. The ID
            says nothing about your moves, and Vercel receives a repertoire only when you share
            it, as the next section says.
          </p>
          <p>
            The address of a shared graph holds its link&apos;s ID, so Vercel&apos;s records
            of the requests for it include that ID, with the IP address of the person who
            opened it.
          </p>
          <p>
            The site&apos;s owner can look up your IP address and the site that linked you
            here for about a month, and the rest for about ten weeks. Vercel sets these
            limits and can change them. It may keep its own copies for longer,
            and <ExternalLink href="https://vercel.com/legal/dpa">its data processing terms</ExternalLink> don&apos;t
            give a number of days.
          </p>
        </Section>

        <Section title="Shared links">
          <p>
            <strong className="text-secondary">Share</strong> in a graph&apos;s top bar makes a
            link to a copy of it. Nothing is sent until you
            click <strong className="text-secondary">Create link</strong>. Then the app sends
            the copy to Chess Graph&apos;s server, which saves it in a private store at Vercel.
            The copy has:
          </p>
          <List>
            <li>The graph&apos;s name and side</li>
            <li>Its moves, and each position&apos;s color, tags, arrows and highlighted squares</li>
            <li>Its comments, unless you uncheck <strong className="text-secondary">Include comments</strong></li>
            <li>The time the link was made</li>
          </List>
          <p>
            It doesn&apos;t have your IP address, your other graphs or your folders. The
            server also keeps a scrambled form of the key that deletes the link, and never
            sends it back.
          </p>
          <p>
            Anyone with the link can see the copy, and save a copy of their own. Links
            aren&apos;t listed anywhere, and the ID in each one is random, so it can&apos;t be
            guessed. The site&apos;s owner can see every shared graph in the store. Later
            changes to your graph don&apos;t change the copy, and links don&apos;t expire.
          </p>
          <p>
            A copy stays until its link is deleted. To delete one, open the graph&apos;s
            Share dialog, or the link itself, in the browser that made it, and
            click <strong className="text-secondary">Delete link</strong>. Only that browser
            has the key, so clearing its data for this site removes the option. The copy is
            then deleted from the server at once. Copies that others saved in their own
            browsers stay theirs.
          </p>
          <p>
            To report a shared graph, click <strong className="text-secondary">Report this
            graph</strong> on its page. It opens a new issue on GitHub with the graph&apos;s ID
            filled in, the same way to get in touch as below. Issues are public, so anyone
            who reads it can open the graph.
          </p>
        </Section>

        <Section title="Vercel Analytics">
          <p>
            Vercel Analytics counts page views, to see which pages are used. Vercel says
            it may store this with each page view:
          </p>
          <List>
            <li>The time</li>
            <li>The address of the page, and some of the parameters after the &ldquo;?&rdquo; if there are any</li>
            <li>The site that linked you here</li>
            <li>Your approximate location, such as your city</li>
            <li>Your browser, operating system and type of device</li>
            <li>The version of the analytics script</li>
          </List>
          <p>
            The app removes a repertoire&apos;s ID from the address before the page view is
            sent, so every repertoire is counted
            as <code className="text-secondary">/repertoire/[id]</code>. In the same way,
            every shared graph is counted as <code className="text-secondary">/g/[id]</code>.
          </p>
          <p>
            To count visitors without cookies, Vercel identifies each one by a hash (a
            scrambled code) made from the browser&apos;s request. The hash is discarded after
            24 hours. Vercel describes this
            in <ExternalLink href="https://vercel.com/docs/analytics/privacy-policy">its analytics privacy policy</ExternalLink>.
          </p>
        </Section>

        <Section title="Sentry">
          <p>
            Sentry receives a report when the app hits an error, so the bug can be found
            and fixed. It receives nothing while the app works normally. A report has:
          </p>
          <List>
            <li>The error message and the stack trace, which shows where in the code it happened</li>
            <li>The address of the page, including the repertoire&apos;s random ID, and the page that linked to it</li>
            <li>Your browser, operating system, language and timezone</li>
            <li>What the app did just before: the pages you moved between, the addresses it requested and any earlier errors</li>
          </List>
          <p>
            Sentry is told not to record your IP address, and there is no session replay,
            so your screen is never recorded. What you click is left out too, because a
            button&apos;s label can include the name of a tag.
          </p>
          <p>
            The app removes a shared link&apos;s ID from the page&apos;s address, the pages you
            moved between and the addresses it requested. A report never has a link&apos;s
            delete key or a shared graph&apos;s contents.
          </p>
          <p>
            An error message can occasionally contain a fragment of what you were working
            on, such as a move or a position.
          </p>
        </Section>

        <Section title="Chess.com and Lichess buttons">
          <p>
            The Chess.com and Lichess buttons below the board open that site in a new tab,
            with the current board position in the address. Neither site receives anything
            from Chess Graph until you click.
          </p>
        </Section>

        <Section title="Contact">
          <p>
            For questions about privacy, open an issue
            on <ExternalLink href="https://github.com/NicoDeGiacomo/chess-graph/issues">GitHub</ExternalLink>.
            Issues are public, so leave out anything you want to keep private.
          </p>
        </Section>
      </main>

      <SiteFooter />
    </div>
  );
}
