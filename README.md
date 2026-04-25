# AutoBias: ML Observability & Remediation Platform

**AutoBias: ML Observability & Remediation Platform**
**Tech stack:** Python, FastAPI, PostgreSQL, SQLAlchemy, pandas, scikit-learn, IBM AIF360, PyTorch, SHAP, Google Gemini 2.5, React, Vite, Recharts
- Built a full-stack ML auditing pipeline that programmatically detects protected attributes and evaluates algorithmic bias using 3+ mathematical global metrics (Statistical Parity, Disparate Impact, Equal Opportunity) aligned with the EEOC 80% Rule.
- Engineered an interactive React dashboard featuring a Counterfactual Lab—capable of rendering 400+ SHAP scatter points for local feature explainability—enabling users to manipulate demographics and observe real-time prediction flip-rates.
- Deployed dynamic auto-mitigation via AIF360 Reweighing to seamlessly re-train biased models, and integrated Google Gemini 2.5 Flash to synthesize complex statistical boundaries into 3-paragraph executive HR reports.

---

## 1. High-Level System Overview
AutoBias is a full-stack Machine Learning auditing and mitigation platform engineered to identify, explain, and automatically heal algorithmic biases within trained models. Built primarily for Data Scientists and Compliance Officers, the platform utilizes advanced mathematical libraries (IBM AIF360, SHAP, PyTorch) and LLM-assisted reporting (Google GenAI) to deliver a seamless fairness observation sequence.

**Core Capabilities:**
- **Auto-Discovery:** Programmatically detects sensitive/protected attributes (e.g., race, age, sex) directly from standard dataset headers via semantic profiling and statistical bounding.
- **Global Fairness Metrics:** Calculates mathematically rigorous metrics (Disparate Impact, Statistical Parity, Equal Opportunity Difference) across single and multiple intersectional demographics.
- **Local Explainability (SHAP):** Unpacks black-box models using SHAP (SHapley Additive exPlanations) to identify the precise feature attributions driving a specific individual's prediction.
- **The Counterfactual Lab:** Provides a sandboxed environment to manipulate an individual's demographic traits natively in the browser and observe changes to the model's live prediction scalar (e.g., "Would this person have been hired if they were male?").
- **Dynamic Auto-Mitigation:**
  - **AIF360 Reweighing:** Converts dataset weights to offset historical biases and seamlessly re-trains `classic` Scikit-Learn structures.
- **State Persistence:** Preserves active evaluations and session metadata snapshots securely mapped to PostgreSQL databases via SQLAlchemy ORM, ensuring state retention across web visits.
- **Automated Data Storytelling:** Summarizes raw statistical boundaries into simple, human-readable 3-paragraph executive statements utilizing Google Gemini 2.5 Flash.

**Core Technologies:**
- **Backend:** Python (3.9+), FastAPI, SQLAlchemy (PostgreSQL), Pandas, scikit-learn, AIF360, PyTorch, SHAP, Google GenAI SDK.
- **Frontend:** React, Vite, Framer Motion (for animations), Recharts (for SVG rendering), Lucide-React, PapaParse.
- **Aesthetics:** 100% Custom Vanilla CSS token architecture built around Glassmorphism and Dark Mode. 

---

## 2. Directory Structure & File Map

```text
AutoBias/
├── backend/                  # FastAPI Application serving the Auditing & Mitigation Engine
│   ├── main.py               # Core REST API router housing the `/analyze`, `/mitigate`, and `/predict-counterfactual` endpoints.
│   ├── schemas.py            # Pydantic data contracts binding Frontend HTTP requests to Backend types ensuring schema compliance.
│   ├── models.py             # SQLAlchemy ORM declarations mapping Python Objects to the PostgreSQL Evaluation schema.
│   ├── auto_discovery.py     # Contains heuristic dictionaries and Mutual Information statistics to detect protected demographics without human input.
│   ├── fairness_metrics.py   # Wraps AIF360 equations to execute group-level metrics (DI, SPD).
│   ├── mitigation.py         # The classical remediation engine executing AIF360's Reweighing.
│   ├── root_cause.py         # The proxy detection engine. Computes Pearson Correlation against demographic metrics to alert if a variable is acting as a proxy.
│   ├── counterfactual.py     # Measures aggregate model fragility by deep-copying a dataframe, flipping all demographics explicitly, and tracking the flip-rate percentage.
│   ├── suggestions.py        # Maps static, heuristic-based textual advice payloads triggered when computed fairness boundaries exceed threshold minimums.
│   ├── llm_client.py         # Securely contacts the Google Gemini HTTP pipeline to construct strict 3-paragraph HR summaries using prompt engineering.
│   ├── model_wrapper.py      # Standardizer matrix determining `model_type` routing (Neural Network vs Classic) and output scaling rules.
│   └── requirements.txt      # Python dependencies encompassing `aif360`, `pytorch`, `fastapi`, and database driver toolchains.
│
└── frontend/                 # Interactive React/Vite Multi-Step Wizard
    ├── package.json          # Node dependencies orchestrating building (`recharts`, `framer-motion`, `lucide-react`, `papaparse`).
    └── src/
        ├── main.jsx          # React DOM mounting initialization entrypoint.
        ├── App.jsx           # Master Orchestrator component routing logical layout.
        ├── App.css           # Structural CSS grid definitions binding spacing logic.
        ├── index.css         # Global aesthetics definition point. Assigns Dark Mode hex tokens, radial gradient styling, and the `.glass-panel` definitions.
        └── components/
            └── Wizard/       # The active architectural UI components (sequential path)
                ├── UploadStep.jsx         # Step 1: Implements Drag-and-drop file inputs and configures the Target/Label analysis mappings.
                ├── DiscoveryStep.jsx      # Step 2: Renders auto-discovered variables alongside the Google Gemini Narrative in a visual container.
                ├── GlobalMetricsStep.jsx  # Step 3: Graphical readout of Disparate Impact and Statistical differences via conditionally colored text vectors.
                ├── LocalExplorerStep.jsx  # Step 4: Contains the `Recharts` interactive bee-swarm scatterplot translating complex mathematical SHAP boundaries.
                ├── SidePanel.jsx          # Sub-Drawer inside Step 4. Unveils individual attributions and invokes Counterfactual prediction flips.
                └── MitigationStep.jsx     # Step 5: Invokes automated dataset Reweighing and dynamic model cloning via AIF360 structures.
```

---

## 3. Backend Architecture (FastAPI)

The entire server isolates execution processing layers while explicitly linking user states to PostgreSQL tables.

### Core Pipelines
1. **`POST /api/analyze`**: 
   - Receives `UploadFile` (Pickled model and CSV dataframe).
   - Maps inputs via `ModelWrapper`. Reads constraints structurally based on binary classification, multiclass, or regression properties.
   - Converts dataframe into an AIF360 compatible `StandardDataset`.
   - Executes SHAP Explainer boundaries to trim multi-dimensional matrices explicitly for individual visualization maps.

2. **`POST /api/mitigate`**:
   - Analyzes wrapper object format structure. 
   - Relays validated `.pkl` models to `mitigation.apply_reweighing_and_retrain()`.
   - Base64 encodes the repaired object directly into the JSON response loop for frontend local download.

3. **`POST /api/predict-counterfactual`**:
   - Takes a singular JSON `row_data` object passed down from the frontend representing a single individual's traits, structurally forcing immediate inversion evaluations natively.

### Mathematical Definitions
- **Statistical Parity Difference (SPD):** Measures if the favorable prediction rate is independent of the protected class. *Formula:* `Pr(Y^=1 | D=unprivileged) - Pr(Y^=1 | D=privileged)`. Ideal is `0.0`.
- **Disparate Impact (DI):** Maps the ratio of favorable outcomes utilizing the EEOC 80% Rule logic. *Formula:* `Pr(Y^=1 | D=unprivileged) / Pr(Y^=1 | D=privileged)`. Ideal is `1.0`.
- **Equal Opportunity Difference (EOD):** Evaluates if the True Positive Rate behaves identically across groupings. *Formula:* `TPR_unprivileged - TPR_privileged`. Ideal is `0.0`.


---

## 4. Data Contracts & API Schemas (`schemas.py`)

**`AnalyzeResponse` (Returned from `/api/analyze`)**
```json
{
  "metrics": {
    "statistical_parity_difference": -0.21,
    "disparate_impact": 0.76,
    "equal_opportunity_difference": -0.15
  },

  "model_type": "neural_network",
  "task_type": "binary",
  "counterfactual_flip_rate": 0.045,
  "top_features": [
    { "feature": "income", "importance": 0.45, "corr_with_sensitive": 0.02 }
  ]
}
```

---

## 5. Frontend Architecture (React/Vite)

**State Tracking & React Layouting:**
- Data ingestion is encapsulated utilizing standard React Context passing blocks.
- The Upload UI logic intelligently renders based on Wizard context schemas guiding the user through detection states.

**The Local Explorer Functionality (`LocalExplorerStep.jsx`)**
- Upon unlocking the Local Explorer Step, the system utilizes `PapaParse` to actively consume, decrypt, and parse the raw `sessionData.file` natively in browser Javascript memory.
- To prevent browser DOM failure when scaling scatter dots against massive parameter lengths, a strict `.slice(0, 400)` filter bound natively caps maximum DOM representation size.

---

## 6. Local Setup & Run Instructions

### Prerequisites
- **Node.js & npm** (Frontend)
- **Python 3.9+** (Backend Engine)
- **PostgreSQL** (Database Persistence)

### Step 1: Set Up the Database
Execute this in your PSQL terminal:
```sql
CREATE ROLE postgres WITH LOGIN SUPERUSER PASSWORD 'aangir_14';
CREATE DATABASE autobias OWNER postgres;
```

### Step 2: Backend Setup 
```bash
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env  # Map your DB details and Google API key
uvicorn main:app --reload --port 8000
```
*The backend will automatically map tables and initiate SQL hooks upon load execution completion.*

### Step 3: Frontend Boot 
Open a separate shell.
```bash
cd frontend
npm install
npm run dev
```

---

## 7. Known Limitations & Constraints

Due to the fundamental mathematical frameworks wrapping AIF360 and PyTorch integrations:
1. **Target Dependency Limitations:** Classical AIF360 components rigidly fail if forced to digest continuous integers. Regression bounds are evaluated natively without secondary categorical masking variables.

2. **Data Privacy Bounds (LLM Integration):** Standard metric statistical derivations are securely relayed onto the public Google Gemini Network for analysis reporting. **Do not** utilize the proxy storytelling framework to track heavily restricted PII variables directly on remote execution states.
