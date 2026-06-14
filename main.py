from __future__ import annotations

import io
import json
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

import numpy as np
import openai
import pandas as pd
from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import RandomizedSearchCV, train_test_split


app = FastAPI(
    title="DataPilot AI Backend",
    description="FastAPI services for dataset profiling and ML workflow orchestration.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


session_store: dict[str, Any] = {}
GLOBAL_MODEL_CACHE_KEYS = {
    "trained_features_list",
    "trained_model",
    "trained_model_name",
    "trained_target_encoding",
}

TARGET_KEYWORDS = ("churn", "attrition", "target", "fraud", "revenue")
BINARY_TRUE_FALSE_VALUES = {
    "yes",
    "no",
    "true",
    "false",
    "y",
    "n",
    "0",
    "1",
    "active",
    "inactive",
    "positive",
    "negative",
}
RANDOM_FOREST_SEARCH_SPACE = {
    "n_estimators": [50, 100, 200],
    "max_depth": [5, 10, 20, None],
    "min_samples_split": [2, 5, 10],
    "criterion": ["gini", "entropy"],
}
GRADIENT_BOOSTING_SEARCH_SPACE = {
    "n_estimators": [50, 100],
    "learning_rate": [0.01, 0.1, 0.2],
    "max_depth": [3, 5, 7],
}
INTENT_FINE_TUNE_CONTEXT = """
You are a deterministic Data Scientist Router Agent. You convert user prompts and schemas into strict JSON.
You must output ONLY valid JSON. No markdown block wraps, no backticks, no comments.

### Training Example 1:
Input Prompt: "Find out why customers are leaving and predict who is next"
Input Schema: {"User_ID": "int64", "Monthly_Fee": "float64", "Contract_Type": "object", "Churn_Status": "object"}
Output JSON:
{
  "task": "classification",
  "target": "Churn_Status",
  "drop_columns": ["User_ID"],
  "business_context": "Marketing"
}

### Training Example 2:
Input Prompt: "Forecast our retail transaction revenue volumes for next quarter"
Input Schema: {"Store_ID": "int64", "Daily_Sales": "float64", "Promo_Code": "object", "Date": "object"}
Output JSON:
{
  "task": "regression",
  "target": "Daily_Sales",
  "drop_columns": ["Store_ID", "Date"],
  "business_context": "Sales"
}
""".strip()


def normalize_column_name(column_name: str) -> str:
    return column_name.strip().lower().replace(" ", "_").replace("-", "_")


def is_binary_like(series: pd.Series) -> bool:
    clean_values = series.dropna()

    if clean_values.empty:
        return False

    unique_values = clean_values.unique()

    if len(unique_values) != 2:
        return False

    normalized_values = {str(value).strip().lower() for value in unique_values}

    if normalized_values.issubset(BINARY_TRUE_FALSE_VALUES):
        return True

    if pd.api.types.is_numeric_dtype(clean_values):
        numeric_values = set(pd.to_numeric(clean_values, errors="coerce").dropna().unique())
        return len(numeric_values) == 2

    return True


def detect_target_columns(dataframe: pd.DataFrame) -> list[dict[str, Any]]:
    targets: list[dict[str, Any]] = []

    for column in dataframe.columns:
        normalized_column = normalize_column_name(str(column))
        keyword_matches = [
            keyword for keyword in TARGET_KEYWORDS if keyword in normalized_column
        ]
        binary_like = is_binary_like(dataframe[column])

        if keyword_matches or binary_like:
            targets.append(
                {
                    "column": str(column),
                    "binary_like": binary_like,
                    "keyword_matches": keyword_matches,
                    "unique_values": int(dataframe[column].dropna().nunique()),
                }
            )

    return targets


def calculate_readiness_score(row_count: int, missing_percentage: float) -> int:
    score = 100

    if row_count < 1000:
        row_penalty = min(25, int(np.ceil((1000 - row_count) / 40)))
        score -= row_penalty

    if missing_percentage > 5:
        missing_penalty = min(35, int(np.ceil((missing_percentage - 5) * 2)))
        score -= missing_penalty

    return int(max(0, min(100, score)))


def serialize_dataframe(dataframe: pd.DataFrame) -> str:
    safe_dataframe = dataframe.replace({np.nan: None})
    records = safe_dataframe.to_dict(orient="records")
    return json.dumps(records, ensure_ascii=False, default=str)


async def read_uploaded_dataset(file: UploadFile) -> pd.DataFrame:
    filename = file.filename or ""
    lowered_filename = filename.lower()
    file_bytes = await file.read()

    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    buffer = io.BytesIO(file_bytes)

    try:
        if lowered_filename.endswith(".csv"):
            return pd.read_csv(buffer)

        if lowered_filename.endswith(".xlsx") or lowered_filename.endswith(".xls"):
            return pd.read_excel(buffer)
    except zipfile.BadZipFile as exc:
        raise HTTPException(
            status_code=400,
            detail="The uploaded Excel file is not a valid workbook.",
        ) from exc
    except UnicodeDecodeError as exc:
        raise HTTPException(
            status_code=400,
            detail="The uploaded CSV file could not be decoded as text.",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Unable to parse uploaded dataset: {exc}",
        ) from exc

    raise HTTPException(
        status_code=400,
        detail="Unsupported file type. Please upload a .csv, .xlsx, or .xls file.",
    )


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok", "service": "datapilot-ai-backend"}


@app.post("/api/profile-dataset")
async def profile_dataset(file: UploadFile = File(...)) -> dict[str, Any]:
    dataframe = await read_uploaded_dataset(file)

    if dataframe.empty:
        raise HTTPException(
            status_code=400,
            detail="Dataset has no rows. Please upload a populated dataset.",
        )

    row_count = int(dataframe.shape[0])
    column_count = int(dataframe.shape[1])
    total_cells = row_count * column_count
    missing_cells = int(dataframe.isna().sum().sum())
    missing_percentage = (
        round((missing_cells / total_cells) * 100, 2) if total_cells else 0.0
    )

    numeric_columns = [
        str(column) for column in dataframe.select_dtypes(include=[np.number]).columns
    ]
    categorical_columns = [
        str(column)
        for column in dataframe.select_dtypes(
            include=["object", "category", "bool"]
        ).columns
    ]
    target_columns = detect_target_columns(dataframe)
    readiness_score = calculate_readiness_score(row_count, missing_percentage)

    session_id = str(uuid4())
    metadata = {
        "filename": file.filename,
        "rows": row_count,
        "columns": column_count,
        "missing_cells": missing_cells,
        "missing_percentage": missing_percentage,
        "numeric_columns": numeric_columns,
        "categorical_columns": categorical_columns,
        "target_columns": target_columns,
        "readiness_score": readiness_score,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    data_config = {
        "recommended_target_column": target_columns[0]["column"]
        if target_columns
        else None,
        "feature_columns": [
            str(column)
            for column in dataframe.columns
            if not target_columns or str(column) != target_columns[0]["column"]
        ],
        "numeric_feature_count": len(numeric_columns),
        "categorical_feature_count": len(categorical_columns),
    }

    session_store[session_id] = {
        "raw_dataset_json": serialize_dataframe(dataframe),
        "metadata": metadata,
        "data_config": data_config,
    }

    return {
        "session_id": session_id,
        "metadata": metadata,
        "data_config": data_config,
    }


def resolve_session_id(session_id: str | None) -> str:
    dataset_session_ids = [
        key
        for key, value in session_store.items()
        if key not in GLOBAL_MODEL_CACHE_KEYS
        and isinstance(value, dict)
        and "raw_dataset_json" in value
    ]

    if (
        session_id
        and session_id in session_store
        and session_id in dataset_session_ids
    ):
        return session_id

    if session_id and session_id not in dataset_session_ids:
        raise HTTPException(
            status_code=404,
            detail=f"No cached dataset session found for session_id={session_id}.",
        )

    if len(dataset_session_ids) == 1:
        return dataset_session_ids[0]

    if not dataset_session_ids:
        raise HTTPException(
            status_code=404,
            detail="No dataset session is available. Upload a dataset first.",
        )

    raise HTTPException(
        status_code=400,
        detail="Multiple dataset sessions exist. Please provide a session_id.",
    )


def load_session_dataframe(session_id: str) -> pd.DataFrame:
    session = session_store.get(session_id)

    if not session or "raw_dataset_json" not in session:
        raise HTTPException(
            status_code=404,
            detail="Cached raw dataset snapshot was not found for this session.",
        )

    try:
        records = json.loads(session["raw_dataset_json"])
        dataframe = pd.DataFrame(records)
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Unable to restore cached dataset snapshot: {exc}",
        ) from exc

    if dataframe.empty:
        raise HTTPException(
            status_code=400,
            detail="Cached dataset is empty. Upload a populated dataset first.",
        )

    return dataframe


def parse_openai_json_response(content: str) -> dict[str, Any]:
    clean_content = content.strip()

    if clean_content.startswith("```"):
        clean_content = clean_content.strip("`").strip()
        if clean_content.lower().startswith("json"):
            clean_content = clean_content[4:].strip()

    return json.loads(clean_content)


def call_openai_json(
    system_prompt: str,
    user_prompt: str,
    fallback_payload: dict[str, Any],
) -> tuple[dict[str, Any], bool, str | None]:
    try:
        client = openai.OpenAI()
        response = client.chat.completions.create(
            model="gpt-4o",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            response_format={"type": "json_object"},
            temperature=0.1,
        )
        content = response.choices[0].message.content or "{}"
        return parse_openai_json_response(content), True, None
    except Exception as exc:
        return fallback_payload, False, str(exc)


def infer_business_context(prompt_text: str) -> str:
    prompt_lower = prompt_text.lower()

    if any(keyword in prompt_lower for keyword in ("employee", "attrition", "hr")):
        return "HR"

    if any(keyword in prompt_lower for keyword in ("customer", "churn", "leaving")):
        return "Marketing"

    if any(keyword in prompt_lower for keyword in ("sales", "revenue", "forecast")):
        return "Sales"

    if any(keyword in prompt_lower for keyword in ("fraud", "transaction", "risk")):
        return "Risk and Finance"

    return "General Business Operations"


def infer_task_type(prompt_text: str, target_column: str | None) -> str:
    prompt_lower = prompt_text.lower()
    target_lower = (target_column or "").lower()

    if any(keyword in prompt_lower for keyword in ("forecast", "revenue", "sales")):
        return "Regression"

    if any(
        keyword in prompt_lower or keyword in target_lower
        for keyword in ("classify", "classification", "attrition", "churn", "fraud")
    ):
        return "Classification"

    return "Classification"


def detect_unnecessary_id_columns(dataframe: pd.DataFrame, target_column: str | None) -> list[str]:
    id_columns: list[str] = []
    row_count = max(len(dataframe), 1)

    for column in dataframe.columns:
        column_name = str(column)
        normalized_column = normalize_column_name(column_name)

        if target_column and column_name == target_column:
            continue

        unique_ratio = dataframe[column].nunique(dropna=True) / row_count
        is_numeric_column = pd.api.types.is_numeric_dtype(dataframe[column])
        looks_like_identifier = (
            normalized_column == "id"
            or normalized_column.endswith("_id")
            or normalized_column.endswith("id")
            or "employeeid" in normalized_column
            or "customerid" in normalized_column
            or "transactionid" in normalized_column
            or "accountid" in normalized_column
        )
        is_constant_column = dataframe[column].nunique(dropna=False) <= 1

        if looks_like_identifier or (unique_ratio > 0.98 and not is_numeric_column) or is_constant_column:
            id_columns.append(column_name)

    return constrain_drop_columns_to_preserve_features(
        dataframe,
        target_column,
        id_columns,
    )


def constrain_drop_columns_to_preserve_features(
    dataframe: pd.DataFrame,
    target_column: str | None,
    drop_columns: list[str],
) -> list[str]:
    if not target_column or target_column not in dataframe.columns:
        return drop_columns

    feature_columns = [
        str(column) for column in dataframe.columns if str(column) != str(target_column)
    ]

    if not feature_columns:
        return []

    remaining_features = [
        column for column in feature_columns if column not in set(drop_columns)
    ]

    if remaining_features:
        return drop_columns

    return []


def select_target_column(
    dataframe: pd.DataFrame,
    prompt_text: str,
    metadata: dict[str, Any],
) -> str | None:
    target_candidates = metadata.get("target_columns", [])
    prompt_lower = prompt_text.lower()

    leaving_intent = any(
        keyword in prompt_lower
        for keyword in ("leaving", "leave", "leaves", "churn", "attrition")
    )
    revenue_forecast_intent = any(
        keyword in prompt_lower
        for keyword in ("forecast", "revenue", "sales", "volume", "volumes")
    )

    if leaving_intent:
        for column in dataframe.columns:
            normalized_column = normalize_column_name(str(column))

            if "churn" in normalized_column or "attrition" in normalized_column:
                return str(column)

    if revenue_forecast_intent:
        revenue_target_terms = ("sales", "revenue", "income", "amount", "volume")

        for column in dataframe.columns:
            normalized_column = normalize_column_name(str(column))

            if any(term in normalized_column for term in revenue_target_terms):
                return str(column)

    for target in target_candidates:
        column = str(target.get("column", ""))

        if column and normalize_column_name(column).replace("_", "") in prompt_lower:
            return column

    for keyword in TARGET_KEYWORDS:
        if keyword in prompt_lower:
            for column in dataframe.columns:
                if keyword in normalize_column_name(str(column)):
                    return str(column)

    for target in target_candidates:
        keyword_matches = target.get("keyword_matches", [])

        if keyword_matches:
            return str(target.get("column"))

    if target_candidates:
        return str(target_candidates[0].get("column"))

    for column in dataframe.columns:
        if is_binary_like(dataframe[column]):
            return str(column)

    return str(dataframe.columns[-1]) if len(dataframe.columns) else None


def looks_like_identifier_column(column_name: str, series: pd.Series) -> bool:
    normalized_column = normalize_column_name(column_name)
    row_count = max(len(series), 1)
    unique_ratio = series.nunique(dropna=True) / row_count
    is_numeric_column = pd.api.types.is_numeric_dtype(series)

    return (
        normalized_column == "id"
        or normalized_column.endswith("_id")
        or normalized_column.endswith("id")
        or "employeeid" in normalized_column
        or "customerid" in normalized_column
        or "transactionid" in normalized_column
        or "accountid" in normalized_column
        or (unique_ratio > 0.95 and not is_numeric_column)
    )


def is_viable_model_target(dataframe: pd.DataFrame, column_name: str | None) -> bool:
    if not column_name or column_name not in dataframe.columns:
        return False

    clean_target = dataframe[column_name].dropna()

    return len(clean_target) >= 2 and clean_target.nunique(dropna=True) >= 2


def find_model_ready_target_column(
    dataframe: pd.DataFrame,
    requested_target: str | None,
    metadata: dict[str, Any],
) -> str | None:
    candidate_columns: list[str] = []

    def add_candidate(column_name: Any) -> None:
        normalized_name = str(column_name)

        if normalized_name in dataframe.columns and normalized_name not in candidate_columns:
            candidate_columns.append(normalized_name)

    add_candidate(requested_target)

    for target in metadata.get("target_columns", []):
        add_candidate(target.get("column"))

    for keyword in TARGET_KEYWORDS:
        for column in dataframe.columns:
            if keyword in normalize_column_name(str(column)):
                add_candidate(column)

    for column in dataframe.columns:
        if is_binary_like(dataframe[column]):
            add_candidate(column)

    for column in dataframe.columns:
        unique_count = dataframe[column].dropna().nunique()

        if 2 <= unique_count <= 20:
            add_candidate(column)

    for column in dataframe.columns:
        add_candidate(column)

    for column in candidate_columns:
        if not is_viable_model_target(dataframe, column):
            continue

        if looks_like_identifier_column(column, dataframe[column]):
            continue

        return column

    for column in candidate_columns:
        if is_viable_model_target(dataframe, column):
            return column

    return None


def ensure_model_ready_config(
    dataframe: pd.DataFrame,
    config: dict[str, Any],
    metadata: dict[str, Any],
) -> dict[str, Any]:
    requested_target = (
        config.get("target_column_name")
        or config.get("recommended_target_column")
    )
    target_column = find_model_ready_target_column(
        dataframe,
        requested_target,
        metadata,
    )

    if not target_column:
        raise HTTPException(
            status_code=400,
            detail=(
                "Unable to find a usable target column. Choose a dataset column "
                "with at least two non-empty outcome values, then describe that "
                "target in the business objective."
            ),
        )

    clean_drop_columns = [
        str(column)
        for column in config.get("unnecessary_ids_to_drop", [])
        if str(column) in dataframe.columns and str(column) != target_column
    ]

    if target_column != requested_target:
        clean_drop_columns = detect_unnecessary_id_columns(dataframe, target_column)

    return {
        **config,
        "task_type": config.get("task_type", "Classification"),
        "target_column_name": target_column,
        "recommended_target_column": target_column,
        "unnecessary_ids_to_drop": clean_drop_columns,
        "business_context_department": config.get(
            "business_context_department",
            "General Business Operations",
        ),
    }


def normalize_intent_config(
    ai_payload: dict[str, Any],
    fallback_config: dict[str, Any],
    dataframe: pd.DataFrame,
) -> dict[str, Any]:
    target_column = (
        ai_payload.get("target")
        or ai_payload.get("Target Column Name")
        or ai_payload.get("target_column_name")
        or ai_payload.get("targetColumnName")
        or fallback_config["target_column_name"]
    )
    task_type = (
        ai_payload.get("task")
        or ai_payload.get("Task Type")
        or ai_payload.get("task_type")
        or ai_payload.get("taskType")
        or fallback_config["task_type"]
    )
    ids_to_drop = (
        ai_payload.get("drop_columns")
        or ai_payload.get("Unnecessary IDs to drop")
        or ai_payload.get("unnecessary_ids_to_drop")
        or ai_payload.get("unnecessaryIdsToDrop")
        or fallback_config["unnecessary_ids_to_drop"]
    )
    business_context = (
        ai_payload.get("business_context")
        or ai_payload.get("Business Context Department")
        or ai_payload.get("business_context_department")
        or ai_payload.get("businessContextDepartment")
        or fallback_config["business_context_department"]
    )

    if isinstance(ids_to_drop, str):
        ids_to_drop = [ids_to_drop]

    if not isinstance(ids_to_drop, list):
        ids_to_drop = fallback_config["unnecessary_ids_to_drop"]

    clean_ids_to_drop = [
        str(column)
        for column in ids_to_drop
        if str(column) in dataframe.columns and str(column) != str(target_column)
    ]

    if str(target_column) not in dataframe.columns:
        target_column = fallback_config["target_column_name"]

    return {
        "task_type": str(task_type),
        "target_column_name": str(target_column),
        "unnecessary_ids_to_drop": clean_ids_to_drop,
        "business_context_department": str(business_context),
    }


def build_pipeline_logs(config: dict[str, Any]) -> list[str]:
    target_column = config["target_column_name"]
    task_type = config["task_type"]
    ids_to_drop = config["unnecessary_ids_to_drop"]

    return [
        f"Task Categorized: {task_type} Engine Setup",
        f"Target Confirmed: {target_column}",
        "Data Cleaning: Missing value handling via median imputation queued",
        "Encoding Infrastructure: categorical columns scheduled for dummy-vector conversion",
        f"Feature Selection: {len(ids_to_drop)} unnecessary identifier columns queued for pruning",
    ]


def prepare_encoded_feature_matrix(
    feature_frame: pd.DataFrame,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    candidate_frame = feature_frame.copy()
    high_cardinality_columns: list[str] = []
    row_count = max(len(candidate_frame), 1)
    max_safe_categories = min(100, max(25, int(row_count * 0.5)))

    for column in candidate_frame.columns:
        if pd.api.types.is_numeric_dtype(candidate_frame[column]):
            continue

        unique_count = int(candidate_frame[column].dropna().nunique())
        unique_ratio = unique_count / row_count

        if unique_count > max_safe_categories or (
            unique_count > 25 and unique_ratio > 0.75
        ):
            high_cardinality_columns.append(str(column))

    if high_cardinality_columns and len(high_cardinality_columns) < len(candidate_frame.columns):
        candidate_frame = candidate_frame.drop(
            columns=high_cardinality_columns,
            errors="ignore",
        )

    numeric_columns = [
        str(column) for column in candidate_frame.select_dtypes(include=[np.number]).columns
    ]
    categorical_columns = [
        str(column)
        for column in candidate_frame.select_dtypes(exclude=[np.number]).columns
    ]
    prepared_features = candidate_frame.copy()

    if numeric_columns:
        medians = prepared_features[numeric_columns].median(numeric_only=True).fillna(0)
        prepared_features[numeric_columns] = prepared_features[numeric_columns].fillna(
            medians
        )

    for column in categorical_columns:
        mode_values = prepared_features[column].dropna().mode()
        fill_value = mode_values.iloc[0] if not mode_values.empty else "Unknown"
        prepared_features[column] = prepared_features[column].fillna(fill_value).astype(str)

    encoded_features = pd.get_dummies(
        prepared_features,
        columns=categorical_columns,
    )
    encoded_features = encoded_features.replace([np.inf, -np.inf], np.nan).fillna(0)
    encoded_features = encoded_features.astype(float)

    return encoded_features, {
        "numeric_columns_imputed_with_median": numeric_columns,
        "categorical_columns_encoded": categorical_columns,
        "high_cardinality_columns_dropped": high_cardinality_columns,
        "encoded_feature_count": int(encoded_features.shape[1]),
    }


def encode_target_series(
    target_series: pd.Series,
) -> tuple[pd.Series, dict[str, Any]]:
    target_name = str(target_series.name or "target")

    if pd.api.types.is_numeric_dtype(target_series):
        unique_target_count = int(target_series.nunique(dropna=True))

        if unique_target_count > 20:
            numeric_target = pd.to_numeric(target_series, errors="coerce")
            threshold = float(numeric_target.median())
            encoded_values = (numeric_target >= threshold).astype(int)
            label_to_code = {
                "below_median": 0,
                "above_or_equal_median": 1,
            }
            code_to_label = {
                "0": "below_median",
                "1": "above_or_equal_median",
            }

            return pd.Series(encoded_values, index=target_series.index, name=target_name), {
                "mode": "numeric_median_binary",
                "threshold": threshold,
                "classes": ["below_median", "above_or_equal_median"],
                "label_to_code": label_to_code,
                "code_to_label": code_to_label,
            }

        unique_values = list(pd.unique(target_series))
        value_to_code = {
            label: index for index, label in enumerate(unique_values)
        }
        label_to_code = {
            str(label): code for label, code in value_to_code.items()
        }
        encoded_values = target_series.map(value_to_code).astype(int)

        return pd.Series(encoded_values, index=target_series.index, name=target_name), {
            "mode": "numeric_label_mapped",
            "classes": [str(value) for value in unique_values],
            "label_to_code": label_to_code,
            "code_to_label": {
                str(code): str(label) for label, code in label_to_code.items()
            },
        }

    normalized_target = target_series.astype(str).str.strip()
    unique_labels = list(pd.unique(normalized_target))
    normalized_lookup = {label.lower(): label for label in unique_labels}
    binary_false_values = {"no", "false", "n", "0", "inactive", "negative", "low"}
    binary_true_values = {"yes", "true", "y", "1", "active", "positive", "high"}
    lower_labels = set(normalized_lookup)

    if (
        len(unique_labels) == 2
        and lower_labels & binary_false_values
        and lower_labels & binary_true_values
    ):
        false_label = normalized_lookup[sorted(lower_labels & binary_false_values)[0]]
        true_label = normalized_lookup[sorted(lower_labels & binary_true_values)[0]]
        label_to_code = {
            false_label: 0,
            true_label: 1,
        }
    else:
        label_to_code = {
            label: index for index, label in enumerate(unique_labels)
        }

    encoded_values = normalized_target.map(label_to_code).astype(int)

    return pd.Series(encoded_values, index=target_series.index, name=target_name), {
        "mode": "categorical_label_mapped",
        "classes": list(label_to_code.keys()),
        "label_to_code": label_to_code,
        "code_to_label": {
            str(code): str(label) for label, code in label_to_code.items()
        },
    }


def align_features_to_training_schema(
    feature_matrix: pd.DataFrame,
    trained_features_list: list[str],
) -> pd.DataFrame:
    return feature_matrix.reindex(
        columns=trained_features_list,
        fill_value=0,
    ).replace([np.inf, -np.inf], np.nan).fillna(0).astype(float)


@app.post("/api/analyze-intent")
async def analyze_intent(
    session_id: str | None = Form(default=None),
    prompt: str | None = Form(default=None),
    user_prompt: str | None = Form(default=None),
) -> dict[str, Any]:
    try:
        resolved_session_id = resolve_session_id(session_id)
        prompt_text = (prompt or user_prompt or "").strip()

        if not prompt_text:
            raise HTTPException(
                status_code=400,
                detail="A non-empty prompt or user_prompt form field is required.",
            )

        session = session_store[resolved_session_id]
        dataframe = load_session_dataframe(resolved_session_id)
        metadata = session.get("metadata", {})

        fallback_target_column = select_target_column(dataframe, prompt_text, metadata)

        if not fallback_target_column:
            raise HTTPException(
                status_code=400,
                detail="Unable to infer a target column from the uploaded dataset.",
            )

        fallback_config = {
            "task_type": infer_task_type(prompt_text, fallback_target_column),
            "target_column_name": fallback_target_column,
            "unnecessary_ids_to_drop": detect_unnecessary_id_columns(
                dataframe,
                fallback_target_column,
            ),
            "business_context_department": infer_business_context(prompt_text),
        }
        available_columns = [str(column) for column in dataframe.columns]
        target_candidates = [
            target.get("column") for target in metadata.get("target_columns", [])
        ]

        system_prompt = (
            f"{INTENT_FINE_TUNE_CONTEXT}\n\n"
            "For the current request, return exactly this JSON shape: "
            "{\"task\": \"classification|regression\", "
            "\"target\": \"column_name\", "
            "\"drop_columns\": [\"column_name\"], "
            "\"business_context\": \"department\"}. "
            "The target and drop_columns values must come from the provided schema. "
            "If the prompt asks why customers or employees are leaving, prefer a "
            "classification target with a churn or attrition column when available."
        )
        input_schema = {
            str(column): str(dtype) for column, dtype in dataframe.dtypes.items()
        }
        openai_user_payload = json.dumps(
            {
                "Input Prompt": prompt_text,
                "Input Schema": input_schema,
                "available_columns": available_columns,
                "detected_target_candidates": target_candidates,
                "dataset_metadata": {
                    "rows": metadata.get("rows"),
                    "columns": metadata.get("columns"),
                    "numeric_columns": metadata.get("numeric_columns", []),
                    "categorical_columns": metadata.get("categorical_columns", []),
                },
            },
            ensure_ascii=False,
        )
        ai_payload, openai_used, openai_error = call_openai_json(
            system_prompt,
            openai_user_payload,
            {
                "task": str(fallback_config["task_type"]).lower(),
                "target": fallback_config["target_column_name"],
                "drop_columns": fallback_config["unnecessary_ids_to_drop"],
                "business_context": fallback_config["business_context_department"],
            },
        )
        intent_config = normalize_intent_config(ai_payload, fallback_config, dataframe)
        router_payload = {
            "task": intent_config["task_type"].lower(),
            "target": intent_config["target_column_name"],
            "drop_columns": intent_config["unnecessary_ids_to_drop"],
            "business_context": intent_config["business_context_department"],
        }
        pipeline_logs = build_pipeline_logs(intent_config)

        session["intent_config"] = intent_config
        session["router_payload"] = router_payload
        session["data_config"] = {
            **session.get("data_config", {}),
            "recommended_target_column": intent_config["target_column_name"],
            "feature_columns": [
                str(column)
                for column in dataframe.columns
                if str(column) != intent_config["target_column_name"]
                and str(column) not in intent_config["unnecessary_ids_to_drop"]
            ],
            "unnecessary_ids_to_drop": intent_config["unnecessary_ids_to_drop"],
            "business_context_department": intent_config[
                "business_context_department"
            ],
            "task_type": intent_config["task_type"],
        }
        session["pipeline_logs"] = pipeline_logs

        return {
            "session_id": resolved_session_id,
            "intent_config": intent_config,
            "router_payload": router_payload,
            "pipeline_logs": pipeline_logs,
            "openai_used": openai_used,
            "openai_error": openai_error,
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Intent analysis failed: {exc}",
        ) from exc


def prepare_model_matrix(
    dataframe: pd.DataFrame,
    config: dict[str, Any],
) -> tuple[pd.DataFrame, pd.Series, dict[str, Any]]:
    target_column = config.get("target_column_name")

    if not target_column or target_column not in dataframe.columns:
        raise HTTPException(
            status_code=400,
            detail="A valid target_column_name is required before running models.",
        )

    ids_to_drop = [
        column
        for column in config.get("unnecessary_ids_to_drop", [])
        if column in dataframe.columns and column != target_column
    ]
    ids_to_drop = constrain_drop_columns_to_preserve_features(
        dataframe,
        target_column,
        ids_to_drop,
    )
    working_frame = dataframe.drop(columns=ids_to_drop, errors="ignore")
    working_frame = working_frame.dropna(subset=[target_column])

    if working_frame.empty:
        raise HTTPException(
            status_code=400,
            detail="No rows remain after removing records with missing target values.",
        )

    y_raw = working_frame[target_column]
    x_raw = working_frame.drop(columns=[target_column])

    if x_raw.empty:
        raise HTTPException(
            status_code=400,
            detail="No feature columns remain after target and ID pruning.",
        )

    encoded_x, feature_prep_report = prepare_encoded_feature_matrix(x_raw)
    trained_features_list = [str(column) for column in encoded_x.columns]
    aligned_x = align_features_to_training_schema(
        encoded_x,
        trained_features_list,
    )
    y_series, target_encoding = encode_target_series(y_raw)

    if y_series.nunique(dropna=True) < 2:
        raise HTTPException(
            status_code=400,
            detail="Target column must contain at least two classes for model training.",
        )

    prep_report = {
        "target_column": target_column,
        "dropped_columns": ids_to_drop,
        "numeric_columns_imputed_with_median": feature_prep_report[
            "numeric_columns_imputed_with_median"
        ],
        "categorical_columns_encoded": feature_prep_report[
            "categorical_columns_encoded"
        ],
        "high_cardinality_columns_dropped": feature_prep_report[
            "high_cardinality_columns_dropped"
        ],
        "encoded_feature_count": feature_prep_report["encoded_feature_count"],
        "trained_features_list": trained_features_list,
        "target_encoding": target_encoding,
    }

    return aligned_x, y_series, prep_report


def split_train_test(
    features: pd.DataFrame,
    target: pd.Series,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.Series, pd.Series]:
    stratify_target = None
    class_counts = target.value_counts()
    sample_count = int(len(target))
    class_count = int(len(class_counts))

    if (
        sample_count < 10
        or class_count < 2
        or int(class_counts.min()) < 2
        or sample_count < class_count * 3
    ):
        return features.copy(), features.copy(), target.copy(), target.copy()

    if len(class_counts) > 1 and int(class_counts.min()) > 1:
        stratify_target = target

    try:
        return train_test_split(
            features,
            target,
            test_size=max(0.2, class_count / sample_count),
            random_state=42,
            stratify=stratify_target,
        )
    except ValueError:
        return features.copy(), features.copy(), target.copy(), target.copy()


def train_single_model(
    model_name: str,
    model: Any,
    x_train: pd.DataFrame,
    x_test: pd.DataFrame,
    y_train: pd.Series,
    y_test: pd.Series,
) -> dict[str, Any]:
    started_at = time.perf_counter()
    model.fit(x_train, y_train)
    latency_seconds = round(time.perf_counter() - started_at, 4)
    aligned_x_test = align_features_to_training_schema(
        x_test,
        [str(column) for column in x_train.columns],
    )
    predictions = model.predict(aligned_x_test)

    return {
        "model_name": model_name,
        "model": model,
        "f1_score": round(float(f1_score(y_test, predictions, average="weighted")), 4),
        "accuracy": round(float(accuracy_score(y_test, predictions)), 4),
        "latency_seconds": latency_seconds,
    }


def train_fallback_model(
    x_train: pd.DataFrame,
    x_test: pd.DataFrame,
    y_train: pd.Series,
    y_test: pd.Series,
) -> dict[str, Any]:
    started_at = time.perf_counter()
    model = DummyClassifier(strategy="most_frequent", random_state=42)
    model.fit(x_train, y_train)
    aligned_x_test = align_features_to_training_schema(
        x_test,
        [str(column) for column in x_train.columns],
    )
    predictions = model.predict(aligned_x_test)
    latency_seconds = round(time.perf_counter() - started_at, 4)

    return {
        "model_name": "Fallback Baseline Classifier",
        "model": model,
        "f1_score": round(float(f1_score(y_test, predictions, average="weighted")), 4),
        "accuracy": round(float(accuracy_score(y_test, predictions)), 4),
        "latency_seconds": latency_seconds,
        "fallback_model": True,
    }


def build_baseline_models() -> dict[str, Any]:
    return {
        "Random Forest": RandomForestClassifier(
            n_estimators=300,
            max_depth=12,
            min_samples_leaf=2,
            class_weight="balanced",
            random_state=42,
            n_jobs=-1,
        ),
        "Gradient Boosting": GradientBoostingClassifier(random_state=42),
        "Logistic Regression": LogisticRegression(
            max_iter=3000,
            solver="liblinear",
            class_weight="balanced",
            random_state=42,
        ),
    }


def train_models_in_parallel(
    models: dict[str, Any],
    x_train: pd.DataFrame,
    x_test: pd.DataFrame,
    y_train: pd.Series,
    y_test: pd.Series,
) -> tuple[list[dict[str, Any]], list[dict[str, str]]]:
    trained_results: list[dict[str, Any]] = []
    failed_models: list[dict[str, str]] = []

    with ThreadPoolExecutor(max_workers=3) as executor:
        futures = {
            executor.submit(
                train_single_model,
                model_name,
                model,
                x_train,
                x_test,
                y_train,
                y_test,
            ): model_name
            for model_name, model in models.items()
        }

        for future in as_completed(futures):
            model_name = futures[future]

            try:
                trained_results.append(future.result())
            except Exception as exc:
                failed_models.append(
                    {
                        "model_name": model_name,
                        "error": str(exc),
                    }
                )

    return trained_results, failed_models


def train_tuned_model(
    model_name: str,
    model: Any,
    parameter_space: dict[str, list[Any]],
    x_train: pd.DataFrame,
    x_test: pd.DataFrame,
    y_train: pd.Series,
    y_test: pd.Series,
    cv_folds: int,
) -> dict[str, Any]:
    started_at = time.perf_counter()
    search = RandomizedSearchCV(
        estimator=model,
        param_distributions=parameter_space,
        n_iter=3,
        scoring="f1_weighted",
        cv=cv_folds,
        n_jobs=-1,
        random_state=42,
        refit=True,
    )
    search.fit(x_train, y_train)
    best_estimator = search.best_estimator_
    aligned_x_test = align_features_to_training_schema(
        x_test,
        [str(column) for column in x_train.columns],
    )
    predictions = best_estimator.predict(aligned_x_test)
    latency_seconds = round(time.perf_counter() - started_at, 4)

    return {
        "model_name": model_name,
        "model": best_estimator,
        "f1_score": round(float(f1_score(y_test, predictions, average="weighted")), 4),
        "accuracy": round(float(accuracy_score(y_test, predictions)), 4),
        "latency_seconds": latency_seconds,
        "fine_tuned": True,
        "best_parameters": dict(search.best_params_),
        "cv_best_score": round(float(search.best_score_), 4),
    }


def train_tuned_models_in_parallel(
    x_train: pd.DataFrame,
    x_test: pd.DataFrame,
    y_train: pd.Series,
    y_test: pd.Series,
) -> tuple[list[dict[str, Any]], list[dict[str, str]]]:
    class_counts = y_train.value_counts()

    if len(class_counts) < 2 or int(class_counts.min()) < 2:
        return [], [
            {
                "model_name": "RandomizedSearchCV",
                "error": (
                    "Fine-tuning skipped because at least one target class has "
                    "fewer than two training records."
                ),
            }
        ]

    cv_folds = min(3, int(class_counts.min()))
    tuned_jobs = {
        "Random Forest": (
            RandomForestClassifier(
                class_weight="balanced",
                random_state=42,
                n_jobs=-1,
            ),
            RANDOM_FOREST_SEARCH_SPACE,
        ),
        "Gradient Boosting": (
            GradientBoostingClassifier(random_state=42),
            GRADIENT_BOOSTING_SEARCH_SPACE,
        ),
    }
    tuned_results: list[dict[str, Any]] = []
    failed_models: list[dict[str, str]] = []

    with ThreadPoolExecutor(max_workers=2) as executor:
        futures = {
            executor.submit(
                train_tuned_model,
                model_name,
                model,
                parameter_space,
                x_train,
                x_test,
                y_train,
                y_test,
                cv_folds,
            ): model_name
            for model_name, (model, parameter_space) in tuned_jobs.items()
        }

        for future in as_completed(futures):
            model_name = futures[future]

            try:
                tuned_results.append(future.result())
            except Exception as exc:
                failed_models.append(
                    {
                        "model_name": model_name,
                        "error": f"Fine-tuning failed: {exc}",
                    }
                )

    return tuned_results, failed_models


def build_score_lift(
    baseline_result: dict[str, Any] | None,
    optimized_result: dict[str, Any],
) -> dict[str, Any]:
    if not baseline_result:
        return {
            "baseline_accuracy": None,
            "optimized_accuracy": optimized_result["accuracy"],
            "accuracy_lift_points": None,
            "baseline_f1_score": None,
            "optimized_f1_score": optimized_result["f1_score"],
            "f1_lift_points": None,
            "accuracy_optimized_from": None,
        }

    baseline_accuracy = round(float(baseline_result["accuracy"]), 4)
    optimized_accuracy = round(float(optimized_result["accuracy"]), 4)
    baseline_f1 = round(float(baseline_result["f1_score"]), 4)
    optimized_f1 = round(float(optimized_result["f1_score"]), 4)

    return {
        "baseline_accuracy": baseline_accuracy,
        "optimized_accuracy": optimized_accuracy,
        "accuracy_lift_points": round((optimized_accuracy - baseline_accuracy) * 100, 2),
        "baseline_f1_score": baseline_f1,
        "optimized_f1_score": optimized_f1,
        "f1_lift_points": round((optimized_f1 - baseline_f1) * 100, 2),
        "accuracy_optimized_from": (
            f"Accuracy optimized from {round(baseline_accuracy * 100, 2)}% "
            f"to {round(optimized_accuracy * 100, 2)}%"
        ),
    }


def build_fine_tune_summary(
    fine_tune_enabled: bool,
    trained_results: list[dict[str, Any]],
    baseline_results: list[dict[str, Any]],
    winning_result: dict[str, Any],
) -> dict[str, Any]:
    if not fine_tune_enabled:
        return {
            "enabled": False,
            "best_parameters": {},
            "score_lift": {},
            "winning_best_parameters": {},
            "message": "Baseline fast path executed without hyperparameter search.",
        }

    baseline_by_name = {
        result["model_name"]: result for result in baseline_results
    }
    score_lift: dict[str, Any] = {}
    best_parameters: dict[str, dict[str, Any]] = {}

    for result in trained_results:
        if not result.get("fine_tuned"):
            continue

        model_name = result["model_name"]
        best_parameters[model_name] = result.get("best_parameters", {})
        score_lift[model_name] = build_score_lift(
            baseline_by_name.get(model_name),
            result,
        )

    return {
        "enabled": True,
        "best_parameters": best_parameters,
        "score_lift": score_lift,
        "winning_best_parameters": winning_result.get("best_parameters", {}),
        "winning_model": winning_result["model_name"],
        "winning_cv_best_score": winning_result.get("cv_best_score"),
        "message": "RandomizedSearchCV fine-tuning executed with cv=3, n_iter=3, scoring=f1_weighted.",
    }


def build_parameter_choice_statement(
    winning_model_name: str,
    best_parameters: dict[str, Any],
    fine_tune_enabled: bool = False,
    searched_best_parameters: dict[str, dict[str, Any]] | None = None,
) -> str:
    if not best_parameters:
        if fine_tune_enabled and searched_best_parameters:
            searched_text = "; ".join(
                f"{model_name}: {parameters}"
                for model_name, parameters in searched_best_parameters.items()
            )
            return (
                f"The agent fine-tuned the eligible tree models with {searched_text}, "
                f"but {winning_model_name} still produced the strongest final "
                "weighted F1 and accuracy balance, so it remained selected."
            )

        return (
            f"{winning_model_name} used the fast baseline configuration because "
            "fine-tuning was not selected for this run."
        )

    if winning_model_name == "Random Forest":
        tree_count = best_parameters.get("n_estimators")
        max_depth = best_parameters.get("max_depth")
        criterion = best_parameters.get("criterion")
        min_samples_split = best_parameters.get("min_samples_split")
        return (
            f"The agent adjusted max_depth to {max_depth} and expanded trees to "
            f"{tree_count} using {criterion} splitting with min_samples_split "
            f"{min_samples_split} to control overfitting while maintaining high "
            "feature explanation stability."
        )

    if winning_model_name == "Gradient Boosting":
        estimator_count = best_parameters.get("n_estimators")
        learning_rate = best_parameters.get("learning_rate")
        max_depth = best_parameters.get("max_depth")
        return (
            f"The agent selected learning_rate {learning_rate}, max_depth "
            f"{max_depth}, and {estimator_count} boosting stages to balance "
            "incremental learning precision with stable generalization."
        )

    parameter_text = ", ".join(
        f"{key}={value}" for key, value in best_parameters.items()
    )
    return (
        f"The agent selected {winning_model_name} with tuned parameters "
        f"{parameter_text} to improve weighted F1 performance."
    )


def extract_feature_importance(
    winning_model: Any,
    feature_names: list[str],
    limit: int = 10,
) -> list[dict[str, Any]]:
    if hasattr(winning_model, "feature_importances_"):
        raw_importances = np.asarray(winning_model.feature_importances_)
    elif hasattr(winning_model, "coef_"):
        raw_importances = np.mean(np.abs(np.asarray(winning_model.coef_)), axis=0)
    else:
        raw_importances = np.zeros(len(feature_names))

    total_importance = float(raw_importances.sum())

    if total_importance <= 0:
        total_importance = 1.0

    ranked_indices = np.argsort(raw_importances)[::-1][:limit]

    return [
        {
            "feature": feature_names[index],
            "importance": round(float(raw_importances[index]), 6),
            "percentage": round(float(raw_importances[index] / total_importance * 100), 2),
        }
        for index in ranked_indices
    ]


def build_fallback_strategy(
    winning_model_name: str,
    leaderboard: list[dict[str, Any]],
    feature_importance: list[dict[str, Any]],
    config: dict[str, Any],
    winning_hyperparameters: dict[str, Any] | None = None,
    fine_tune_summary: dict[str, Any] | None = None,
) -> dict[str, Any]:
    top_features = feature_importance[:4]
    top_feature_text = ", ".join(
        f"{item['feature']} ({item['percentage']}%)" for item in top_features
    )
    winning_row = leaderboard[0]
    agent_justification = build_parameter_choice_statement(
        winning_model_name,
        winning_hyperparameters or {},
        bool((fine_tune_summary or {}).get("enabled", False)),
        (fine_tune_summary or {}).get("best_parameters", {}),
    )

    return {
        "agent_justification": agent_justification,
        "model_selection_justification": (
            f"Selected {winning_model_name} because it delivered the strongest "
            f"combined F1 score ({winning_row['f1_score']}) and global accuracy "
            f"({winning_row['accuracy']}) while preserving explainable feature "
            f"contribution signals for business review. {agent_justification}"
        ),
        "root_cause_insights": [
            f"Highest-value predictive factors are {top_feature_text}.",
            (
                f"The {config.get('business_context_department', 'business')} "
                "context suggests these drivers should be reviewed as operational "
                "levers rather than only statistical signals."
            ),
        ],
        "operational_action_playbooks": [
            "Prioritize executive review of the highest-importance feature cohorts.",
            "Create monitoring thresholds for records entering high-risk predictive states.",
            "Use model confidence bands to route interventions before the target event occurs.",
        ],
    }


def normalize_strategy_payload(
    payload: dict[str, Any],
    fallback_strategy: dict[str, Any],
) -> dict[str, Any]:
    agent_justification = (
        payload.get("agent_justification")
        or payload.get("agentJustification")
        or payload.get("hyperparameter_justification")
        or fallback_strategy["agent_justification"]
    )
    justification = (
        payload.get("model_selection_justification")
        or payload.get("modelSelectionJustification")
        or payload.get("selection_justification")
        or fallback_strategy["model_selection_justification"]
    )
    insights = (
        payload.get("high_value_root_cause_insights")
        or payload.get("root_cause_insights")
        or payload.get("rootCauseInsights")
        or fallback_strategy["root_cause_insights"]
    )
    playbooks = (
        payload.get("operational_action_playbooks")
        or payload.get("action_playbooks")
        or payload.get("operationalActionPlaybooks")
        or fallback_strategy["operational_action_playbooks"]
    )

    if isinstance(insights, str):
        insights = [insights]

    if isinstance(playbooks, str):
        playbooks = [playbooks]

    return {
        "agent_justification": str(agent_justification),
        "model_selection_justification": str(justification),
        "root_cause_insights": [str(insight) for insight in insights],
        "operational_action_playbooks": [str(playbook) for playbook in playbooks],
    }


def coerce_bool(value: Any, default: bool = False) -> bool:
    if value is None:
        return default

    if isinstance(value, bool):
        return value

    if isinstance(value, (int, float)):
        return bool(value)

    if isinstance(value, str):
        normalized_value = value.strip().lower()

        if normalized_value in {"true", "1", "yes", "y", "on"}:
            return True

        if normalized_value in {"false", "0", "no", "n", "off"}:
            return False

    return default


async def parse_model_arena_request_options(
    request: Request,
    query_session_id: str | None,
    query_fine_tune: bool,
) -> dict[str, Any]:
    session_id = query_session_id
    fine_tune = coerce_bool(query_fine_tune)
    content_type = request.headers.get("content-type", "").lower()

    try:
        if "application/json" in content_type:
            body = await request.json()

            if isinstance(body, dict):
                session_id = body.get("session_id") or session_id

                if "fine_tune" in body:
                    fine_tune = coerce_bool(body.get("fine_tune"), fine_tune)

        elif "form" in content_type or "multipart" in content_type:
            form = await request.form()
            form_session_id = form.get("session_id")

            if form_session_id:
                session_id = str(form_session_id)

            if "fine_tune" in form:
                fine_tune = coerce_bool(form.get("fine_tune"), fine_tune)
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Unable to parse model arena request options: {exc}",
        ) from exc

    return {
        "session_id": session_id,
        "fine_tune": fine_tune,
    }


def build_diagnostic_arena_payload(
    session_id: str,
    session: dict[str, Any],
    dataframe: pd.DataFrame,
    config: dict[str, Any],
    reason: str,
) -> dict[str, Any]:
    metadata = session.get("metadata", {})
    target_column = (
        config.get("target_column_name")
        or config.get("recommended_target_column")
        or find_model_ready_target_column(
            dataframe,
            None,
            metadata,
        )
        or (str(dataframe.columns[-1]) if len(dataframe.columns) else "unknown")
    )
    feature_candidates = [
        str(column) for column in dataframe.columns if str(column) != str(target_column)
    ]
    top_features = feature_candidates[:5]
    feature_importance = [
        {
            "feature": feature,
            "importance": round(1 / max(len(top_features), 1), 6),
            "percentage": round(100 / max(len(top_features), 1), 2),
        }
        for feature in top_features
    ]
    class_distribution: list[dict[str, Any]] = []

    if target_column in dataframe.columns:
        value_counts = dataframe[target_column].dropna().value_counts()
        total_count = int(value_counts.sum()) or 1
        class_distribution = [
            {
                "class_label": str(class_label),
                "count": int(count),
                "percentage": round(float(count / total_count * 100), 2),
            }
            for class_label, count in value_counts.items()
        ]

    strategy_block = {
        "agent_justification": (
            "DataPilot could not run a supervised model arena on the current "
            f"dataset shape: {reason}"
        ),
        "model_selection_justification": (
            "No production model was selected because the uploaded data needs a "
            "clear target column with at least two populated outcome classes and "
            "at least one usable feature column."
        ),
        "root_cause_insights": [
            reason,
            (
                "Use the business question to name the target column explicitly, "
                "or upload a dataset that includes the outcome you want to predict."
            ),
        ],
        "operational_action_playbooks": [
            "Confirm the target column contains the outcome, not an ID or constant value.",
            "Remove purely unique text identifiers such as names, URLs, or addresses.",
            "Ensure at least two target classes have populated records.",
        ],
    }
    payload = {
        "session_id": session_id,
        "configuration": {
            "task_type": config.get("task_type", "Classification"),
            "target_column_name": target_column,
            "unnecessary_ids_to_drop": config.get("unnecessary_ids_to_drop", []),
            "business_context_department": config.get(
                "business_context_department",
                "General Business Operations",
            ),
        },
        "fine_tune_enabled": False,
        "data_preparation": {
            "target_column": target_column,
            "dropped_columns": [],
            "numeric_columns_imputed_with_median": [],
            "categorical_columns_encoded": [],
            "high_cardinality_columns_dropped": [],
            "encoded_feature_count": 0,
            "trained_features_list": [],
            "target_encoding": {"mode": "not_trainable", "classes": []},
        },
        "split_summary": {
            "train_rows": 0,
            "test_rows": 0,
            "feature_count": 0,
            "split_ratio": "not_trainable",
        },
        "leaderboard": [
            {
                "rank": 1,
                "model_blueprint": "Dataset Diagnostic",
                "performance_score": 0,
                "f1_score": 0,
                "accuracy": 0,
                "global_accuracy": 0,
                "latency": "0s",
                "latency_seconds": 0,
                "status": "Needs Data Fix",
                "fine_tuned": False,
                "best_parameters": {},
                "cv_best_score": None,
                "score_lift": {},
            }
        ],
        "failed_models": [
            {
                "model_name": "Dataset Diagnostic",
                "error": reason,
            }
        ],
        "winning_model": {
            "model_blueprint": "Dataset Diagnostic",
            "status": "Needs Data Fix",
            "best_parameters": {},
            "cv_best_score": None,
            "top_feature_importance": feature_importance,
        },
        "fine_tune_summary": {
            "enabled": False,
            "best_parameters": {},
            "score_lift": {},
            "message": "Fine-tuning skipped because the dataset is not trainable yet.",
        },
        "agent_justification": strategy_block["agent_justification"],
        "strategy_block": strategy_block,
        "visual_chart_data": {
            "feature_importance": feature_importance,
            "leaderboard_scores": [
                {
                    "model": "Dataset Diagnostic",
                    "score": 0,
                    "accuracy": 0,
                    "f1": 0,
                }
            ],
            "class_distribution": class_distribution,
        },
        "openai_used": False,
        "openai_error": None,
        "diagnostic_only": True,
    }
    session["model_arena"] = payload

    return payload


@app.post("/api/run-model-arena")
async def run_model_arena(
    request: Request,
    session_id: str | None = Query(default=None),
    fine_tune: bool = Query(default=False),
) -> dict[str, Any]:
    try:
        request_options = await parse_model_arena_request_options(
            request,
            session_id,
            fine_tune,
        )
        resolved_session_id = resolve_session_id(request_options["session_id"])
        fine_tune_enabled = bool(request_options["fine_tune"])
        session = session_store[resolved_session_id]
        dataframe = load_session_dataframe(resolved_session_id)
        config = session.get("intent_config") or session.get("data_config") or {}

        try:
            config = ensure_model_ready_config(
                dataframe,
                config,
                session.get("metadata", {}),
            )
            session["intent_config"] = config
            x_matrix, y_vector, prep_report = prepare_model_matrix(dataframe, config)
        except HTTPException as prep_exc:
            if prep_exc.status_code == 400:
                return build_diagnostic_arena_payload(
                    resolved_session_id,
                    session,
                    dataframe,
                    config,
                    str(prep_exc.detail),
                )

            raise

        trained_features_list = prep_report["trained_features_list"]
        session["trained_features_list"] = trained_features_list
        session_store["trained_features_list"] = trained_features_list
        x_train, x_test, y_train, y_test = split_train_test(x_matrix, y_vector)
        baseline_results, failed_models = train_models_in_parallel(
            build_baseline_models(),
            x_train,
            x_test,
            y_train,
            y_test,
        )

        if fine_tune_enabled:
            tuned_results, tune_failures = train_tuned_models_in_parallel(
                x_train,
                x_test,
                y_train,
                y_test,
            )
            failed_models.extend(tune_failures)
            baseline_by_name = {
                result["model_name"]: result for result in baseline_results
            }
            tuned_model_names = {result["model_name"] for result in tuned_results}
            trained_results = [
                *tuned_results,
                *[
                    result
                    for result in baseline_results
                    if result["model_name"] not in tuned_model_names
                ],
            ]

            for result in trained_results:
                if result.get("fine_tuned"):
                    result["score_lift"] = build_score_lift(
                        baseline_by_name.get(result["model_name"]),
                        result,
                    )
        else:
            trained_results = baseline_results

        if not trained_results:
            try:
                trained_results = [
                    train_fallback_model(
                        x_train,
                        x_test,
                        y_train,
                        y_test,
                    )
                ]
                failed_models.append(
                    {
                        "model_name": "Model Arena Recovery",
                        "error": (
                            "All primary model jobs failed, so DataPilot used "
                            "a deterministic fallback classifier to keep the "
                            "analysis available."
                        ),
                    }
                )
            except Exception as fallback_exc:
                raise HTTPException(
                    status_code=500,
                    detail={
                        "message": "All model training jobs failed.",
                        "failed_models": failed_models,
                        "fallback_error": str(fallback_exc),
                    },
                ) from fallback_exc

        trained_results.sort(
            key=lambda result: (
                result["f1_score"],
                result["accuracy"],
                -result["latency_seconds"],
            ),
            reverse=True,
        )
        winning_result = trained_results[0]
        fine_tune_summary = build_fine_tune_summary(
            fine_tune_enabled,
            trained_results,
            baseline_results,
            winning_result,
        )
        feature_importance = extract_feature_importance(
            winning_result["model"],
            list(x_matrix.columns),
        )
        leaderboard: list[dict[str, Any]] = []

        for index, result in enumerate(trained_results, start=1):
            leaderboard.append(
                {
                    "rank": index,
                    "model_blueprint": result["model_name"],
                    "performance_score": round(result["f1_score"] * 100, 2),
                    "f1_score": result["f1_score"],
                    "accuracy": result["accuracy"],
                    "global_accuracy": result["accuracy"],
                    "latency": f"{result['latency_seconds']}s",
                    "latency_seconds": result["latency_seconds"],
                    "status": "Selected" if index == 1 else "Passed",
                    "fine_tuned": bool(result.get("fine_tuned", False)),
                    "best_parameters": result.get("best_parameters", {}),
                    "cv_best_score": result.get("cv_best_score"),
                    "score_lift": result.get("score_lift", {}),
                }
            )

        fallback_strategy = build_fallback_strategy(
            winning_result["model_name"],
            leaderboard,
            feature_importance,
            config,
            winning_result.get("best_parameters", {}),
            fine_tune_summary,
        )
        strategy_system_prompt = (
            "You are a McKinsey-style AI strategy advisor inside DataPilot AI. "
            "Return valid JSON only. Do not include markdown, code fences, "
            "comments, or backticks. Return exactly these keys: "
            "agent_justification, model_selection_justification, root_cause_insights, "
            "operational_action_playbooks. root_cause_insights and "
            "operational_action_playbooks must be arrays of concise executive "
            "sentences. agent_justification must explain the exact winning "
            "hyperparameter choices in plain business language when tuned "
            "parameters are available."
        )
        strategy_user_payload = json.dumps(
            {
                "business_context": config.get("business_context_department"),
                "task_type": config.get("task_type"),
                "target_column": config.get("target_column_name"),
                "leaderboard": leaderboard,
                "winning_model": winning_result["model_name"],
                "winning_hyperparameters": winning_result.get("best_parameters", {}),
                "fine_tune_summary": fine_tune_summary,
                "feature_importance": feature_importance,
                "dataset_metadata": session.get("metadata", {}),
            },
            ensure_ascii=False,
        )
        strategy_payload, openai_used, openai_error = call_openai_json(
            strategy_system_prompt,
            strategy_user_payload,
            fallback_strategy,
        )
        strategy_block = normalize_strategy_payload(
            strategy_payload,
            fallback_strategy,
        )
        visual_chart_data = {
            "feature_importance": feature_importance,
            "leaderboard_scores": [
                {
                    "model": row["model_blueprint"],
                    "score": row["performance_score"],
                    "accuracy": round(row["accuracy"] * 100, 2),
                    "f1": round(row["f1_score"] * 100, 2),
                }
                for row in leaderboard
            ],
            "class_distribution": [
                {
                    "class_label": str(class_label),
                    "count": int(count),
                    "percentage": round(float(count / len(y_vector) * 100), 2),
                }
                for class_label, count in y_vector.value_counts().items()
            ],
        }
        arena_payload = {
            "session_id": resolved_session_id,
            "configuration": config,
            "fine_tune_enabled": fine_tune_enabled,
            "data_preparation": prep_report,
            "split_summary": {
                "train_rows": int(x_train.shape[0]),
                "test_rows": int(x_test.shape[0]),
                "feature_count": int(x_matrix.shape[1]),
                "split_ratio": "80/20",
            },
            "leaderboard": leaderboard,
            "failed_models": failed_models,
            "winning_model": {
                "model_blueprint": winning_result["model_name"],
                "status": "Selected",
                "best_parameters": winning_result.get("best_parameters", {}),
                "cv_best_score": winning_result.get("cv_best_score"),
                "top_feature_importance": feature_importance,
            },
            "fine_tune_summary": fine_tune_summary,
            "agent_justification": strategy_block.get("agent_justification"),
            "strategy_block": strategy_block,
            "visual_chart_data": visual_chart_data,
            "openai_used": openai_used,
            "openai_error": openai_error,
        }

        session["model_arena"] = arena_payload
        session["trained_model"] = winning_result["model"]
        session["trained_model_name"] = winning_result["model_name"]
        session["trained_target_encoding"] = prep_report.get("target_encoding", {})
        session_store["trained_model"] = winning_result["model"]
        session_store["trained_model_name"] = winning_result["model_name"]
        session_store["trained_target_encoding"] = prep_report.get("target_encoding", {})

        return arena_payload
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Model arena execution failed: {exc}",
        ) from exc


class ChatRequest(BaseModel):
    question: str = Field(..., min_length=1, description="User question for the data.")


def get_active_pipeline_config(session: dict[str, Any]) -> dict[str, Any]:
    config = session.get("intent_config") or session.get("data_config") or {}
    target_column = (
        config.get("target_column_name")
        or config.get("recommended_target_column")
    )

    if not target_column:
        raise HTTPException(
            status_code=400,
            detail="No active target column was found. Run intent analysis first.",
        )

    return {
        "task_type": config.get("task_type", "Classification"),
        "target_column_name": target_column,
        "unnecessary_ids_to_drop": config.get("unnecessary_ids_to_drop", []),
        "business_context_department": config.get(
            "business_context_department",
            "General Business Operations",
        ),
    }


def generate_train_py(config: dict[str, Any]) -> str:
    target_column = json.dumps(config["target_column_name"])
    drop_columns = json.dumps(config.get("unnecessary_ids_to_drop", []))

    return f'''from __future__ import annotations

import joblib
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, classification_report, f1_score
from sklearn.model_selection import train_test_split


DATA_PATH = "data/input_dataset.csv"
MODEL_PATH = "datapilot_model.joblib"
TARGET_COLUMN = {target_column}
DROP_COLUMNS = {drop_columns}


def load_dataset(path: str) -> pd.DataFrame:
    dataframe = pd.read_csv(path)
    dataframe = dataframe.drop(columns=DROP_COLUMNS, errors="ignore")

    if TARGET_COLUMN not in dataframe.columns:
        raise ValueError(f"Target column {{TARGET_COLUMN}} was not found in dataset.")

    return dataframe


def prepare_training_matrix(dataframe: pd.DataFrame) -> tuple[pd.DataFrame, pd.Series]:
    working_frame = dataframe.dropna(subset=[TARGET_COLUMN]).copy()
    target = working_frame[TARGET_COLUMN]
    features = working_frame.drop(columns=[TARGET_COLUMN])

    numeric_columns = features.select_dtypes(include=["number"]).columns.tolist()
    categorical_columns = [
        column for column in features.columns if column not in numeric_columns
    ]

    if numeric_columns:
        features[numeric_columns] = features[numeric_columns].fillna(
            features[numeric_columns].median(numeric_only=True).fillna(0)
        )

    for column in categorical_columns:
        mode_values = features[column].dropna().mode()
        fill_value = mode_values.iloc[0] if not mode_values.empty else "Unknown"
        features[column] = features[column].fillna(fill_value).astype(str)

    encoded_features = pd.get_dummies(features, columns=categorical_columns)
    encoded_features = encoded_features.astype(float)
    encoded_target, class_names = pd.factorize(target)

    return encoded_features, pd.Series(encoded_target, name=TARGET_COLUMN), class_names


def train_model(features: pd.DataFrame, target: pd.Series) -> RandomForestClassifier:
    x_train, x_test, y_train, y_test = train_test_split(
        features,
        target,
        test_size=0.2,
        random_state=42,
        stratify=target if target.value_counts().min() > 1 else None,
    )

    model = RandomForestClassifier(
        n_estimators=300,
        max_depth=12,
        min_samples_leaf=2,
        class_weight="balanced",
        random_state=42,
        n_jobs=-1,
    )
    model.fit(x_train, y_train)
    predictions = model.predict(x_test)

    print("Accuracy:", round(accuracy_score(y_test, predictions), 4))
    print("F1 Score:", round(f1_score(y_test, predictions, average="weighted"), 4))
    print(classification_report(y_test, predictions))

    return model


def main() -> None:
    dataframe = load_dataset(DATA_PATH)
    features, target, class_names = prepare_training_matrix(dataframe)
    model = train_model(features, target)

    joblib.dump(
        {{
            "model": model,
            "feature_columns": features.columns.tolist(),
            "target_column": TARGET_COLUMN,
            "class_names": [str(class_name) for class_name in class_names],
            "drop_columns": DROP_COLUMNS,
        }},
        MODEL_PATH,
    )
    print(f"Exported trained DataPilot model to {{MODEL_PATH}}")


if __name__ == "__main__":
    main()
'''


def generate_api_py() -> str:
    return '''from __future__ import annotations

from typing import Any

import joblib
import pandas as pd
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field


MODEL_PATH = "datapilot_model.joblib"


class PredictionRequest(BaseModel):
    record: dict[str, Any] = Field(..., description="Single incoming record.")


class PredictionResponse(BaseModel):
    prediction: str
    confidence: float


app = FastAPI(
    title="DataPilot AI Production Predictor",
    version="1.0.0",
)

model_bundle = joblib.load(MODEL_PATH)
model = model_bundle["model"]
feature_columns = model_bundle["feature_columns"]
class_names = model_bundle["class_names"]
drop_columns = model_bundle.get("drop_columns", [])


def align_record_to_training_schema(record: dict[str, Any]) -> pd.DataFrame:
    frame = pd.DataFrame([record]).drop(columns=drop_columns, errors="ignore")
    frame = pd.get_dummies(frame)
    frame = frame.reindex(columns=feature_columns, fill_value=0)
    return frame.astype(float)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ready", "service": "datapilot-production-api"}


@app.post("/predict", response_model=PredictionResponse)
def predict(payload: PredictionRequest) -> PredictionResponse:
    try:
        features = align_record_to_training_schema(payload.record)
        prediction_index = int(model.predict(features)[0])

        if hasattr(model, "predict_proba"):
            confidence = float(model.predict_proba(features)[0][prediction_index])
        else:
            confidence = 1.0

        prediction_label = class_names[prediction_index]
        return PredictionResponse(
            prediction=str(prediction_label),
            confidence=round(confidence, 4),
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Prediction failed: {exc}") from exc
'''


def generate_requirements_txt() -> str:
    return "\n".join(
        [
            "fastapi",
            "uvicorn",
            "scikit-learn",
            "pandas",
            "joblib",
            "pydantic",
        ]
    )


def generate_readme_md(config: dict[str, Any]) -> str:
    target_column = config["target_column_name"]
    business_context = config["business_context_department"]

    return f'''# DataPilot AI Production Pipeline

This package contains a standalone model training script and production FastAPI
prediction service exported from DataPilot AI.

## Active configuration

- Target column: {target_column}
- Business context: {business_context}
- Model family: RandomForestClassifier

## Files

- `train.py`: trains the model and exports `datapilot_model.joblib`.
- `api.py`: serves real-time dictionary-based prediction requests.
- `requirements.txt`: installs the Python runtime dependencies.

## Local execution

1. Create a virtual environment.
2. Install dependencies:

   ```bash
   pip install -r requirements.txt
   ```

3. Place your training dataset at:

   ```text
   data/input_dataset.csv
   ```

4. Train and export the model:

   ```bash
   python train.py
   ```

5. Start the production inference API:

   ```bash
   uvicorn api:app --host 0.0.0.0 --port 8000
   ```

6. Open the prediction docs:

   ```text
   http://127.0.0.1:8000/docs
   ```
'''


def build_pipeline_export_files(session: dict[str, Any]) -> dict[str, str]:
    config = get_active_pipeline_config(session)

    return {
        "train.py": generate_train_py(config),
        "api.py": generate_api_py(),
        "requirements.txt": generate_requirements_txt(),
        "README.md": generate_readme_md(config),
    }


def get_cached_trained_features(session: dict[str, Any]) -> list[str]:
    trained_features = (
        session.get("trained_features_list")
        or session_store.get("trained_features_list")
        or []
    )

    return [str(column) for column in trained_features]


def decode_prediction_labels(
    predictions: np.ndarray,
    target_encoding: dict[str, Any],
) -> list[str]:
    code_to_label = target_encoding.get("code_to_label", {})

    return [
        str(code_to_label.get(str(int(prediction)), prediction))
        for prediction in predictions
    ]


def build_aligned_prediction_sample(
    dataframe: pd.DataFrame,
    config: dict[str, Any],
    trained_features_list: list[str],
) -> pd.DataFrame:
    target_column = config.get("target_column_name")
    ids_to_drop = [
        column
        for column in config.get("unnecessary_ids_to_drop", [])
        if column in dataframe.columns and column != target_column
    ]
    feature_source = dataframe.drop(columns=ids_to_drop, errors="ignore")

    if target_column in feature_source.columns:
        feature_source = feature_source.drop(columns=[target_column])

    encoded_features, _ = prepare_encoded_feature_matrix(feature_source)

    return align_features_to_training_schema(
        encoded_features,
        trained_features_list,
    )


def build_chat_prediction_context_unchecked(
    session_id: str,
    session: dict[str, Any],
    row_limit: int = 25,
) -> dict[str, Any]:
    trained_model = session.get("trained_model") or session_store.get("trained_model")
    trained_features_list = get_cached_trained_features(session)

    if trained_model is None or not trained_features_list:
        return {
            "available": False,
            "reason": "Model arena has not trained a model for this dataset yet.",
        }

    config = get_active_pipeline_config(session)
    dataframe = load_session_dataframe(session_id)
    aligned_features = build_aligned_prediction_sample(
        dataframe,
        config,
        trained_features_list,
    )

    if aligned_features.empty:
        return {
            "available": False,
            "reason": "No feature rows are available for chat prediction context.",
        }

    sample_features = aligned_features.head(row_limit)
    predictions = trained_model.predict(sample_features)
    target_encoding = (
        session.get("trained_target_encoding")
        or session_store.get("trained_target_encoding")
        or {}
    )
    prediction_labels = decode_prediction_labels(predictions, target_encoding)
    prediction_distribution = pd.Series(prediction_labels).value_counts().to_dict()
    confidence_summary: dict[str, Any] = {}

    if hasattr(trained_model, "predict_proba"):
        probabilities = trained_model.predict_proba(sample_features)
        max_probabilities = probabilities.max(axis=1)
        confidence_summary = {
            "average_confidence": round(float(np.mean(max_probabilities)), 4),
            "highest_confidence": round(float(np.max(max_probabilities)), 4),
            "lowest_confidence": round(float(np.min(max_probabilities)), 4),
        }

    return {
        "available": True,
        "sample_rows_evaluated": int(sample_features.shape[0]),
        "aligned_feature_count": int(sample_features.shape[1]),
        "trained_feature_count": len(trained_features_list),
        "prediction_distribution": {
            str(label): int(count)
            for label, count in prediction_distribution.items()
        },
        "confidence_summary": confidence_summary,
    }


def build_chat_prediction_context(
    session_id: str,
    session: dict[str, Any],
    row_limit: int = 25,
) -> dict[str, Any]:
    try:
        return build_chat_prediction_context_unchecked(
            session_id,
            session,
            row_limit,
        )
    except Exception as exc:
        return {
            "available": False,
            "reason": f"Prediction context could not be generated: {exc}",
        }


@app.get("/api/download-pipeline")
def download_pipeline(
    session_id: str | None = Query(default=None),
) -> StreamingResponse:
    try:
        resolved_session_id = resolve_session_id(session_id)
        session = session_store[resolved_session_id]
        file_buffers = build_pipeline_export_files(session)
        archive_stream = io.BytesIO()

        with zipfile.ZipFile(
            archive_stream,
            mode="w",
            compression=zipfile.ZIP_DEFLATED,
        ) as zip_archive:
            for file_name, file_content in file_buffers.items():
                zip_archive.writestr(file_name, file_content)

        archive_stream.seek(0)

        return StreamingResponse(
            archive_stream,
            media_type="application/zip",
            headers={
                "Content-Disposition": (
                    "attachment; filename=datapilot_production_pipeline.zip"
                )
            },
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Pipeline export failed: {exc}",
        ) from exc


def build_data_profile_context(session: dict[str, Any]) -> dict[str, Any]:
    metadata = session.get("metadata", {})
    model_arena = session.get("model_arena", {})
    leaderboard = model_arena.get("leaderboard", [])
    winning_model = model_arena.get("winning_model", {})
    feature_importance = winning_model.get("top_feature_importance") or (
        model_arena.get("visual_chart_data", {}).get("feature_importance", [])
    )
    strategy_block = model_arena.get("strategy_block", {})

    return {
        "rows": metadata.get("rows"),
        "columns": metadata.get("columns"),
        "missing_percentage": metadata.get("missing_percentage"),
        "readiness_score": metadata.get("readiness_score"),
        "feature_importance": feature_importance,
        "leaderboard": leaderboard,
        "winning_model": winning_model,
        "strategy_block": strategy_block,
    }


def build_fallback_chat_answer(question: str, profile_context: dict[str, Any]) -> str:
    rows = profile_context.get("rows") or "the uploaded"
    feature_importance = profile_context.get("feature_importance") or []
    leaderboard = profile_context.get("leaderboard") or []
    winning_model = profile_context.get("winning_model", {}).get(
        "model_blueprint",
        "the selected model",
    )
    top_feature = (
        feature_importance[0]["feature"]
        if feature_importance and isinstance(feature_importance[0], dict)
        else "the highest-ranked driver"
    )
    top_feature_weight = (
        feature_importance[0].get("percentage")
        if feature_importance and isinstance(feature_importance[0], dict)
        else None
    )
    top_model_score = (
        leaderboard[0].get("performance_score")
        if leaderboard and isinstance(leaderboard[0], dict)
        else None
    )
    weight_text = (
        f" at {top_feature_weight}% importance"
        if top_feature_weight is not None
        else ""
    )
    score_text = (
        f" with a {top_model_score}% performance score"
        if top_model_score is not None
        else ""
    )

    return (
        f"Based on {rows} rows, {top_feature}{weight_text} is the strongest "
        f"business signal. {winning_model} is the current predictive choice"
        f"{score_text}. The practical move is to focus leadership attention on "
        "the segments where that signal is strongest and act before risk rises."
    )


def call_openai_text(
    system_prompt: str,
    user_prompt: str,
    fallback_answer: str,
) -> tuple[str, bool, str | None]:
    try:
        client = openai.OpenAI()
        response = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.2,
            max_tokens=180,
        )
        content = response.choices[0].message.content or fallback_answer
        return content.strip(), True, None
    except Exception as exc:
        return fallback_answer, False, str(exc)


@app.post("/api/chat-with-data")
async def chat_with_data(
    chat_request: ChatRequest,
    session_id: str | None = Query(default=None),
) -> dict[str, Any]:
    try:
        resolved_session_id = resolve_session_id(session_id)
        session = session_store[resolved_session_id]
        profile_context = build_data_profile_context(session)
        profile_context["prediction_context"] = build_chat_prediction_context(
            resolved_session_id,
            session,
        )
        question = chat_request.question.strip()

        if not question:
            raise HTTPException(
                status_code=400,
                detail="Question must not be empty.",
            )

        fallback_answer = build_fallback_chat_answer(question, profile_context)
        system_prompt = (
            "You are DataPilot AI's Ask Your Data assistant. Answer as a concise "
            "corporate analytics advisor. Avoid technical jargon. Use the provided "
            "dataset profile only. Mention concrete business signals when useful, "
            "including row count, feature importance weights, winning model "
            "conclusions, and model metric conclusions. Keep the answer brief and "
            "high value."
        )
        user_payload = json.dumps(
            {
                "question": question,
                "data_profile_context": profile_context,
            },
            ensure_ascii=False,
        )
        answer, openai_used, openai_error = call_openai_text(
            system_prompt,
            user_payload,
            fallback_answer,
        )

        chat_history = session.setdefault("chat_history", [])
        chat_history.append(
            {
                "question": question,
                "answer": answer,
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
        )

        return {
            "session_id": resolved_session_id,
            "question": question,
            "answer": answer,
            "profile_context": profile_context,
            "openai_used": openai_used,
            "openai_error": openai_error,
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Chat with data failed: {exc}",
        ) from exc


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
