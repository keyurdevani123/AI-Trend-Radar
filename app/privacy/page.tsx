import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What AI Trend Radar stores when you browse or suggest a tool.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  return (
    <main id="main" className="page-main">
      <section className="page-intro"><h1>Privacy</h1></section>
      <article className="section-wrap prose">
        <h2>Browsing</h2>
        <p>There are no accounts, advertising trackers, or cookies set by this site. Our hosting provider may keep standard server logs.</p>
        <p>Tools you save or pick to compare are kept in your own browser and never sent to us. Project pictures load from GitHub, so GitHub can see that a browser requested them.</p>
        <h2>Suggesting a tool</h2>
        <p>We store what you type in the form. Your email is optional and only used to ask about your suggestion.</p>
        <p>To limit spam we store a scrambled form of your IP address, never the address itself, and delete it after about 30 days.</p>
        <p>AI services may read the public website you suggest. Your email and message are never sent to them.</p>
        <h2>Contact</h2>
        <p>{contact
          ? <>To ask about or delete something you sent, write to <a href={`mailto:${contact}`}>{contact}</a>.</>
          : "To ask about or delete something you sent, use the suggestion form and include your email."}</p>
      </article>
    </main>
  );
}
