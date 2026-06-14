"use client";

import {
  CheckCircle2,
  Circle,
  CircleDot,
  Gauge,
  Moon,
  Sun
} from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import { useWorkspace, workflowPhases } from "@/context/WorkspaceContext";

export function Sidebar() {
  const { isDark, tokens, toggleTheme } = useTheme();
  const { activePhase, activeWorkflowIndex, setActiveWorkflowIndex } =
    useWorkspace();

  return (
    <aside
      className={`${tokens.component} ${tokens.border} ${tokens.primaryText} sticky top-0 flex h-screen w-80 shrink-0 flex-col border-r px-5 py-6 transition-colors duration-300`}
    >
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className={`${tokens.accentText} text-xs font-semibold uppercase tracking-[0.2em]`}>
            Command OS
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-normal">
            DataPilot AI
          </h1>
        </div>

        <button
          aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
          aria-pressed={isDark}
          className={`${tokens.border} relative h-10 w-16 rounded-full border transition-colors duration-300 focus:outline-none focus:ring-2 focus:ring-emerald-400/70`}
          onClick={toggleTheme}
          title={isDark ? "Switch to light theme" : "Switch to dark theme"}
          type="button"
        >
          <span
            className={`absolute inset-1 rounded-full transition-colors duration-300 ${
              isDark ? "bg-slate-950" : "bg-slate-100"
            }`}
          />
          <Sun
            aria-hidden="true"
            className={`absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 transition-colors duration-300 ${
              isDark ? "text-slate-600" : "text-amber-500"
            }`}
          />
          <Moon
            aria-hidden="true"
            className={`absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 transition-colors duration-300 ${
              isDark ? "text-emerald-300" : "text-slate-400"
            }`}
          />
          <span
            className={`absolute top-1 flex h-8 w-8 items-center justify-center rounded-full transition-transform duration-300 ${
              isDark
                ? "translate-x-7 bg-emerald-500 text-slate-950"
                : "translate-x-1 bg-white text-amber-500 shadow-sm"
            }`}
          >
            {isDark ? (
              <Moon aria-hidden="true" className="h-4 w-4" />
            ) : (
              <Sun aria-hidden="true" className="h-4 w-4" />
            )}
          </span>
        </button>
      </div>

      <div className={`${tokens.accentPanel} mt-8 rounded-lg border p-4`}>
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500 text-slate-950">
            <Gauge aria-hidden="true" className="h-5 w-5" />
          </span>
          <div>
            <p className={`${tokens.accentText} text-sm font-semibold`}>
              Active Workflow
            </p>
            <p className={`${tokens.secondaryText} text-sm`}>
              {activePhase.label}
            </p>
          </div>
        </div>
      </div>

      <nav aria-label="DataPilot workflow pipeline" className="mt-8 flex-1">
        <ol className="space-y-0">
          {workflowPhases.map((phase, index) => {
            const isActive = phase.index === activeWorkflowIndex;
            const isComplete = phase.index < activeWorkflowIndex;
            const isQueued = phase.index > activeWorkflowIndex;

            return (
              <li className="relative flex gap-4 pb-7 last:pb-0" key={phase.label}>
                {index < workflowPhases.length - 1 ? (
                  <span
                    aria-hidden="true"
                    className={`absolute left-5 top-11 h-[calc(100%-2.25rem)] w-px ${
                      isComplete ? "bg-emerald-500" : isDark ? "bg-slate-800" : "bg-slate-200"
                    }`}
                  />
                ) : null}

                <button
                  aria-current={isActive ? "step" : undefined}
                  className="group grid min-w-0 flex-1 grid-cols-[2.5rem_minmax(0,1fr)] gap-4 rounded-lg text-left focus:outline-none focus:ring-2 focus:ring-emerald-400/70"
                  onClick={() => setActiveWorkflowIndex(phase.index)}
                  type="button"
                >
                  <span
                    className={`relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors duration-300 ${
                      isActive
                        ? `${tokens.accentPanel} border-emerald-500/30`
                        : isComplete
                          ? "border-emerald-500/40 bg-emerald-500/10"
                          : `${tokens.border} ${isDark ? "bg-slate-950" : "bg-slate-100"}`
                    }`}
                  >
                    {isComplete ? (
                      <CheckCircle2
                        aria-hidden="true"
                        className="h-5 w-5 text-emerald-500"
                      />
                    ) : null}
                    {isActive ? (
                      <CircleDot
                        aria-hidden="true"
                        className="h-5 w-5 animate-pulse text-emerald-400"
                      />
                    ) : null}
                    {isQueued ? (
                      <Circle
                        aria-hidden="true"
                        className="h-5 w-5 text-slate-600 dark:text-slate-700"
                      />
                    ) : null}
                  </span>

                  <span className="min-w-0 pt-1">
                    <span
                      className={`block text-sm font-semibold transition-colors duration-300 ${
                        isActive
                          ? tokens.accentText
                          : isComplete
                            ? tokens.primaryText
                            : tokens.secondaryText
                      }`}
                    >
                      {phase.label}
                    </span>
                    <span
                      className={`mt-1 block text-xs font-medium ${
                        isActive
                          ? tokens.primaryText
                          : isQueued
                            ? tokens.mutedText
                            : "text-emerald-500"
                      }`}
                    >
                      {isActive
                        ? "Active"
                        : isComplete
                          ? "Complete"
                          : "Pending"}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
    </aside>
  );
}
