import assert from "node:assert/strict";
import test from "node:test";
import { parseSubmission } from "../lib/submission-validation.ts";
import { isAuthorizedAdmin } from "../lib/admin-auth.ts";

const validInput = {
  name: "Example AI",
  url: "https://example.com/product",
  reason: "Useful for a clear, specific workflow.",
};

test("valid suggestions are trimmed and accept an optional email", () => {
  assert.deepEqual(parseSubmission({ ...validInput, name: " Example AI ", email: "person@example.com" }), {
    name: "Example AI",
    url: validInput.url,
    reason: validInput.reason,
    email: "person@example.com",
  });
  assert.equal(parseSubmission(validInput)?.email, null);
});

test("rejects malformed, oversized, and non-web URLs", () => {
  assert.equal(parseSubmission(null), null);
  assert.equal(parseSubmission({ ...validInput, url: "javascript:alert(1)" }), null);
  assert.equal(parseSubmission({ ...validInput, name: "x".repeat(101) }), null);
  assert.equal(parseSubmission({ ...validInput, reason: "short" }), null);
});

test("rejects invalid optional email addresses", () => {
  assert.equal(parseSubmission({ ...validInput, email: "not-an-email" }), null);
  assert.equal(parseSubmission({ ...validInput, email: "a".repeat(255) + "@example.com" }), null);
});

test("admin authorization requires an exact bearer token and configured secret", () => {
  assert.equal(isAuthorizedAdmin("Bearer secret-token", "secret-token"), true);
  assert.equal(isAuthorizedAdmin("Bearer wrong-token", "secret-token"), false);
  assert.equal(isAuthorizedAdmin("secret-token", "secret-token"), false);
  assert.equal(isAuthorizedAdmin("Bearer secret-token", undefined), false);
});
