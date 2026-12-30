import { createHmac } from "node:crypto";
import { parseSubmission } from "@/lib/submission-validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Please submit valid form data." }, { status: 400 });
  }

  const submission = parseSubmission(input);
  if (!submission) {
    return Response.json({ error: "Check the tool name, website, reason, and optional email." }, { status: 400 });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return Response.json(
      { error: "Suggestions are temporarily unavailable because this site has not been connected to its review database." },
      { status: 503 },
    );
  }

  const forwardedFor = request.headers.get("x-forwarded-for");
  const clientIp =
    request.headers.get("x-real-ip") ??
    (forwardedFor ? forwardedFor.split(",").pop()?.trim() : null) ??
    (process.env.NODE_ENV === "development" ? "localhost" : null);
  if (!clientIp) {
    return Response.json({ error: "Suggestions are temporarily unavailable because request protection could not be verified." }, { status: 503 });
  }

  const baseUrl = supabaseUrl.replace(/\/$/, "");
  const rateLimitResponse = await fetch(`${baseUrl}/rest/v1/rpc/consume_submission_rate_limit`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      p_bucket_date: new Date().toISOString().slice(0, 10),
      p_ip_hash: createHmac("sha256", serviceKey).update(clientIp).digest("hex"),
      p_limit: 5,
    }),
    cache: "no-store",
  });
  if (!rateLimitResponse.ok) {
    console.error("Suggestion rate limit check failed", { status: rateLimitResponse.status });
    return Response.json({ error: "Suggestions are temporarily unavailable. Please try again later." }, { status: 503 });
  }
  if (await rateLimitResponse.json() !== true) {
    return Response.json(
      { error: "Daily suggestion limit reached. Please try again tomorrow." },
      { status: 429, headers: { "Retry-After": "86400" } },
    );
  }

  const result = await fetch(`${baseUrl}/rest/v1/submissions`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify({
      name: submission.name,
      url: submission.url,
      reason: submission.reason,
      submitter_email: submission.email,
      status: "pending",
    }),
    cache: "no-store",
  });

  if (!result.ok) {
    console.error("Suggestion persistence failed", { status: result.status });
    return Response.json({ error: "We could not save your suggestion. Please try again later." }, { status: 502 });
  }

  return Response.json({ ok: true }, { status: 201 });
}
