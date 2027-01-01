"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main id="main" className="page-main">
      <section className="page-intro">
        <h1>This page didn’t load.</h1>
        <p>The directory may be busy for a moment.</p>
        <button type="button" className="button button-primary" onClick={reset}>Try again</button>
      </section>
    </main>
  );
}
