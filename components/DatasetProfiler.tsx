"use client";

import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  Database,
  FileSpreadsheet,
  Loader2,
  UploadCloud
} from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useTheme } from "@/context/ThemeContext";
import type { ProfileDatasetResponse } from "@/lib/datapilotApi";

type ProfilerStatus = "idle" | "loading" | "success" | "error";

type DatasetProfilerProps = {
  activeDatasetName: string | null;
  errorMessage: string | null;
  onContinue: () => void;
  onFileSelected: (file: File) => void | Promise<void>;
  onReset: () => void;
  onSampleProfiled: () => void | Promise<void>;
  profileResult: ProfileDatasetResponse | null;
  status: ProfilerStatus;
};

const ringRadius = 52;
const ringCircumference = 2 * Math.PI * ringRadius;

function formatValue(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === "") {
    return "Pending";
  }

  return String(value);
}

export function DatasetProfiler({
  activeDatasetName,
  errorMessage,
  onContinue,
  onFileSelected,
  onReset,
  onSampleProfiled,
  profileResult,
  status
}: DatasetProfilerProps) {
  const { isDark, tokens } = useTheme();
  const fileInputId = useId();
  const [isDragging, setIsDragging] = useState(false);
  const [isRingReady, setIsRingReady] = useState(false);
  const isLoading = status === "loading";
  const isProfiled = status === "success" && Boolean(profileResult);
  const readinessScore = profileResult?.metadata.readiness_score ?? 0;
  const metadataStats = [
    { label: "Rows", value: profileResult?.metadata.rows },
    { label: "Columns", value: profileResult?.metadata.columns },
    {
      label: "Missing Cells",
      value:
        profileResult?.metadata.missing_percentage !== undefined
          ? `${profileResult.metadata.missing_percentage}%`
          : undefined
    },
    {
      label: "Numeric Columns",
      value: profileResult?.metadata.numeric_columns.length
    },
    {
      label: "Categorical Columns",
      value: profileResult?.metadata.categorical_columns.length
    }
  ];
  const readinessBadges = (
    profileResult?.metadata.target_columns.length
      ? profileResult.metadata.target_columns.slice(0, 3).map((target) => {
          const label = target.binary_like ? "Classification" : "Candidate";

          return `${target.column} - ${label}`;
        })
      : [
          profileResult?.data_config.recommended_target_column
            ? `${profileResult.data_config.recommended_target_column} - Target`
            : "Target detection pending"
        ]
  );

  useEffect(() => {
    if (!isProfiled) {
      setIsRingReady(false);
      return;
    }

    const frame = requestAnimationFrame(() => {
      setIsRingReady(true);
    });

    return () => cancelAnimationFrame(frame);
  }, [isProfiled]);

  function handleFileSelection(fileList: FileList | null) {
    const file = fileList?.[0];

    if (!file || isLoading) {
      return;
    }

    void onFileSelected(file);
  }

  return (
    <section className="grid min-h-[calc(100vh-3rem)] content-center gap-6 py-8">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p
            className={`${tokens.accentText} text-sm font-semibold uppercase tracking-[0.18em]`}
          >
            Automated Profiling Hub
          </p>
          <h1
            className={`${tokens.primaryText} mt-3 text-4xl font-semibold tracking-normal sm:text-5xl`}
          >
            Data upload and readiness scan
          </h1>
          <p className={`${tokens.secondaryText} mt-3 max-w-2xl text-base leading-7`}>
            Dataset structure, target candidates, and modeling readiness are
            evaluated by the FastAPI profiling engine before pipeline tuning.
          </p>
        </div>

        <div
          className={`${tokens.accentPanel} ${tokens.accentText} inline-flex w-fit items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold`}
        >
          <Database aria-hidden="true" className="h-4 w-4" />
          Backend Readiness Scan
        </div>
      </div>

      {!isProfiled ? (
        <div
          className={`${tokens.component} ${tokens.border} ${tokens.shadow} rounded-lg border p-5 transition-all duration-300`}
        >
          <div
            className={`rounded-lg border-2 border-dashed px-6 py-12 text-center transition-all duration-300 ${
              isDragging
                ? "border-emerald-500 bg-emerald-500/10"
                : `${tokens.border} ${isDark ? "bg-slate-950" : "bg-slate-50"}`
            } ${isLoading ? "opacity-70" : "opacity-100"}`}
            onDragEnter={(event) => {
              event.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={(event) => {
              event.preventDefault();
              setIsDragging(false);
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setIsDragging(true);
            }}
            onDrop={(event) => {
              event.preventDefault();
              setIsDragging(false);
              handleFileSelection(event.dataTransfer.files);
            }}
          >
            <div className="mx-auto flex max-w-xl flex-col items-center">
              <span
                className={`${tokens.accentPanel} ${tokens.accentText} flex h-14 w-14 items-center justify-center rounded-lg border`}
              >
                {isLoading ? (
                  <Loader2 aria-hidden="true" className="h-7 w-7 animate-spin" />
                ) : (
                  <UploadCloud aria-hidden="true" className="h-7 w-7" />
                )}
              </span>
              <p className={`${tokens.primaryText} mt-5 text-xl font-semibold`}>
                {isLoading ? "Profiling dataset through FastAPI" : "Drop CSV or Excel data"}
              </p>
              <p className={`${tokens.secondaryText} mt-2 text-sm leading-6`}>
                {isLoading
                  ? `${activeDatasetName ?? "Dataset"} is being uploaded, parsed, and scanned.`
                  : "CSV, XLS, and XLSX selections are accepted."}
              </p>

              {status === "error" && errorMessage ? (
                <div className="mt-5 flex max-w-xl items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-left text-sm font-semibold text-red-400">
                  <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              ) : null}

              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <label
                  className={`${tokens.component} ${tokens.border} ${tokens.primaryText} inline-flex h-11 cursor-pointer items-center gap-2 rounded-lg border px-4 text-sm font-semibold transition hover:-translate-y-0.5 focus-within:ring-2 focus-within:ring-emerald-400/70`}
                  htmlFor={fileInputId}
                >
                  <FileSpreadsheet aria-hidden="true" className="h-4 w-4" />
                  Select File
                  <input
                    accept=".csv,.xls,.xlsx,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    className="sr-only"
                    disabled={isLoading}
                    id={fileInputId}
                    onChange={(event) =>
                      handleFileSelection(event.currentTarget.files)
                    }
                    type="file"
                  />
                </label>

                <button
                  className="inline-flex h-11 items-center gap-2 rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-slate-950 transition hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-emerald-400/70 disabled:cursor-not-allowed disabled:opacity-70"
                  disabled={isLoading}
                  onClick={() => void onSampleProfiled()}
                  title="Load sample attrition dataset"
                  type="button"
                >
                  ⚡ Load Sample Attrition Dataset (1,470 Rows)
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {isProfiled && profileResult ? (
        <div
          className={`${tokens.component} ${tokens.border} ${tokens.shadow} grid translate-y-0 gap-5 rounded-lg border p-5 opacity-100 transition-all duration-500 lg:grid-cols-[0.9fr_1.1fr]`}
        >
          <section
            className={`${tokens.border} rounded-lg border p-5 ${
              isDark ? "bg-slate-950" : "bg-slate-50"
            }`}
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className={`${tokens.primaryText} text-lg font-semibold`}>
                  Metadata Matrix
                </p>
                <p className={`${tokens.secondaryText} mt-1 text-sm`}>
                  {profileResult.metadata.filename ?? activeDatasetName}
                </p>
              </div>
              <FileSpreadsheet
                aria-hidden="true"
                className={`${tokens.accentText} h-5 w-5`}
              />
            </div>

            <div className="mt-5 space-y-3">
              {metadataStats.map((stat) => (
                <div
                  className={`${tokens.border} flex items-center justify-between gap-4 rounded-lg border px-4 py-3 ${
                    isDark ? "bg-slate-900" : "bg-white"
                  }`}
                  key={stat.label}
                >
                  <span className={`${tokens.secondaryText} text-sm font-medium`}>
                    {stat.label}
                  </span>
                  <span className={`${tokens.primaryText} text-base font-semibold`}>
                    {formatValue(stat.value)}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section
            className={`${tokens.border} rounded-lg border p-5 ${
              isDark ? "bg-slate-950" : "bg-slate-50"
            }`}
          >
            <div className="grid gap-5 md:grid-cols-[11rem_1fr] md:items-center">
              <div className="relative mx-auto h-44 w-44">
                <svg
                  aria-hidden="true"
                  className="-rotate-90"
                  height="176"
                  viewBox="0 0 144 144"
                  width="176"
                >
                  <circle
                    className={isDark ? "stroke-slate-800" : "stroke-slate-200"}
                    cx="72"
                    cy="72"
                    fill="none"
                    r={ringRadius}
                    strokeWidth="12"
                  />
                  <circle
                    className="stroke-emerald-500 transition-[stroke-dashoffset] duration-1000 ease-out"
                    cx="72"
                    cy="72"
                    fill="none"
                    r={ringRadius}
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={
                      ringCircumference *
                      (1 - (isRingReady ? readinessScore : 0) / 100)
                    }
                    strokeLinecap="round"
                    strokeWidth="12"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span
                    className={`${tokens.primaryText} text-4xl font-semibold tracking-normal`}
                  >
                    {readinessScore}
                  </span>
                  <span className={`${tokens.secondaryText} text-sm font-semibold`}>
                    /100
                  </span>
                </div>
              </div>

              <div>
                <p className={`${tokens.primaryText} text-lg font-semibold`}>
                  DataPilot Readiness Matrix
                </p>
                <p className={`${tokens.secondaryText} mt-1 text-sm`}>
                  Dataset Readiness Score: {readinessScore}/100
                </p>

                <div className="mt-5 flex flex-wrap gap-2">
                  {readinessBadges.map((badge) => (
                    <span
                      className={`${tokens.accentPanel} ${tokens.accentText} inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold`}
                      key={badge}
                    >
                      <BadgeCheck aria-hidden="true" className="h-4 w-4" />
                      [✓ {badge}]
                    </span>
                  ))}
                </div>

                <div className="mt-6 flex flex-wrap gap-3">
                  <button
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-500 px-3 text-sm font-semibold text-slate-950 transition hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-emerald-400/70"
                    onClick={onContinue}
                    title="Continue to pipeline tuning"
                    type="button"
                  >
                    Continue to Pipeline
                    <ArrowRight aria-hidden="true" className="h-4 w-4" />
                  </button>
                  <button
                    className={`${tokens.border} ${tokens.primaryText} inline-flex h-10 items-center rounded-lg border px-3 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-emerald-400/70 ${
                      isDark ? "bg-slate-900" : "bg-white"
                    }`}
                    onClick={onReset}
                    title="Reset profiler"
                    type="button"
                  >
                    Reset Upload
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}
