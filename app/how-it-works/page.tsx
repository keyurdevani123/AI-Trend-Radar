import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "How listings are made",
  description: "Where AI Trend Radar finds tools, how AI writes the descriptions, and what New, Popular, and Rising mean.",
  alternates: { canonical: "/how-it-works" },
};

export default function HowItWorksPage() {
  return (
    <main id="main" className="page-main">
      <section className="page-intro"><h1>How listings are made</h1></section>
      <article className="section-wrap prose">
        <h2>Finding tools</h2>
        <p>Twice a day we look through GitHub topics and recent “Show HN” launches on Hacker News. Lists, courses, abandoned projects, and projects with unusual star patterns are filtered out. People can also <Link href="/suggest">suggest a tool</Link>.</p>
        <h2>Writing descriptions</h2>
        <p>Most listings are written by AI using only the project’s own page. Before one is published, automatic checks confirm that it quotes that page correctly, that every number in it appears there, and that it has no advertising language. Anything uncertain waits for a person.</p>
        <p>Automatic checks can still miss mistakes. Each tool page says whether a person has reviewed it, and has a link to report a problem.</p>
        <h2>New, Popular, and Rising</h2>
        <ul>
          <li><strong>New</strong> is the date a tool was added here, not its launch date.</li>
          <li><strong>Popular</strong> is the total number of GitHub stars.</li>
          <li><strong>Rising</strong> is star growth over about seven days, relative to the project’s size. Until a week of history exists, it shows average stars per day since launch for projects under a year old.</li>
        </ul>
        <p>Tools without a public repository, such as ChatGPT, have no star count and do not appear in Popular or Rising. That says nothing about their quality.</p>
        <h2>Pricing</h2>
        <p>“Free” on an open-source project means its licence lets you use the software for free. Hosting, hardware, or paid cloud versions may still cost money. Prices without a recent check are marked unverified.</p>
        <h2>Independence</h2>
        <p>No one can pay for a listing or a better position.</p>
      </article>
    </main>
  );
}
