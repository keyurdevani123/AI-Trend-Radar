export type ValidSubmission = {
  name: string;
  url: string;
  reason: string;
  email: string | null;
};

const MAX_LENGTHS = { name: 100, url: 500, reason: 1000, email: 254 };

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function parseSubmission(input: unknown): ValidSubmission | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;

  const fields = input as Record<string, unknown>;
  const name = typeof fields.name === "string" ? fields.name.trim() : "";
  const url = typeof fields.url === "string" ? fields.url.trim() : "";
  const reason = typeof fields.reason === "string" ? fields.reason.trim() : "";
  const email = fields.email === null || fields.email === "" || fields.email === undefined
    ? null
    : fields.email;

  if (
    !name || name.length > MAX_LENGTHS.name ||
    !isValidHttpUrl(url) || url.length > MAX_LENGTHS.url ||
    reason.length < 10 || reason.length > MAX_LENGTHS.reason ||
    (email !== null && (
      typeof email !== "string" ||
      email.length > MAX_LENGTHS.email ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ))
  ) {
    return null;
  }

  return { name, url, reason, email: email as string | null };
}
