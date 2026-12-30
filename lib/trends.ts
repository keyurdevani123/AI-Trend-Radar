export type MetricSnapshot = {
  toolId: string;
  toolName: string;
  source: string;
  category: string;
  capturedAt: string;
  value: number;
};

export type TrendResult = {
  toolId: string;
  toolName: string;
  source: string;
  category: string;
  change: number;
  growthRate: number;
  score: number | null;
  limitedData: boolean;
};

type ToolWindow = {
  toolId: string;
  toolName: string;
  source: string;
  category: string;
  earlier: MetricSnapshot | null;
  latest: MetricSnapshot;
};

const DAY_MS = 24 * 60 * 60 * 1000;

function latestWindows(snapshots: MetricSnapshot[], now: number): ToolWindow[] {
  const grouped = new Map<string, MetricSnapshot[]>();
  for (const snapshot of snapshots) {
    if (!Number.isFinite(snapshot.value) || snapshot.value < 0) continue;
    const bucket = `${snapshot.source}\u0000${snapshot.category}\u0000${snapshot.toolId}`;
    const values = grouped.get(bucket) ?? [];
    values.push(snapshot);
    grouped.set(bucket, values);
  }

  const windows: ToolWindow[] = [];
  for (const values of grouped.values()) {
    values.sort((left, right) => Date.parse(left.capturedAt) - Date.parse(right.capturedAt));
    const latest = values[values.length - 1];
    if (!latest || Date.parse(latest.capturedAt) > now) continue;

    const earlier = values.length < 2 || now - Date.parse(latest.capturedAt) > 2 * DAY_MS
      ? null
      : [...values].reverse().find((snapshot) => {
          const age = Date.parse(latest.capturedAt) - Date.parse(snapshot.capturedAt);
          return age >= 6 * DAY_MS && age <= 9 * DAY_MS;
        }) ?? null;

    windows.push({
      toolId: latest.toolId,
      toolName: latest.toolName,
      source: latest.source,
      category: latest.category,
      earlier,
      latest,
    });
  }
  return windows;
}

function normalizeLog(values: number[]): number[] {
  if (values.length === 0) return [];
  const logged = values.map((value) => Math.log1p(Math.max(0, value)));
  const minimum = Math.min(...logged);
  const maximum = Math.max(...logged);
  if (maximum === minimum) return logged.map(() => 1);
  return logged.map((value) => (value - minimum) / (maximum - minimum));
}

function rankWindows(windows: ToolWindow[], now: number, type: "popular" | "rising"): TrendResult[] {
  const cohorts = new Map<string, ToolWindow[]>();
  for (const window of windows) {
    if (!window.earlier) continue;
    const key = `${window.source}\u0000${window.category}`;
    const cohort = cohorts.get(key) ?? [];
    cohort.push(window);
    cohorts.set(key, cohort);
  }

  const results: TrendResult[] = windows
    .filter((window) => !window.earlier)
    .map((window) => limitedTrendData(window));
  for (const cohort of cohorts.values()) {
    if (cohort.length < 2) {
      results.push(...cohort.map((window) => limitedTrendData(window)));
      continue;
    }
    const changes = cohort.map(({ earlier, latest }) => latest.value - earlier!.value);
    const positiveChanges = changes.map((change) => Math.max(0, change));
    const growthRates = cohort.map(({ earlier }, index) =>
      positiveChanges[index] / Math.max(earlier!.value, 1),
    );
    const engagementScores = normalizeLog(positiveChanges);
    const growthScores = normalizeLog(growthRates);
    const freshnessScores = normalizeLog(
      cohort.map(({ latest }) => Math.max(0, 7 - (now - Date.parse(latest.capturedAt)) / DAY_MS)),
    );

    cohort.forEach((window, index) => {
      const score = type === "popular"
        ? engagementScores[index]
        : 0.5 * growthScores[index] + 0.3 * engagementScores[index] + 0.2 * freshnessScores[index];
      results.push({
        toolId: window.toolId,
        toolName: window.toolName,
        source: window.source,
        category: window.category,
        change: changes[index],
        growthRate: growthRates[index],
        score,
        limitedData: false,
      });
    });
  }

  return results.sort((left, right) => (right.score ?? 0) - (left.score ?? 0));
}

export function calculateTrends(
  snapshots: MetricSnapshot[],
  now: Date = new Date(),
): { popular: TrendResult[]; rising: TrendResult[] } {
  const windows = latestWindows(snapshots, now.getTime());
  return {
    popular: rankWindows(windows, now.getTime(), "popular"),
    rising: rankWindows(windows, now.getTime(), "rising"),
  };
}

export function limitedTrendData(
  tool: Pick<MetricSnapshot, "toolId" | "toolName" | "source" | "category">,
): TrendResult {
  return {
    ...tool,
    change: 0,
    growthRate: 0,
    score: null,
    limitedData: true,
  };
}
