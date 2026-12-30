import { timingSafeEqual } from "node:crypto";

export function isAuthorizedAdmin(authorization: string | null, expectedToken: string | undefined): boolean {
  if (!expectedToken || !authorization?.startsWith("Bearer ")) return false;
  const provided = Buffer.from(authorization.slice(7));
  const expected = Buffer.from(expectedToken);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}
