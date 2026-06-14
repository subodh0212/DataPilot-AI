export const API_BASE_URL =
  process.env.NEXT_PUBLIC_DATAPILOT_API_URL ?? "http://127.0.0.1:8000";

export type TargetColumnCandidate = {
  column: string;
  binary_like?: boolean;
  keyword_matches?: string[];
  unique_values?: number;
};

export type DatasetMetadata = {
  filename?: string;
  rows: number;
  columns: number;
  missing_cells: number;
  missing_percentage: number;
  numeric_columns: string[];
  categorical_columns: string[];
  target_columns: TargetColumnCandidate[];
  readiness_score: number;
  created_at?: string;
};

export type DataConfig = {
  recommended_target_column?: string | null;
  target_column_name?: string;
  feature_columns?: string[];
  numeric_feature_count?: number;
  categorical_feature_count?: number;
  unnecessary_ids_to_drop?: string[];
  task_type?: string;
  business_context_department?: string;
};

export type ProfileDatasetResponse = {
  session_id: string;
  metadata: DatasetMetadata;
  data_config: DataConfig;
};

export type IntentConfig = {
  task_type: string;
  target_column_name: string;
  unnecessary_ids_to_drop: string[];
  business_context_department: string;
};

export type AnalyzeIntentResponse = {
  session_id: string;
  intent_config: IntentConfig;
  router_payload?: Record<string, unknown>;
  pipeline_logs: string[];
  openai_used: boolean;
  openai_error?: string | null;
};

export type LeaderboardRow = {
  rank: number;
  model_blueprint: string;
  performance_score: number;
  f1_score: number;
  accuracy: number;
  global_accuracy: number;
  latency: string;
  latency_seconds: number;
  status: string;
  fine_tuned?: boolean;
  best_parameters?: Record<string, unknown>;
  cv_best_score?: number | null;
  score_lift?: Record<string, unknown>;
};

export type FeatureImportanceItem = {
  feature: string;
  importance: number;
  percentage: number;
};

export type ClassDistributionItem = {
  class_label: string;
  count: number;
  percentage: number;
};

export type StrategyBlock = {
  agent_justification: string;
  model_selection_justification: string;
  root_cause_insights: string[];
  operational_action_playbooks: string[];
};

export type ModelArenaResponse = {
  session_id: string;
  configuration: IntentConfig;
  fine_tune_enabled: boolean;
  data_preparation: {
    target_column: string;
    dropped_columns: string[];
    numeric_columns_imputed_with_median: string[];
    categorical_columns_encoded: string[];
    high_cardinality_columns_dropped?: string[];
    encoded_feature_count: number;
    trained_features_list?: string[];
    target_encoding?: Record<string, unknown>;
  };
  split_summary: {
    train_rows: number;
    test_rows: number;
    feature_count: number;
    split_ratio: string;
  };
  leaderboard: LeaderboardRow[];
  failed_models: Array<{ model_name: string; error: string }>;
  winning_model: {
    model_blueprint: string;
    status: string;
    best_parameters?: Record<string, unknown>;
    cv_best_score?: number | null;
    top_feature_importance: FeatureImportanceItem[];
  };
  fine_tune_summary: Record<string, unknown>;
  agent_justification?: string;
  strategy_block: StrategyBlock;
  visual_chart_data: {
    feature_importance: FeatureImportanceItem[];
    leaderboard_scores: Array<{
      model: string;
      score: number;
      accuracy: number;
      f1: number;
    }>;
    class_distribution: ClassDistributionItem[];
  };
  openai_used: boolean;
  openai_error?: string | null;
  diagnostic_only?: boolean;
};

export type ChatResponse = {
  session_id: string;
  question: string;
  answer: string;
  profile_context: Record<string, unknown>;
  openai_used: boolean;
  openai_error?: string | null;
};

async function parseApiError(response: Response) {
  try {
    const payload = await response.json();
    const detail = payload?.detail;

    if (typeof detail === "string") {
      return detail;
    }

    return JSON.stringify(detail ?? payload);
  } catch {
    return response.statusText || "Unexpected backend error";
  }
}

async function fetchJson<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, init);

  if (!response.ok) {
    throw new Error(await parseApiError(response));
  }

  return response.json() as Promise<T>;
}

export async function profileDataset(file: File) {
  const formData = new FormData();

  formData.append("file", file);

  return fetchJson<ProfileDatasetResponse>("/api/profile-dataset", {
    method: "POST",
    body: formData,
  });
}

export async function analyzeIntent(sessionId: string, prompt: string) {
  const formData = new FormData();

  formData.append("session_id", sessionId);
  formData.append("prompt", prompt);

  return fetchJson<AnalyzeIntentResponse>("/api/analyze-intent", {
    method: "POST",
    body: formData,
  });
}

export async function runModelArena(sessionId: string, fineTune = false) {
  return fetchJson<ModelArenaResponse>("/api/run-model-arena", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      session_id: sessionId,
      fine_tune: fineTune,
    }),
  });
}

export async function chatWithData(sessionId: string, question: string) {
  const query = new URLSearchParams({ session_id: sessionId });

  return fetchJson<ChatResponse>(`/api/chat-with-data?${query.toString()}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ question }),
  });
}

export async function downloadPipeline(sessionId: string) {
  const query = new URLSearchParams({ session_id: sessionId });
  const response = await fetch(
    `${API_BASE_URL}/api/download-pipeline?${query.toString()}`,
  );

  if (!response.ok) {
    throw new Error(await parseApiError(response));
  }

  return response.blob();
}

function csvCell(value: string | number) {
  const text = String(value);

  if (/[",\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }

  return text;
}

export function createSampleAttritionFile() {
  const columns = [
    "EmployeeID",
    "Age",
    "Attrition",
    "BusinessTravel",
    "DailyRate",
    "Department",
    "DistanceFromHome",
    "Education",
    "EducationField",
    "EmployeeCount",
    "EnvironmentSatisfaction",
    "Gender",
    "HourlyRate",
    "JobInvolvement",
    "JobLevel",
    "JobRole",
    "JobSatisfaction",
    "MaritalStatus",
    "MonthlyIncome",
    "MonthlyRate",
    "NumCompaniesWorked",
    "Over18",
    "OverTime",
    "PercentSalaryHike",
    "PerformanceRating",
    "RelationshipSatisfaction",
    "StandardHours",
    "StockOptionLevel",
    "TotalWorkingYears",
    "TrainingTimesLastYear",
    "WorkLifeBalance",
    "YearsAtCompany",
    "YearsInCurrentRole",
    "YearsSinceLastPromotion",
    "YearsWithCurrManager",
  ];
  const departments = ["Sales", "Research & Development", "Human Resources"];
  const businessTravel = ["Travel_Rarely", "Travel_Frequently", "Non-Travel"];
  const educationFields = [
    "Life Sciences",
    "Medical",
    "Marketing",
    "Technical Degree",
    "Human Resources",
  ];
  const jobRoles = [
    "Sales Executive",
    "Research Scientist",
    "Laboratory Technician",
    "Manager",
    "Human Resources",
    "Manufacturing Director",
  ];
  const maritalStatuses = ["Single", "Married", "Divorced"];
  const rows: Array<Array<string | number>> = [columns];

  for (let index = 0; index < 1470; index += 1) {
    const age = 22 + (index % 38);
    const overtime = index % 5 === 0 || index % 11 === 0 ? "Yes" : "No";
    const department = departments[index % departments.length];
    const distanceFromHome = 1 + (index % 29);
    const jobSatisfaction = 1 + (index % 4);
    const monthlyIncome = 2800 + (index % 85) * 110 + (department === "Sales" ? 420 : 0);
    const yearsAtCompany = index % 24;
    const attritionRisk =
      (overtime === "Yes" ? 3 : 0) +
      (jobSatisfaction <= 2 ? 2 : 0) +
      (monthlyIncome < 5200 ? 1 : 0) +
      (yearsAtCompany < 3 ? 1 : 0) +
      (distanceFromHome > 20 ? 1 : 0);
    const attrition = attritionRisk >= 5 || index % 17 === 0 ? "Yes" : "No";

    rows.push([
      `EMP-${String(index + 1).padStart(4, "0")}`,
      age,
      attrition,
      businessTravel[index % businessTravel.length],
      350 + (index * 37) % 1150,
      department,
      distanceFromHome,
      1 + (index % 5),
      educationFields[index % educationFields.length],
      1,
      1 + ((index + 2) % 4),
      index % 2 === 0 ? "Male" : "Female",
      30 + (index % 70),
      1 + ((index + 1) % 4),
      1 + (index % 5),
      jobRoles[index % jobRoles.length],
      jobSatisfaction,
      maritalStatuses[index % maritalStatuses.length],
      monthlyIncome,
      11000 + (index * 91) % 15500,
      index % 9,
      "Y",
      overtime,
      11 + (index % 15),
      index % 9 === 0 ? 4 : 3,
      1 + ((index + 3) % 4),
      80,
      index % 4,
      1 + (index % 35),
      index % 7,
      1 + ((index + 1) % 4),
      yearsAtCompany,
      Math.max(0, yearsAtCompany - (index % 5)),
      index % 11,
      Math.max(0, yearsAtCompany - (index % 7)),
    ]);
  }

  const csv = rows
    .map((row) => row.map(csvCell).join(","))
    .join("\n");

  return new File([csv], "sample_attrition_dataset.csv", {
    type: "text/csv",
  });
}
