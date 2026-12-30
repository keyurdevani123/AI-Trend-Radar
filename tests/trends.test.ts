import assert from "node:assert/strict";
import test from "node:test";
import { calculateTrends } from "../lib/trends.ts";

const now = new Date("2026-12-17T00:00:00.000Z");
const snapshots = [
  { toolId: "a", toolName: "A", source: "github", category: "coding", capturedAt: "2026-12-09T00:00:00.000Z", value: 100 },
  { toolId: "a", toolName: "A", source: "github", category: "coding", capturedAt: "2026-12-16T00:00:00.000Z", value: 150 },
  { toolId: "b", toolName: "B", source: "github", category: "coding", capturedAt: "2026-12-09T00:00:00.000Z", value: 100 },
  { toolId: "b", toolName: "B", source: "github", category: "coding", capturedAt: "2026-12-16T00:00:00.000Z", value: 120 },
  { toolId: "c", toolName: "C", source: "hacker-news", category: "coding", capturedAt: "2026-12-09T00:00:00.000Z", value: 5 },
  { toolId: "c", toolName: "C", source: "hacker-news", category: "coding", capturedAt: "2026-12-16T00:00:00.000Z", value: 100 },
  { toolId: "d", toolName: "D", source: "github", category: "design", capturedAt: "2026-12-16T00:00:00.000Z", value: 200 },
];

test("popular and rising outputs use source/category cohorts instead of comparing raw totals", () => {
  const trends = calculateTrends(snapshots, now);
  assert.equal(trends.popular.length, 4);
  assert.equal(trends.rising.length, 4);
  assert.equal(trends.popular.find((result) => result.toolId === "a")?.score, 1);
  assert.equal(trends.popular.find((result) => result.toolId === "b")?.score, 0);
  assert.equal(trends.popular.find((result) => result.toolId === "c")?.score, null);
  assert.equal(trends.popular.find((result) => result.toolId === "c")?.limitedData, true);
});

test("rising score favors growth relative to its comparable baseline", () => {
  const trends = calculateTrends(snapshots, now);
  const githubA = trends.rising.find((result) => result.toolId === "a");
  const githubB = trends.rising.find((result) => result.toolId === "b");
  assert.ok(githubA && githubB);
  assert.ok(githubA.score! > githubB.score!);
});

test("a single or stale snapshot is returned as limited data without a score", () => {
  const trends = calculateTrends([snapshots[snapshots.length - 1]], now);
  assert.equal(trends.popular.length, 1);
  assert.equal(trends.rising[0].limitedData, true);
  assert.equal(trends.rising[0].score, null);

  const staleSnapshots = [
    { ...snapshots[0], capturedAt: "2026-12-07T00:00:00.000Z" },
    { ...snapshots[0], capturedAt: "2026-12-14T00:00:00.000Z", value: 125 },
  ];
  const staleTrends = calculateTrends(staleSnapshots, now);
  assert.equal(staleTrends.rising[0].limitedData, true);
  assert.equal(staleTrends.rising[0].score, null);
});

test("preserves a negative observed change instead of presenting it as growth", () => {
  const decreasing = [
    { toolId: "a", toolName: "A", source: "github:stars", category: "coding", capturedAt: "2026-12-09T00:00:00.000Z", value: 30 },
    { toolId: "a", toolName: "A", source: "github:stars", category: "coding", capturedAt: "2026-12-16T00:00:00.000Z", value: 20 },
    { toolId: "b", toolName: "B", source: "github:stars", category: "coding", capturedAt: "2026-12-09T00:00:00.000Z", value: 20 },
    { toolId: "b", toolName: "B", source: "github:stars", category: "coding", capturedAt: "2026-12-16T00:00:00.000Z", value: 10 },
  ];
  const trends = calculateTrends(decreasing, now);
  assert.equal(trends.popular.find((result) => result.toolId === "a")?.change, -10);
  assert.equal(trends.rising.find((result) => result.toolId === "a")?.change, -10);
});
