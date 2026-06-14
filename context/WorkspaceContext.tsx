"use client";

import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode
} from "react";

export type WorkflowIndex = 0 | 1 | 2 | 3 | 4 | 5;

export type WorkflowPhase = {
  index: WorkflowIndex;
  label: string;
  tabLabel: string;
  description: string;
};

export const workflowPhases: WorkflowPhase[] = [
  {
    index: 0,
    label: "Objective Setup",
    tabLabel: "Objective",
    description: "Business question intake"
  },
  {
    index: 1,
    label: "Data Ingestion",
    tabLabel: "Data Upload",
    description: "Upload and readiness scan"
  },
  {
    index: 2,
    label: "Pipeline Tuning",
    tabLabel: "ML Pipeline",
    description: "Automated prep and feature setup"
  },
  {
    index: 3,
    label: "Leaderboard Arena",
    tabLabel: "Model Arena",
    description: "Model benchmark shootout"
  },
  {
    index: 4,
    label: "Strategy & Charts",
    tabLabel: "Analytics",
    description: "Executive insights and visuals"
  },
  {
    index: 5,
    label: "Production Code Deployment",
    tabLabel: "Code Export",
    description: "Deployable package and assistant"
  }
];

type WorkspaceContextValue = {
  activePhase: WorkflowPhase;
  activeWorkflowIndex: WorkflowIndex;
  setActiveWorkflowIndex: (index: WorkflowIndex) => void;
};

const WorkspaceContext = createContext<WorkspaceContextValue | undefined>(
  undefined
);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [activeWorkflowIndex, setActiveWorkflowIndex] =
    useState<WorkflowIndex>(0);

  const value = useMemo<WorkspaceContextValue>(() => {
    const activePhase =
      workflowPhases.find((phase) => phase.index === activeWorkflowIndex) ??
      workflowPhases[0];

    return {
      activePhase,
      activeWorkflowIndex,
      setActiveWorkflowIndex
    };
  }, [activeWorkflowIndex]);

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const context = useContext(WorkspaceContext);

  if (!context) {
    throw new Error("useWorkspace must be used inside WorkspaceProvider.");
  }

  return context;
}
