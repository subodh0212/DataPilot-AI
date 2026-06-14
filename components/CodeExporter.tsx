"use client";

import {
  AlertCircle,
  CheckCircle2,
  Code2,
  Download,
  FileCode2,
  Loader2,
  PackageCheck
} from "lucide-react";
import { useMemo, useState } from "react";
import { useTheme } from "@/context/ThemeContext";
import { downloadPipeline } from "@/lib/datapilotApi";

type CodeLanguage = "python" | "text" | "markdown";

type CodeFile = {
  name: string;
  language: CodeLanguage;
  content: string;
};

const codeFiles: CodeFile[] = [
  {
    name: "train.py",
    language: "python",
    content: [
      "import joblib",
      "import pandas as pd",
      "from sklearn.compose import ColumnTransformer",
      "from sklearn.ensemble import RandomForestClassifier",
      "from sklearn.impute import SimpleImputer",
      "from sklearn.metrics import classification_report, accuracy_score",
      "from sklearn.model_selection import train_test_split",
      "from sklearn.pipeline import Pipeline",
      "from sklearn.preprocessing import OneHotEncoder, StandardScaler",
      "",
      "",
      "DATA_PATH = \"data/attrition.csv\"",
      "MODEL_PATH = \"model.joblib\"",
      "TARGET_COLUMN = \"Attrition\"",
      "DROP_COLUMNS = [\"EmployeeID\", \"StandardHours\"]",
      "",
      "",
      "def load_dataset(path: str) -> pd.DataFrame:",
      "    dataframe = pd.read_csv(path)",
      "    return dataframe.drop(columns=DROP_COLUMNS, errors=\"ignore\")",
      "",
      "",
      "def build_pipeline(dataframe: pd.DataFrame) -> Pipeline:",
      "    feature_frame = dataframe.drop(columns=[TARGET_COLUMN])",
      "    numeric_features = feature_frame.select_dtypes(include=[\"int64\", \"float64\"]).columns.tolist()",
      "    categorical_features = feature_frame.select_dtypes(include=[\"object\", \"category\", \"bool\"]).columns.tolist()",
      "",
      "    numeric_transformer = Pipeline(",
      "        steps=[",
      "            (\"imputer\", SimpleImputer(strategy=\"median\")),",
      "            (\"scaler\", StandardScaler())",
      "        ]",
      "    )",
      "    categorical_transformer = Pipeline(",
      "        steps=[",
      "            (\"imputer\", SimpleImputer(strategy=\"most_frequent\")),",
      "            (\"encoder\", OneHotEncoder(handle_unknown=\"ignore\"))",
      "        ]",
      "    )",
      "",
      "    preprocessor = ColumnTransformer(",
      "        transformers=[",
      "            (\"numeric\", numeric_transformer, numeric_features),",
      "            (\"categorical\", categorical_transformer, categorical_features)",
      "        ]",
      "    )",
      "",
      "    classifier = RandomForestClassifier(",
      "        n_estimators=300,",
      "        max_depth=12,",
      "        min_samples_leaf=2,",
      "        class_weight=\"balanced\",",
      "        random_state=42",
      "    )",
      "",
      "    return Pipeline(",
      "        steps=[",
      "            (\"preprocess\", preprocessor),",
      "            (\"model\", classifier)",
      "        ]",
      "    )",
      "",
      "",
      "def main() -> None:",
      "    dataframe = load_dataset(DATA_PATH)",
      "    y = dataframe[TARGET_COLUMN].map({\"Yes\": 1, \"No\": 0})",
      "    x = dataframe.drop(columns=[TARGET_COLUMN])",
      "",
      "    x_train, x_test, y_train, y_test = train_test_split(",
      "        x,",
      "        y,",
      "        test_size=0.2,",
      "        stratify=y,",
      "        random_state=42",
      "    )",
      "",
      "    pipeline = build_pipeline(dataframe)",
      "    pipeline.fit(x_train, y_train)",
      "",
      "    predictions = pipeline.predict(x_test)",
      "    print(f\"Accuracy: {accuracy_score(y_test, predictions):.3f}\")",
      "    print(classification_report(y_test, predictions, target_names=[\"No\", \"Yes\"]))",
      "",
      "    joblib.dump(",
      "        {",
      "            \"pipeline\": pipeline,",
      "            \"target_column\": TARGET_COLUMN,",
      "            \"positive_class\": \"Yes\"",
      "        },",
      "        MODEL_PATH",
      "    )",
      "    print(f\"Model exported to {MODEL_PATH}\")",
      "",
      "",
      "if __name__ == \"__main__\":",
      "    main()"
    ].join("\n")
  },
  {
    name: "api.py",
    language: "python",
    content: [
      "from pathlib import Path",
      "from typing import Any, Dict",
      "",
      "import joblib",
      "import pandas as pd",
      "from fastapi import FastAPI, HTTPException",
      "from pydantic import BaseModel, Field",
      "",
      "",
      "MODEL_PATH = Path(\"model.joblib\")",
      "",
      "",
      "class PredictionRequest(BaseModel):",
      "    record: Dict[str, Any] = Field(..., description=\"One employee record keyed by feature name\")",
      "",
      "",
      "class PredictionResponse(BaseModel):",
      "    prediction: str",
      "    attrition_probability: float",
      "    model_blueprint: str",
      "",
      "",
      "app = FastAPI(",
      "    title=\"DataPilot AI Attrition Predictor\",",
      "    version=\"1.0.0\",",
      "    description=\"Production inference service generated by DataPilot AI.\"",
      ")",
      "",
      "model_bundle = joblib.load(MODEL_PATH)",
      "pipeline = model_bundle[\"pipeline\"]",
      "",
      "",
      "@app.get(\"/health\")",
      "def health() -> Dict[str, str]:",
      "    return {\"status\": \"ready\", \"model\": \"RandomForestClassifier\"}",
      "",
      "",
      "@app.post(\"/predict\", response_model=PredictionResponse)",
      "def predict(payload: PredictionRequest) -> PredictionResponse:",
      "    try:",
      "        input_frame = pd.DataFrame([payload.record])",
      "        probability_yes = float(pipeline.predict_proba(input_frame)[0][1])",
      "        prediction = \"Yes\" if probability_yes >= 0.5 else \"No\"",
      "        return PredictionResponse(",
      "            prediction=prediction,",
      "            attrition_probability=round(probability_yes, 4),",
      "            model_blueprint=\"RandomForestClassifier\"",
      "        )",
      "    except Exception as exc:",
      "        raise HTTPException(status_code=500, detail=f\"Prediction failed: {exc}\") from exc"
    ].join("\n")
  },
  {
    name: "requirements.txt",
    language: "text",
    content: ["fastapi", "scikit-learn", "pandas", "joblib"].join("\n")
  },
  {
    name: "README.md",
    language: "markdown",
    content: [
      "# DataPilot AI Production Code",
      "",
      "This package contains a deployable Random Forest attrition prediction pipeline generated by DataPilot AI.",
      "",
      "## Files",
      "",
      "- train.py: trains the model and exports model.joblib.",
      "- api.py: serves real-time predictions through FastAPI.",
      "- requirements.txt: installs the runtime dependencies.",
      "",
      "## Local execution",
      "",
      "1. Create a project folder and place the IBM HR attrition CSV at data/attrition.csv.",
      "2. Create a Python virtual environment.",
      "3. Install dependencies with: pip install -r requirements.txt",
      "4. Install the local ASGI runner with: pip install uvicorn",
      "5. Train the model with: python train.py",
      "6. Start the API with: uvicorn api:app --reload",
      "7. Open the API docs at: http://127.0.0.1:8000/docs",
      "",
      "## Example request",
      "",
      "POST /predict",
      "",
      "{",
      "  \"record\": {",
      "    \"OverTime\": \"Yes\",",
      "    \"MonthlyIncome\": 4200,",
      "    \"YearsAtCompany\": 2,",
      "    \"JobSatisfaction\": 2",
      "  }",
      "}",
      "",
      "The service returns the predicted attrition state and the model confidence score."
    ].join("\n")
  }
];

const encoder = new TextEncoder();
const crcTable = createCrcTable();

function createCrcTable() {
  return Array.from({ length: 256 }, (_, index) => {
    let crc = index;

    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }

    return crc >>> 0;
  });
}

function crc32(data: Uint8Array) {
  let crc = 0xffffffff;

  data.forEach((byte) => {
    crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  });

  return (crc ^ 0xffffffff) >>> 0;
}

function createLocalHeader(nameBytes: Uint8Array, dataBytes: Uint8Array, checksum: number) {
  const buffer = new ArrayBuffer(30);
  const view = new DataView(buffer);

  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(6, 0x0800, true);
  view.setUint16(8, 0, true);
  view.setUint16(10, 0, true);
  view.setUint16(12, 0, true);
  view.setUint32(14, checksum, true);
  view.setUint32(18, dataBytes.length, true);
  view.setUint32(22, dataBytes.length, true);
  view.setUint16(26, nameBytes.length, true);
  view.setUint16(28, 0, true);

  return new Uint8Array(buffer);
}

function createCentralHeader(
  nameBytes: Uint8Array,
  dataBytes: Uint8Array,
  checksum: number,
  localHeaderOffset: number
) {
  const buffer = new ArrayBuffer(46);
  const view = new DataView(buffer);

  view.setUint32(0, 0x02014b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(6, 20, true);
  view.setUint16(8, 0x0800, true);
  view.setUint16(10, 0, true);
  view.setUint16(12, 0, true);
  view.setUint16(14, 0, true);
  view.setUint32(16, checksum, true);
  view.setUint32(20, dataBytes.length, true);
  view.setUint32(24, dataBytes.length, true);
  view.setUint16(28, nameBytes.length, true);
  view.setUint16(30, 0, true);
  view.setUint16(32, 0, true);
  view.setUint16(34, 0, true);
  view.setUint16(36, 0, true);
  view.setUint32(38, 0, true);
  view.setUint32(42, localHeaderOffset, true);

  return new Uint8Array(buffer);
}

function createEndOfCentralDirectory(
  fileCount: number,
  centralDirectorySize: number,
  centralDirectoryOffset: number
) {
  const buffer = new ArrayBuffer(22);
  const view = new DataView(buffer);

  view.setUint32(0, 0x06054b50, true);
  view.setUint16(4, 0, true);
  view.setUint16(6, 0, true);
  view.setUint16(8, fileCount, true);
  view.setUint16(10, fileCount, true);
  view.setUint32(12, centralDirectorySize, true);
  view.setUint32(16, centralDirectoryOffset, true);
  view.setUint16(20, 0, true);

  return new Uint8Array(buffer);
}

function toBlobPart(bytes: Uint8Array) {
  const copy = new Uint8Array(bytes.length);

  copy.set(bytes);
  return copy.buffer;
}

function createZipArchive(files: CodeFile[]) {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  files.forEach((file) => {
    const nameBytes = encoder.encode(file.name);
    const dataBytes = encoder.encode(file.content);
    const checksum = crc32(dataBytes);
    const localHeader = createLocalHeader(nameBytes, dataBytes, checksum);
    const centralHeader = createCentralHeader(nameBytes, dataBytes, checksum, offset);

    localParts.push(localHeader, nameBytes, dataBytes);
    centralParts.push(centralHeader, nameBytes);
    offset += localHeader.length + nameBytes.length + dataBytes.length;
  });

  const centralDirectoryOffset = offset;
  const centralDirectorySize = centralParts.reduce(
    (total, part) => total + part.length,
    0
  );
  const endRecord = createEndOfCentralDirectory(
    files.length,
    centralDirectorySize,
    centralDirectoryOffset
  );

  const archiveParts = [...localParts, ...centralParts, endRecord].map(toBlobPart);

  return new Blob(archiveParts, { type: "application/zip" });
}

function getLineClass(line: string, language: CodeLanguage, accentText: string) {
  const trimmed = line.trim();

  if (!trimmed) {
    return "text-transparent";
  }

  if (trimmed.startsWith("#") || trimmed.startsWith("//") || trimmed.startsWith("-")) {
    return "text-slate-500";
  }

  if (
    language === "python" &&
    /\b(import|from|def|class|return|if|for|with|try|except|raise)\b/.test(trimmed)
  ) {
    return accentText;
  }

  if (language === "markdown" && trimmed.startsWith("#")) {
    return accentText;
  }

  return "text-inherit";
}

type CodeExporterProps = {
  sessionId: string | null;
};

export function CodeExporter({ sessionId }: CodeExporterProps) {
  const { isDark, tokens } = useTheme();
  const [activeFileName, setActiveFileName] = useState(codeFiles[0].name);
  const [downloadState, setDownloadState] =
    useState<"idle" | "loading" | "ready" | "error">("idle");
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const activeFile = useMemo(
    () => codeFiles.find((file) => file.name === activeFileName) ?? codeFiles[0],
    [activeFileName]
  );

  async function handleGenerateDownload() {
    if (!sessionId) {
      setDownloadState("error");
      setDownloadError("Upload and profile a dataset before exporting code.");
      return;
    }

    setDownloadState("loading");
    setDownloadError(null);

    try {
      const archive = await downloadPipeline(sessionId);
      const objectUrl = window.URL.createObjectURL(archive);
      const anchor = window.document.createElement("a");

      anchor.href = objectUrl;
      anchor.download = "datapilot_production_pipeline.zip";
      window.document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
      setDownloadState("ready");
    } catch (error) {
      setDownloadState("error");
      setDownloadError(
        error instanceof Error ? error.message : "Pipeline export failed."
      );
    }
  }

  function handlePreviewDownload() {
    const archive = createZipArchive(codeFiles);
    const objectUrl = window.URL.createObjectURL(archive);
    const anchor = window.document.createElement("a");

    anchor.href = objectUrl;
    anchor.download = "datapilot_production_code.zip";
    window.document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
  }

  return (
    <article
      className={`${tokens.component} ${tokens.border} ${tokens.shadow} rounded-lg border p-5 transition-colors duration-300`}
    >
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <p
            className={`${tokens.accentText} text-sm font-semibold uppercase tracking-[0.18em]`}
          >
            Production Code Exporter
          </p>
          <h2 className={`${tokens.primaryText} mt-2 text-2xl font-semibold`}>
            Pipeline packaging deployment station
          </h2>
          <p className={`${tokens.secondaryText} mt-2 max-w-2xl text-sm leading-6`}>
            Export the selected Random Forest pipeline as a deployable training
            script, FastAPI service, dependency manifest, and setup guide.
          </p>
        </div>

        <button
          className="inline-flex h-12 w-fit items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-slate-950 transition hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-emerald-400/70 disabled:cursor-not-allowed disabled:opacity-70"
          disabled={downloadState === "loading"}
          onClick={() => void handleGenerateDownload()}
          title="Generate production code"
          type="button"
        >
          {downloadState === "loading" ? (
            <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />
          ) : (
            <Download aria-hidden="true" className="h-5 w-5" />
          )}
          Generate Production Code
        </button>
      </div>

      <div
        className={`${tokens.border} mt-5 flex flex-wrap items-center gap-3 rounded-lg border p-3 ${
          isDark ? "bg-slate-950" : "bg-slate-50"
        }`}
      >
        <span
          className={`${tokens.accentPanel} ${tokens.accentText} inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-sm font-semibold`}
        >
          <PackageCheck aria-hidden="true" className="h-4 w-4" />
          Download: datapilot_production_pipeline.zip
        </span>
        {downloadState === "ready" ? (
          <span className="inline-flex h-10 items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 text-sm font-semibold text-emerald-500">
            <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
            Backend stream started
          </span>
        ) : null}
        {downloadState === "error" && downloadError ? (
          <span className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-400">
            <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
            {downloadError}
          </span>
        ) : null}
        {!sessionId ? (
          <button
            className={`${tokens.border} ${tokens.secondaryText} inline-flex h-10 items-center rounded-lg border px-3 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-emerald-400/70 ${
              isDark ? "bg-slate-900" : "bg-white"
            }`}
            onClick={handlePreviewDownload}
            title="Download local preview templates"
            type="button"
          >
            Preview Templates
          </button>
        ) : null}
      </div>

      <div
        className={`${tokens.border} mt-5 overflow-hidden rounded-lg border ${
          isDark ? "bg-slate-950" : "bg-slate-50"
        }`}
      >
        <div
          className={`${tokens.border} flex flex-wrap items-center gap-2 border-b p-2 ${
            isDark ? "bg-slate-900" : "bg-white"
          }`}
        >
          {codeFiles.map((file) => {
            const isActive = activeFile.name === file.name;

            return (
              <button
                className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-emerald-400/70 ${
                  isActive
                    ? `${tokens.accentPanel} ${tokens.accentText}`
                    : `${tokens.border} ${tokens.secondaryText} ${
                        isDark ? "bg-slate-950" : "bg-slate-50"
                      }`
                }`}
                key={file.name}
                onClick={() => setActiveFileName(file.name)}
                type="button"
              >
                <FileCode2 aria-hidden="true" className="h-4 w-4" />
                {file.name}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2">
            <Code2 aria-hidden="true" className={`${tokens.accentText} h-4 w-4`} />
            <span className={`${tokens.primaryText} text-sm font-semibold`}>
              {activeFile.name}
            </span>
          </div>
          <span className={`${tokens.mutedText} text-xs font-semibold uppercase`}>
            {activeFile.language}
          </span>
        </div>

        <pre
          className={`${tokens.primaryText} max-h-[620px] overflow-auto pb-4 text-sm leading-6`}
        >
          {activeFile.content.split("\n").map((line, index) => (
            <span
              className="grid grid-cols-[3rem_minmax(0,1fr)] gap-4 px-4"
              key={`${activeFile.name}-${index}`}
            >
              <span className={`${tokens.mutedText} select-none text-right`}>
                {index + 1}
              </span>
              <code
                className={`whitespace-pre-wrap break-words ${getLineClass(
                  line,
                  activeFile.language,
                  tokens.accentText
                )}`}
              >
                {line || " "}
              </code>
            </span>
          ))}
        </pre>
      </div>
    </article>
  );
}
