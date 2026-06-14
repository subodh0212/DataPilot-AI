"use client";

import { Activity, BarChart3, PieChart, TrendingUp } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import type { FeatureImportanceItem, ModelArenaResponse } from "@/lib/datapilotApi";

type DashboardAnalyticsProps = {
  arenaResult: ModelArenaResponse | null;
};

const fallbackFeatureImportance = [
  { feature: "Model arena pending", importance: 0, percentage: 0 }
];

function formatFeatureName(feature: string) {
  return feature.replaceAll("_", " ");
}

function getTopFactors(features: FeatureImportanceItem[]) {
  return features
    .slice(0, 4)
    .map((factor) => `${formatFeatureName(factor.feature)} (${factor.percentage}%)`)
    .join(", ");
}

export function DashboardAnalytics({ arenaResult }: DashboardAnalyticsProps) {
  const { isDark, tokens } = useTheme();
  const accent = isDark ? "#34d399" : "#059669";
  const grid = isDark ? "#1e293b" : "#cbd5e1";
  const muted = isDark ? "#64748b" : "#94a3b8";
  const chartFill = isDark ? "#0f172a" : "#ffffff";
  const secondaryAccent = isDark ? "#38bdf8" : "#0284c7";
  const warningAccent = isDark ? "#fbbf24" : "#d97706";
  const featureImportance =
    arenaResult?.visual_chart_data.feature_importance.length
      ? arenaResult.visual_chart_data.feature_importance
      : fallbackFeatureImportance;
  const strategy = arenaResult?.strategy_block;
  const classDistribution = arenaResult?.visual_chart_data.class_distribution ?? [];
  const firstClass = classDistribution[0];
  const secondClass = classDistribution[1];
  const highlightedClass = classDistribution.find((item) =>
    ["yes", "1", "true", "high", "above_or_equal_median"].includes(
      item.class_label.toLowerCase()
    )
  ) ?? firstClass;
  const highlightedPercentage = highlightedClass?.percentage ?? 0;
  const otherPercentage = Math.max(0, 100 - highlightedPercentage);
  const confidencePoints =
    arenaResult?.visual_chart_data.leaderboard_scores.map((row, index) => [
      24 + index * 155,
      160 - Math.min(95, row.score) * 1.3
    ]) ?? [
      [20, 142],
      [132, 96],
      [248, 76],
      [360, 102],
      [500, 54]
    ];
  const linePath =
    confidencePoints.length > 1
      ? confidencePoints
          .map(([x, y], index) => `${index === 0 ? "M" : "L"}${x} ${y}`)
          .join(" ")
      : "M20 142 L500 54";

  return (
    <section className="grid min-h-[calc(100vh-3rem)] content-center gap-6 py-8">
      <div>
        <p
          className={`${tokens.accentText} text-sm font-semibold uppercase tracking-[0.18em]`}
        >
          Strategic Analytics
        </p>
        <h1
          className={`${tokens.primaryText} mt-3 text-4xl font-semibold tracking-normal sm:text-5xl`}
        >
          Executive decision intelligence
        </h1>
        {!arenaResult ? (
          <p className={`${tokens.secondaryText} mt-3 max-w-2xl text-sm leading-6`}>
            Run the model arena to populate this dashboard with backend-generated
            feature importance, class distribution, and strategic playbooks.
          </p>
        ) : null}
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <article
          className={`${tokens.component} ${tokens.border} ${tokens.shadow} rounded-lg border p-6 transition-colors duration-300`}
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className={`${tokens.accentText} text-sm font-semibold`}>
                The McKinsey Strategic Corporate Brief
              </p>
              <h2 className={`${tokens.primaryText} mt-2 text-2xl font-semibold`}>
                Consultant Card
              </h2>
            </div>
            <span
              className={`${tokens.accentPanel} ${tokens.accentText} flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border`}
            >
              <TrendingUp aria-hidden="true" className="h-5 w-5" />
            </span>
          </div>

          <div className="mt-6 space-y-5">
            <section
              className={`${tokens.border} rounded-lg border p-4 ${
                isDark ? "bg-slate-950" : "bg-slate-50"
              }`}
            >
              <p className={`${tokens.primaryText} text-sm leading-6`}>
                <strong>Top Factors:</strong>{" "}
                {arenaResult ? getTopFactors(featureImportance) : "Waiting for model arena output."}
              </p>
            </section>

            <section
              className={`${tokens.border} rounded-lg border p-4 ${
                isDark ? "bg-slate-950" : "bg-slate-50"
              }`}
            >
              <p className={`${tokens.primaryText} text-sm leading-6`}>
                <strong>Business Explanation Insights:</strong>{" "}
                {strategy?.root_cause_insights?.join(" ") ??
                  "Backend insights will appear after the winning model is selected."}
              </p>
            </section>

            <section
              className={`${tokens.border} rounded-lg border p-4 ${
                isDark ? "bg-slate-950" : "bg-slate-50"
              }`}
            >
              <p className={`${tokens.primaryText} text-sm leading-6`}>
                <strong>Actionable Operational Decisions:</strong>{" "}
                {strategy?.operational_action_playbooks?.join(" ") ??
                  "Operational action playbooks will appear once model scoring completes."}
              </p>
            </section>
          </div>
        </article>

        <article
          className={`${tokens.component} ${tokens.border} ${tokens.shadow} rounded-lg border p-6 transition-colors duration-300`}
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className={`${tokens.accentText} text-sm font-semibold`}>
                Dynamic Visual Chart Canvas Hub
              </p>
              <h2 className={`${tokens.primaryText} mt-2 text-2xl font-semibold`}>
                Predictive intelligence visuals
              </h2>
            </div>
            <span
              className={`${tokens.accentPanel} ${tokens.accentText} flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border`}
            >
              <BarChart3 aria-hidden="true" className="h-5 w-5" />
            </span>
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <section
              className={`${tokens.border} rounded-lg border p-4 ${
                isDark ? "bg-slate-950" : "bg-slate-50"
              }`}
            >
              <div className="flex items-center gap-2">
                <BarChart3
                  aria-hidden="true"
                  className={`${tokens.accentText} h-4 w-4`}
                />
                <p className={`${tokens.primaryText} text-sm font-semibold`}>
                  Feature Importance
                </p>
              </div>
              <div className="mt-5 space-y-3">
                {featureImportance.slice(0, 5).map((factor) => (
                  <div key={factor.feature}>
                    <div className="mb-1 flex items-center justify-between gap-3">
                      <span className={`${tokens.secondaryText} text-xs font-medium`}>
                        {formatFeatureName(factor.feature)}
                      </span>
                      <span className={`${tokens.primaryText} text-xs font-semibold`}>
                        {factor.percentage}%
                      </span>
                    </div>
                    <div
                      className={`h-2 overflow-hidden rounded-full ${
                        isDark ? "bg-slate-800" : "bg-slate-200"
                      }`}
                    >
                      <div
                        className="h-full rounded-full bg-emerald-500"
                        style={{ width: `${Math.min(100, factor.percentage * 2)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section
              className={`${tokens.border} rounded-lg border p-4 ${
                isDark ? "bg-slate-950" : "bg-slate-50"
              }`}
            >
              <div className="flex items-center gap-2">
                <PieChart
                  aria-hidden="true"
                  className={`${tokens.accentText} h-4 w-4`}
                />
                <p className={`${tokens.primaryText} text-sm font-semibold`}>
                  Target Distribution
                </p>
              </div>
              <div className="mt-4 flex items-center justify-center">
                <svg height="148" viewBox="0 0 148 148" width="148">
                  <circle
                    cx="74"
                    cy="74"
                    fill={chartFill}
                    r="51"
                    stroke={secondaryAccent}
                    strokeWidth="22"
                  />
                  <circle
                    cx="74"
                    cy="74"
                    fill="none"
                    r="51"
                    stroke={warningAccent}
                    strokeDasharray={`${highlightedPercentage * 3.2} ${Math.max(
                      0,
                      320 - highlightedPercentage * 3.2
                    )}`}
                    strokeLinecap="round"
                    strokeWidth="22"
                    transform="rotate(-90 74 74)"
                  />
                  <text
                    fill={accent}
                    fontSize="20"
                    fontWeight="700"
                    textAnchor="middle"
                    x="74"
                    y="70"
                  >
                    {highlightedPercentage}%
                  </text>
                  <text
                    fill={muted}
                    fontSize="11"
                    fontWeight="600"
                    textAnchor="middle"
                    x="74"
                    y="88"
                  >
                    {highlightedClass?.class_label ?? "Pending"}
                  </text>
                </svg>
              </div>
              <div className="mt-2 flex flex-wrap justify-center gap-4 text-xs font-semibold">
                <span className="text-amber-500">
                  {highlightedClass?.class_label ?? "Class A"}: {highlightedPercentage}%
                </span>
                <span className="text-sky-500">
                  {secondClass?.class_label ?? firstClass?.class_label ?? "Other"}:{" "}
                  {secondClass?.percentage ?? otherPercentage}%
                </span>
              </div>
            </section>

            <section
              className={`${tokens.border} rounded-lg border p-4 lg:col-span-2 ${
                isDark ? "bg-slate-950" : "bg-slate-50"
              }`}
            >
              <div className="flex items-center gap-2">
                <Activity
                  aria-hidden="true"
                  className={`${tokens.accentText} h-4 w-4`}
                />
                <p className={`${tokens.primaryText} text-sm font-semibold`}>
                  Prediction Confidence Graph
                </p>
              </div>
              <svg
                className="mt-4 h-52 w-full"
                preserveAspectRatio="none"
                viewBox="0 0 520 190"
              >
                {[30, 70, 110, 150].map((y) => (
                  <line
                    key={`h-${y}`}
                    stroke={grid}
                    strokeWidth="1"
                    x1="0"
                    x2="520"
                    y1={y}
                    y2={y}
                  />
                ))}
                {[60, 160, 260, 360, 460].map((x) => (
                  <line
                    key={`v-${x}`}
                    stroke={grid}
                    strokeWidth="1"
                    x1={x}
                    x2={x}
                    y1="12"
                    y2="176"
                  />
                ))}
                <path
                  d={linePath}
                  fill="none"
                  stroke={accent}
                  strokeLinecap="round"
                  strokeWidth="4"
                />
                <path
                  d="M20 156 C72 135 110 132 150 111 S218 80 256 99 318 151 372 122 432 71 500 88"
                  fill="none"
                  stroke={secondaryAccent}
                  strokeLinecap="round"
                  strokeWidth="2"
                  strokeDasharray="7 8"
                />
                {confidencePoints.map(([x, y]) => (
                  <circle
                    cx={x}
                    cy={y}
                    fill={chartFill}
                    key={`${x}-${y}`}
                    r="7"
                    stroke={accent}
                    strokeWidth="4"
                  />
                ))}
              </svg>
            </section>
          </div>
        </article>
      </div>
    </section>
  );
}
