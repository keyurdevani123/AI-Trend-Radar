/** Shown when the site has no working database connection. */
export function Unavailable({ message }: { message: string }) {
  return (
    <main id="main" className="page-main">
      <section className="page-intro">
        <h1>The directory is unavailable.</h1>
        <p>{message}</p>
      </section>
    </main>
  );
}
