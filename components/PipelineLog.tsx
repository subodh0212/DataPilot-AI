"use client";

import { AlertCircle, Check, Cpu, Loader2, Play, RadioTower } from "lucide-react";
import { useEffect, useState } from "react";
import { useTheme } from "@/context/ThemeContext";
import type { AnalyzeIntentResponse } from "@/lib/datapilotApi";

type PipelineLogProps = {
  arenaStatus: "idle" | "loading" | "success" | "error";
  errorMessage: string | null;
  intentResult: AnalyzeIntentResponse | null;
  onRunModelArena: (fineTune?: boolean) => void | Promise<void>;
};

const fallbackPipelineSteps = [
  "Task categorization waiting for uploaded dataset",
  "Data cleaning configuration waiting for backend profile",
  "Encoding infrastructure waiting for detected schema",
  "Feature selection waiting for target configuration"
];

export function PipelineLog({
  arenaStatus,
  errorMessage,
  intentResult,
  onRunModelArena
}: PipelineLogProps) {
  const { isDark, tokens } = useTheme();
  const [completedStepCount, setCompletedStepCount] = useState(0);
  const pipelineSteps = intentResult?.pipeline_logs?.length
    ? intentResult.pipeline_logs
    : fallbackPipelineSteps;
  const config = intentResult?.intent_config;
  const confirmationAlert = config
    ? `Task Detected: ${config.task_type} | Target: ${config.target_column_name} | Goal: Prediction | Business Context: ${config.business_context_department}`
    : "Upload a dataset and business objective to activate the backend pipeline.";
  const isRunningArena = arenaStatus === "loading";

  useEffect(() => {
    setCompletedStepCount(0);

    const timers = pipelineSteps.map((_, index) =>
      window.setTimeout(() => {
        setCompletedStepCount(index + 1);
      }, 450 + index * 650)
    );

    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [pipelineSteps]);

  return (
    <section className="grid min-h-[calc(100vh-3rem)] content-center gap-6 py-8">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p
            className={`${tokens.accentText} text-sm font-semibold uppercase tracking-[0.18em]`}
          >
            Core ML Pipeline
          </p>
          <h1
            className={`${tokens.primaryText} mt-3 text-4xl font-semibold tracking-normal sm:text-5xl`}
          >
            Automated engine confirmation log
          </h1>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-slate-950 transition hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-emerald-400/70 disabled:cursor-not-allowed disabled:opacity-70"
            disabled={!intentResult || isRunningArena}
            onClick={() => void onRunModelArena(false)}
            title="Run baseline model arena"
            type="button"
          >
            {isRunningArena ? (
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            ) : (
              <Play aria-hidden="true" className="h-4 w-4" />
            )}
            Run Model Arena
          </button>
          <button
            className={`${tokens.border} ${tokens.primaryText} inline-flex h-11 items-center gap-2 rounded-lg border px-4 text-sm font-semibold transition hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-emerald-400/70 disabled:cursor-not-allowed disabled:opacity-60 ${
              isDark ? "bg-slate-900" : "bg-white"
            }`}
            disabled={!intentResult || isRunningArena}
            onClick={() => void onRunModelArena(true)}
            title="Run fine-tuned model arena"
            type="button"
          >
            {isRunningArena ? (
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            ) : (
              <Cpu aria-hidden="true" className="h-4 w-4" />
            )}
            Fine Tune
          </button>
        </div>
      </div>

      <div
        className={`${tokens.component} ${tokens.border} ${tokens.shadow} rounded-lg border p-5 transition-colors duration-300`}
      >
        <div
          className={`${tokens.accentPanel} ${tokens.accentText} flex flex-col gap-3 rounded-lg border px-4 py-4 text-sm font-semibold sm:flex-row sm:items-center`}
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-slate-950">
            <Cpu aria-hidden="true" className="h-5 w-5" />
          </span>
          <span>{confirmationAlert}</span>
        </div>

        {errorMessage ? (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-400">
            <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        <ol className="mt-8 space-y-0">
          {pipelineSteps.map((step, index) => {
            const isComplete = index < completedStepCount;
            const isActive = index === completedStepCount;

            return (
              <li
                className="relative flex gap-4 pb-8 last:pb-0"
                key={`${step}-${index}`}
              >
                {index < pipelineSteps.length - 1 ? (
                  <span
                    aria-hidden="true"
                    className={`absolute left-5 top-11 h-[calc(100%-2.25rem)] w-px ${
                      isComplete
                        ? "bg-emerald-500"
                        : isDark
                          ? "bg-slate-800"
                          : "bg-slate-200"
                    }`}
                  />
                ) : null}

                <span className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center">
                  {isComplete ? (
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500 text-slate-950 shadow-[0_0_0_6px_rgba(16,185,129,0.12)]">
                      <Check aria-hidden="true" className="h-5 w-5" />
                    </span>
                  ) : (
                    <span
                      className={`flex h-10 w-10 items-center justify-center rounded-full border ${
                        isActive ? "animate-pulse" : ""
                      } ${tokens.accentPanel}`}
                    >
                      <span className="flex h-4 w-4 rounded-full bg-emerald-500" />
                    </span>
                  )}
                </span>

                <div
                  className={`${tokens.border} flex-1 rounded-lg border p-4 ${
                    isDark ? "bg-slate-950" : "bg-slate-50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <p
                      className={`text-sm font-semibold leading-6 ${
                        isComplete ? tokens.primaryText : tokens.secondaryText
                      }`}
                    >
                      {isComplete ? "✓ " : ""}
                      {step}
                    </p>
                    <RadioTower
                      aria-hidden="true"
                      className={`h-4 w-4 shrink-0 ${
                        isComplete ? "text-emerald-500" : tokens.mutedText
                      }`}
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
