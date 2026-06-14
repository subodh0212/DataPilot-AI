"use client";

import { useState } from "react";
import { CodeExporter } from "@/components/CodeExporter";
import { DashboardAnalytics } from "@/components/DashboardAnalytics";
import { DataChatBot } from "@/components/DataChatBot";
import { DatasetProfiler } from "@/components/DatasetProfiler";
import { LandingPage } from "@/components/LandingPage";
import { ModelArena } from "@/components/ModelArena";
import { PipelineLog } from "@/components/PipelineLog";
import { useTheme } from "@/context/ThemeContext";
import { useWorkspace, workflowPhases } from "@/context/WorkspaceContext";
import {
  analyzeIntent,
  createSampleAttritionFile,
  profileDataset,
  runModelArena,
  type AnalyzeIntentResponse,
  type ModelArenaResponse,
  type ProfileDatasetResponse
} from "@/lib/datapilotApi";

type RequestStatus = "idle" | "loading" | "success" | "error";

const defaultBusinessProblem = "Predict employee attrition";

function wait(milliseconds: number) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, milliseconds);
  });
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unexpected request failure.";
}

export default function Home() {
  const { isDark, tokens } = useTheme();
  const { activeWorkflowIndex, setActiveWorkflowIndex } = useWorkspace();
  const [businessProblem, setBusinessProblem] = useState("");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [profileResult, setProfileResult] =
    useState<ProfileDatasetResponse | null>(null);
  const [intentResult, setIntentResult] =
    useState<AnalyzeIntentResponse | null>(null);
  const [arenaResult, setArenaResult] = useState<ModelArenaResponse | null>(null);
  const [profileStatus, setProfileStatus] = useState<RequestStatus>("idle");
  const [profileError, setProfileError] = useState<string | null>(null);
  const [arenaStatus, setArenaStatus] = useState<RequestStatus>("idle");
  const [arenaError, setArenaError] = useState<string | null>(null);
  const [activeDatasetName, setActiveDatasetName] = useState<string | null>(null);

  async function handleDatasetUpload(
    file: File,
    options?: { autoAdvance?: boolean; minimumDelayMs?: number }
  ) {
    const startedAt = Date.now();

    setProfileStatus("loading");
    setProfileError(null);
    setArenaError(null);
    setActiveDatasetName(file.name);
    setArenaResult(null);
    setArenaStatus("idle");

    try {
      const profilePayload = await profileDataset(file);
      const prompt = businessProblem.trim() || defaultBusinessProblem;
      const intentPayload = await analyzeIntent(profilePayload.session_id, prompt);
      const elapsed = Date.now() - startedAt;
      const remainingDelay = Math.max(
        0,
        (options?.minimumDelayMs ?? 0) - elapsed
      );

      if (remainingDelay > 0) {
        await wait(remainingDelay);
      }

      setSessionId(profilePayload.session_id);
      setProfileResult(profilePayload);
      setIntentResult(intentPayload);
      setProfileStatus("success");

      if (options?.autoAdvance) {
        setActiveWorkflowIndex(2);
      }
    } catch (error) {
      setProfileStatus("error");
      setProfileError(getErrorMessage(error));
    }
  }

  async function handleSampleDatasetUpload() {
    await handleDatasetUpload(createSampleAttritionFile(), {
      autoAdvance: true,
      minimumDelayMs: 1500
    });
  }

  function handleResetDataset() {
    setSessionId(null);
    setProfileResult(null);
    setIntentResult(null);
    setArenaResult(null);
    setProfileStatus("idle");
    setProfileError(null);
    setArenaStatus("idle");
    setArenaError(null);
    setActiveDatasetName(null);
  }

  async function handleRunModelArena(fineTune = false) {
    if (!sessionId) {
      setArenaStatus("error");
      setArenaError("Upload and profile a dataset before running the model arena.");
      return;
    }

    setArenaStatus("loading");
    setArenaError(null);
    setActiveWorkflowIndex(3);

    try {
      const arenaPayload = await runModelArena(sessionId, fineTune);

      setArenaResult(arenaPayload);
      setArenaStatus("success");
    } catch (error) {
      setArenaStatus("error");
      setArenaError(getErrorMessage(error));
    }
  }

  return (
    <section
      className={`${tokens.canvas} min-h-screen px-6 py-6 transition-colors duration-300 lg:px-8`}
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-6">
        <div
          className={`${tokens.component} ${tokens.border} sticky top-6 z-20 flex w-fit max-w-full flex-wrap gap-1 rounded-lg border p-1 transition-colors duration-300`}
        >
          {workflowPhases.map((phase) => {
            const isActive = activeWorkflowIndex === phase.index;

            return (
              <button
                className={`h-9 rounded-md px-3 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-emerald-400/70 ${
                  isActive
                    ? "bg-emerald-500 text-slate-950"
                    : `${tokens.secondaryText} ${
                        isDark ? "hover:text-slate-100" : "hover:text-slate-950"
                      }`
                }`}
                key={phase.index}
                onClick={() => setActiveWorkflowIndex(phase.index)}
                type="button"
              >
                {phase.tabLabel}
              </button>
            );
          })}
        </div>

        {activeWorkflowIndex === 0 ? (
          <LandingPage
            onContinue={() => setActiveWorkflowIndex(1)}
            onProblemChange={setBusinessProblem}
            selectedProblem={businessProblem}
          />
        ) : null}

        {activeWorkflowIndex === 1 ? (
          <DatasetProfiler
            activeDatasetName={activeDatasetName}
            errorMessage={profileError}
            onContinue={() => setActiveWorkflowIndex(2)}
            onFileSelected={(file) => handleDatasetUpload(file)}
            onReset={handleResetDataset}
            onSampleProfiled={handleSampleDatasetUpload}
            profileResult={profileResult}
            status={profileStatus}
          />
        ) : null}

        {activeWorkflowIndex === 2 ? (
          <PipelineLog
            arenaStatus={arenaStatus}
            errorMessage={profileError ?? arenaError}
            intentResult={intentResult}
            onRunModelArena={handleRunModelArena}
          />
        ) : null}

        {activeWorkflowIndex === 3 ? (
          <ModelArena
            arenaResult={arenaResult}
            errorMessage={arenaError}
            onRunModelArena={handleRunModelArena}
            status={arenaStatus}
          />
        ) : null}

        {activeWorkflowIndex === 4 ? (
          <DashboardAnalytics arenaResult={arenaResult} />
        ) : null}

        {activeWorkflowIndex === 5 ? (
          <section className="grid min-h-[calc(100vh-3rem)] content-center gap-6 py-8">
            <div>
              <p
                className={`${tokens.accentText} text-sm font-semibold uppercase tracking-[0.18em]`}
              >
                Final Deployment Station
              </p>
              <h1
                className={`${tokens.primaryText} mt-3 text-4xl font-semibold tracking-normal sm:text-5xl`}
              >
                Production export and data copilot
              </h1>
              <p
                className={`${tokens.secondaryText} mt-3 max-w-3xl text-base leading-7`}
              >
                Package the winning Random Forest pipeline and interrogate the
                attrition dataset with a judge-ready assistant layer.
              </p>
            </div>

            <div className="grid gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(360px,0.75fr)] xl:items-end">
              <CodeExporter sessionId={sessionId} />
              <DataChatBot
                isModelReady={Boolean(arenaResult)}
                sessionId={sessionId}
              />
            </div>
          </section>
        ) : null}
      </div>
    </section>
  );
}
