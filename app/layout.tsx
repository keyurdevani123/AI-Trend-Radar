import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "AI Trend Radar — Find the right AI tool for your task",
    template: "%s | AI Trend Radar",
  },
  description:
    "Explore a curated directory of AI tools by task, audience, and category. Compare use cases, limitations, and official sources without unverified popularity claims.",
  openGraph: {
    type: "website",
    siteName: "AI Trend Radar",
    title: "AI Trend Radar — Find the right AI tool for your task",
    description: "A source-linked, task-first guide to AI tools.",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main">Skip to content</a>
        <header className="site-header">
          <div className="header-inner">
            <Link href="/" className="brand" aria-label="AI Trend Radar home">
              <span className="brand-mark" aria-hidden="true">✳</span>
              <span>AI Trend <span className="brand-light">Radar</span></span>
            </Link>
            <nav aria-label="Main navigation">
              <Link href="/explore">Explore</Link>
              <Link href="/track">Track trends</Link>
              <Link className="nav-cta" href="/suggest">Suggest a tool <span aria-hidden="true">↗</span></Link>
            </nav>
          </div>
        </header>
        {children}
        <footer className="site-footer">
          <div className="footer-inner">
            <Link href="/" className="footer-brand">AI Trend Radar</Link>
            <p>Useful tools, clearer evidence, fewer hype claims.</p>
            <div className="footer-links">
              <Link href="/explore">Explore tools</Link>
              <Link href="/track">Track trends</Link>
              <Link href="/suggest">Suggest a tool</Link>
            </div>
            <small>Descriptions are editorial summaries. Verify features and terms with each provider.</small>
          </div>
        </footer>
      </body>
    </html>
  );
}
