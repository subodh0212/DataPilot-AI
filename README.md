# DataPilot AI

DataPilot AI is a full-stack machine learning dashboard that lets a user upload a dataset, describe a business objective, run an automated model arena, review strategic analytics, chat with the dataset, and export production-ready pipeline code.

## Tech Stack

- Frontend: Next.js App Router, React, TypeScript, Tailwind CSS
- Backend: FastAPI, pandas, scikit-learn, OpenAI API
- ML: dynamic profiling, target detection, categorical encoding, model benchmarking, optional randomized hyperparameter tuning

## Features

- Light and dark dashboard shell with synchronized workflow navigation
- CSV, XLS, and XLSX dataset upload
- Automated dataset profiling and readiness scoring
- Natural-language intent parsing for target selection and business context
- Dynamic feature encoding using uploaded dataset columns
- Model arena with Random Forest, Gradient Boosting, Logistic Regression, and fallback diagnostics
- Strategic analytics panels with feature importance and class distribution
- Ask Your Data chatbot connected to backend model context
- Production code zip export with train and FastAPI inference templates

## Project Structure

```text
app/                    Next.js app router entry files
components/             Dashboard UI components
context/                Theme and workflow state providers
lib/datapilotApi.ts     Frontend API client for FastAPI
main.py                 FastAPI backend and ML pipeline
```

## Prerequisites

- Node.js 18 or newer
- pnpm, npm, or another Node package manager
- Python 3.10 or newer

## Frontend Setup

Install dependencies:

```bash
pnpm install
```

Run the frontend:

```bash
pnpm dev
```

Frontend URL:

```text
http://127.0.0.1:3000
```

## Backend Setup

Create and activate a Python virtual environment, then install dependencies:

```bash
pip install fastapi uvicorn pandas numpy openai scikit-learn python-multipart
```

Run the backend:

```bash
uvicorn main:app --host 127.0.0.1 --port 8000
```

Backend health check:

```text
http://127.0.0.1:8000/api/health
```

## OpenAI Configuration

The backend can call OpenAI for intent parsing, strategy generation, and chat answers. Set your API key before running the backend:

```bash
set OPENAI_API_KEY=your_api_key_here
```

If the key is not configured, the backend uses deterministic fallback responses where supported.

## Frontend and Backend Connection

The frontend API client defaults to:

```text
http://127.0.0.1:8000
```

To override it, set:

```bash
NEXT_PUBLIC_DATAPILOT_API_URL=http://127.0.0.1:8000
```

## Main API Endpoints

- `GET /api/health`
- `POST /api/profile-dataset`
- `POST /api/analyze-intent`
- `POST /api/run-model-arena`
- `POST /api/chat-with-data`
- `GET /api/download-pipeline`

## Typical Workflow

1. Start the FastAPI backend on port `8000`.
2. Start the Next.js frontend on port `3000`.
3. Open `http://127.0.0.1:3000`.
4. Enter a business objective.
5. Upload a dataset or load the sample attrition dataset.
6. Run the model arena.
7. Review analytics, chat with the data, and export production code.

## Dataset Notes

For best results, upload a dataset that has:

- A clear target/outcome column such as `Attrition`, `Churn`, `Fraud`, `Target`, or `Revenue`
- At least two populated target classes for classification
- Feature columns beyond pure identifiers
- Enough rows for meaningful evaluation

If a dataset cannot support supervised ML, DataPilot AI returns a diagnostic result explaining what needs to be fixed instead of leaving the model arena blank.

## Build

Run a production frontend build:

```bash
pnpm build
```

Run a Python syntax check:

```bash
python -m py_compile main.py
```
