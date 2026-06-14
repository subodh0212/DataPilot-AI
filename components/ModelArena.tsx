"use client";

import { AlertCircle, Brain, Gauge, Loader2, Play, Star, Trophy } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import type { ModelArenaResponse } from "@/lib/datapilotApi";

type ModelArenaProps = {
  arenaResult: ModelArenaResponse | null;
  errorMessage: string | null;
  onRunModelArena: (fineTune?: boolean) => void | Promise<void>;
  status: "idle" | "loading" | "success" | "error";
};

export function ModelArena({
  arenaResult,
  errorMessage,
  onRunModelArena,
  status
}: ModelArenaProps) {
  const { isDark, tokens } = useTheme();
  const isLoading = status === "loading";
  const modelRows = arenaResult?.leaderboard ?? [];
  const justification =
    arenaResult?.agent_justification ??
    arenaResult?.strategy_block.model_selection_justification ??
    "Run the model arena to benchmark candidate algorithms against the uploaded dataset.";

  return (
    <section className="grid min-h-[calc(100vh-3rem)] content-center gap-6 py-8">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p
            className={`${tokens.accentText} text-sm font-semibold uppercase tracking-[0.18em]`}
          >
            Leaderboard Arena
          </p>
          <h1
            className={`${tokens.primaryText} mt-3 text-4xl font-semibold tracking-normal sm:text-5xl`}
          >
            Machine learning shootout matrix
          </h1>
          {arenaResult ? (
            <p className={`${tokens.secondaryText} mt-3 max-w-2xl text-sm leading-6`}>
              Trained on {arenaResult.split_summary.train_rows} rows, evaluated
              on {arenaResult.split_summary.test_rows} rows, and aligned across{" "}
              {arenaResult.split_summary.feature_count} encoded features.
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-slate-950 transition hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-emerald-400/70 disabled:cursor-not-allowed disabled:opacity-70"
            disabled={isLoading}
            onClick={() => void onRunModelArena(false)}
            title="Run baseline model arena"
            type="button"
          >
            {isLoading ? (
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            ) : (
              <Play aria-hidden="true" className="h-4 w-4" />
            )}
            Run Arena
          </button>
          <button
            className={`${tokens.border} ${tokens.primaryText} inline-flex h-11 items-center gap-2 rounded-lg border px-4 text-sm font-semibold transition hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-emerald-400/70 disabled:cursor-not-allowed disabled:opacity-60 ${
              isDark ? "bg-slate-900" : "bg-white"
            }`}
            disabled={isLoading}
            onClick={() => void onRunModelArena(true)}
            title="Run randomized search fine tuning"
            type="button"
          >
            {isLoading ? (
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            ) : (
              <Gauge aria-hidden="true" className="h-4 w-4" />
            )}
            Fine Tune
          </button>

          <div
            className={`${tokens.accentPanel} ${tokens.accentText} inline-flex w-fit items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold`}
          >
            <Trophy aria-hidden="true" className="h-4 w-4" />
            {arenaResult ? "Agent selection complete" : "Ready for training"}
          </div>
        </div>
      </div>

      <div
        className={`${tokens.component} ${tokens.border} ${tokens.shadow} rounded-lg border p-5 transition-colors duration-300`}
      >
        {errorMessage ? (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-400">
            <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        {isLoading ? (
          <div
            className={`${tokens.border} flex min-h-64 flex-col items-center justify-center rounded-lg border ${
              isDark ? "bg-slate-950" : "bg-slate-50"
            }`}
          >
            <Loader2 aria-hidden="true" className="h-8 w-8 animate-spin text-emerald-500" />
            <p className={`${tokens.primaryText} mt-4 text-base font-semibold`}>
              Training and evaluating candidate models
            </p>
            <p className={`${tokens.secondaryText} mt-2 text-sm`}>
              FastAPI is preparing the uploaded dataset and scoring the arena.
            </p>
          </div>
        ) : null}

        {!isLoading && modelRows.length === 0 ? (
          <div
            className={`${tokens.border} flex min-h-64 flex-col items-center justify-center rounded-lg border px-6 text-center ${
              isDark ? "bg-slate-950" : "bg-slate-50"
            }`}
          >
            <Brain aria-hidden="true" className={`${tokens.accentText} h-9 w-9`} />
            <p className={`${tokens.primaryText} mt-4 text-base font-semibold`}>
              No model arena result yet
            </p>
            <p className={`${tokens.secondaryText} mt-2 max-w-xl text-sm leading-6`}>
              Upload a dataset, confirm the intent, then run the arena to train
              Random Forest, Gradient Boosting, and Logistic Regression against
              the dynamic backend feature matrix.
            </p>
          </div>
        ) : null}

        {!isLoading && modelRows.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-separate border-spacing-y-3 text-left">
                <thead>
                  <tr className={`${tokens.mutedText} text-xs uppercase tracking-[0.16em]`}>
                    <th className="px-4 py-2 font-semibold">Rank</th>
                    <th className="px-4 py-2 font-semibold">Model Blueprint</th>
                    <th className="px-4 py-2 font-semibold">Performance Score</th>
                    <th className="px-4 py-2 font-semibold">Latency</th>
                    <th className="px-4 py-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {modelRows.map((row) => {
                    const isWinner = row.rank === 1;
                    const isSelectedModel = row.status === "Selected";

                    return (
                      <tr
                        className={`group ${
                          isWinner
                            ? "animate-pulse outline outline-2 outline-emerald-500/70"
                            : ""
                        }`}
                        key={`${row.rank}-${row.model_blueprint}`}
                      >
                        <td
                          className={`rounded-l-lg border-y border-l px-4 py-4 ${
                            isWinner ? "border-emerald-500/70" : tokens.border
                          } ${isDark ? "bg-slate-950" : "bg-slate-50"}`}
                        >
                          <span
                            className={`flex h-9 w-9 items-center justify-center rounded-lg text-sm font-bold ${
                              isWinner
                                ? "bg-emerald-500 text-slate-950"
                                : `${tokens.accentPanel} ${tokens.accentText}`
                            }`}
                          >
                            {row.rank}
                          </span>
                        </td>
                        <td
                          className={`border-y px-4 py-4 ${
                            isWinner ? "border-emerald-500/70" : tokens.border
                          } ${isDark ? "bg-slate-950" : "bg-slate-50"}`}
                        >
                          <div className="flex items-center gap-3">
                            <Brain
                              aria-hidden="true"
                              className={`${tokens.accentText} h-5 w-5`}
                            />
                            <div>
                              <span className={`${tokens.primaryText} block font-semibold`}>
                                {row.model_blueprint}
                              </span>
                              {row.fine_tuned ? (
                                <span className="text-xs font-semibold text-amber-500">
                                  RandomizedSearchCV tuned
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </td>
                        <td
                          className={`border-y px-4 py-4 ${
                            isWinner ? "border-emerald-500/70" : tokens.border
                          } ${isDark ? "bg-slate-950" : "bg-slate-50"}`}
                        >
                          <div className="flex items-center gap-3">
                            <Gauge
                              aria-hidden="true"
                              className="h-4 w-4 text-emerald-500"
                            />
                            <span className={`${tokens.primaryText} font-semibold`}>
                              {row.performance_score}%
                            </span>
                          </div>
                        </td>
                        <td
                          className={`border-y px-4 py-4 ${
                            isWinner ? "border-emerald-500/70" : tokens.border
                          } ${isDark ? "bg-slate-950" : "bg-slate-50"}`}
                        >
                          <span className={`${tokens.secondaryText} font-semibold`}>
                            {row.latency}
                          </span>
                        </td>
                        <td
                          className={`rounded-r-lg border-y border-r px-4 py-4 ${
                            isWinner ? "border-emerald-500/70" : tokens.border
                          } ${isDark ? "bg-slate-950" : "bg-slate-50"}`}
                        >
                          {isWinner && isSelectedModel ? (
                            <span className="inline-flex items-center gap-2 rounded-lg border border-amber-400/50 bg-amber-400/10 px-3 py-2 text-sm font-semibold text-amber-500">
                              <Star
                                aria-hidden="true"
                                className="h-4 w-4 fill-amber-400 text-amber-400"
                              />
                              Selected by Agent
                            </span>
                          ) : (
                            <span
                              className={`${tokens.accentPanel} ${tokens.accentText} inline-flex rounded-lg border px-3 py-2 text-sm font-semibold`}
                            >
                              {row.status}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div
              className={`${tokens.border} mt-4 rounded-lg border p-4 ${
                isDark ? "bg-slate-950" : "bg-slate-50"
              }`}
            >
              <p className={`${tokens.accentText} text-sm font-semibold`}>
                AI Model Justification
              </p>
              <p className={`${tokens.primaryText} mt-2 text-sm leading-6`}>
                {justification}
              </p>
            </div>

            {arenaResult?.failed_models.length ? (
              <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm font-semibold text-amber-500">
                {arenaResult.failed_models.length} model job failed while the
                arena continued with successful candidates.
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </section>
  );
}
