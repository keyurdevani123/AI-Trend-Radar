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
    "Search AI tools by task, category, and price. See what each tool does, who it suits, its limits, and the sources behind it.",
  openGraph: {
    type: "website",
    siteName: "AI Trend Radar",
    title: "AI Trend Radar — Find the right AI tool for your task",
    description: "Find AI tools by task, with sources for every listing.",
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
              <Link href="/track">Trending</Link>
              <Link className="nav-cta" href="/suggest">Suggest<span className="wide-only"> a tool</span></Link>
            </nav>
          </div>
        </header>
        {children}
        <footer className="site-footer">
          <div className="footer-inner">
            <Link href="/" className="footer-brand">AI Trend Radar</Link>
            <p>Find AI tools by task, with sources for every listing.</p>
            <div className="footer-links">
              <Link href="/explore">Explore tools</Link>
              <Link href="/track">Trending</Link>
              <Link href="/how-it-works">How it works</Link>
              <Link href="/privacy">Privacy</Link>
            </div>
            <small>Most descriptions are written by AI from official pages. Check features and terms with each provider.</small>
          </div>
        </footer>
      </body>
    </html>
  );
}
