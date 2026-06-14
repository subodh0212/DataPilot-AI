"use client";

import { ArrowRight, BrainCircuit, Search } from "lucide-react";
import { useId } from "react";
import { useTheme } from "@/context/ThemeContext";

const problemChips = [
  "Predict employee attrition",
  "Forecast sales",
  "Predict customer churn",
  "Detect fraudulent transactions",
  "Identify key factors affecting revenue"
];

type LandingPageProps = {
  selectedProblem: string;
  onProblemChange: (problem: string) => void;
  onContinue: () => void;
};

export function LandingPage({
  selectedProblem,
  onProblemChange,
  onContinue
}: LandingPageProps) {
  const { isDark, tokens } = useTheme();
  const problemInputId = useId();

  return (
    <section className="grid min-h-[calc(100vh-3rem)] place-items-center py-8">
      <div className="w-full max-w-5xl">
        <div className="max-w-4xl">
          <div
            className={`${tokens.accentPanel} ${tokens.accentText} inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold`}
          >
            <BrainCircuit aria-hidden="true" className="h-4 w-4" />
            Autonomous ML command center
          </div>

          <h1
            className={`${tokens.primaryText} mt-6 text-5xl font-semibold tracking-normal sm:text-6xl lg:text-7xl`}
          >
            DataPilot AI
          </h1>
          <p
            className={`${tokens.secondaryText} mt-6 max-w-3xl text-xl leading-8 sm:text-2xl`}
          >
            Upload data. Ask a business question. Get predictions, insights,
            visualizations, and deployable ML code.
          </p>
        </div>

        <div
          className={`${tokens.component} ${tokens.border} ${tokens.shadow} mt-10 rounded-lg border p-4 transition-colors duration-300 sm:p-5`}
        >
          <label
            className={`${tokens.primaryText} mb-3 block text-sm font-semibold`}
            htmlFor={problemInputId}
          >
            What problem are you trying to solve?
          </label>
          <div
            className={`${tokens.border} flex min-h-24 items-start gap-3 rounded-lg border px-4 py-4 ${
              isDark ? "bg-slate-950" : "bg-slate-50"
            }`}
          >
            <Search
              aria-hidden="true"
              className={`${tokens.accentText} mt-1 h-5 w-5 shrink-0`}
            />
            <textarea
              className={`${tokens.primaryText} min-h-16 flex-1 resize-none bg-transparent text-lg outline-none placeholder:text-slate-500`}
              id={problemInputId}
              onChange={(event) => onProblemChange(event.target.value)}
              placeholder="Describe the prediction, forecast, or decision signal..."
              value={selectedProblem}
            />
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {problemChips.map((chip) => {
              const isSelected = selectedProblem === chip;

              return (
                <button
                  className={`rounded-lg border px-3 py-2 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-emerald-400/70 ${
                    isSelected
                      ? `${tokens.accentPanel} ${tokens.accentText}`
                      : `${tokens.border} ${tokens.secondaryText} ${
                          isDark
                            ? "bg-slate-950 hover:border-slate-700"
                            : "bg-slate-50 hover:border-slate-300"
                        }`
                  }`}
                  key={chip}
                  onClick={() => onProblemChange(chip)}
                  type="button"
                >
                  [{chip}]
                </button>
              );
            })}
          </div>

          <div className="mt-5 flex justify-end">
            <button
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-slate-950 transition hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-emerald-400/70"
              onClick={onContinue}
              title="Continue to dataset profiling"
              type="button"
            >
              Continue
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
