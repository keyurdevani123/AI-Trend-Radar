import Link from "next/link";

export function DirectoryNotice({ mode }: { mode: "database" | "sample" }) {
  if (mode === "database") return null;
  return (
    <aside className="directory-notice" role="status">
      <strong>Preview catalog.</strong> These starter listings are local editorial examples, not yet
      loaded from your Supabase catalog. Connect the database and seed reviewed entries to publish
      your live directory. <Link href="/explore">Browse the preview</Link>
    </aside>
  );
}
