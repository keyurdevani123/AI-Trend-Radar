/** Three columns is the most that stays readable on a laptop. */
export const MAX_COMPARE = 3;

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function parseCompare(value: string | string[] | undefined): string[] {
  const slugs = (Array.isArray(value) ? value.join(",") : value ?? "").split(",").filter((slug) => SLUG.test(slug));
  return [...new Set(slugs)].slice(0, MAX_COMPARE);
}

export const compareHref = (slugs: readonly string[]) => (slugs.length ? `/compare?tools=${slugs.join(",")}` : "/compare");
