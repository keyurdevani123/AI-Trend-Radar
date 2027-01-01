import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" className="page-main">
      <section className="page-intro">
        <h1>That page isn’t here.</h1>
        <p>The tool may have been removed or renamed. <Link className="text-link" href="/explore">Search the directory</Link></p>
      </section>
    </main>
  );
}
