import logging
from pathlib import Path
from typing import Literal

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("credit_risk_api")

MODEL_PATH = Path(__file__).resolve().parent / "credit_risk_model.pkl"

NUMERICAL_FEATURES = [
    "person_age",
    "person_income",
    "person_emp_length",
    "loan_amnt",
    "loan_int_rate",
    "loan_percent_income",
    "cb_person_cred_hist_length",
]

CATEGORICAL_FEATURES = [
    "person_home_ownership",
    "loan_intent",
    "loan_grade",
    "cb_person_default_on_file",
]

ALL_FEATURES = [
    "person_age",
    "person_income",
    "person_home_ownership",
    "person_emp_length",
    "loan_intent",
    "loan_grade",
    "loan_amnt",
    "loan_int_rate",
    "loan_percent_income",
    "cb_person_default_on_file",
    "cb_person_cred_hist_length",
]

CATEGORY_OPTIONS = {
    "person_home_ownership": ["MORTGAGE", "OTHER", "OWN", "RENT"],
    "loan_intent": [
        "DEBTCONSOLIDATION",
        "EDUCATION",
        "HOMEIMPROVEMENT",
        "MEDICAL",
        "PERSONAL",
        "VENTURE",
    ],
    "loan_grade": ["A", "B", "C", "D", "E", "F", "G"],
    "cb_person_default_on_file": ["N", "Y"],
}

app = FastAPI(
    title="AegisCredit AI — Credit Risk Prediction API",
    version="1.0.0",
    description="Inference API powered by a calibrated XGBoost credit risk pipeline.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

model = None


@app.on_event("startup")
def load_model() -> None:
    global model
    try:
        if not MODEL_PATH.exists():
            raise FileNotFoundError(f"Model file not found at {MODEL_PATH}")
        loaded = joblib.load(MODEL_PATH)
        if not hasattr(loaded, "predict_proba") or not hasattr(loaded, "predict"):
            raise TypeError("Loaded artifact does not implement predict_proba and predict.")
        model = loaded
        logger.info("Calibrated XGBoost pipeline loaded successfully from %s", MODEL_PATH)
    except Exception as exc:
        model = None
        logger.error("Failed to load model on startup: %s", exc)


class CreditRiskInput(BaseModel):
    person_age: float = Field(..., ge=18, le=120, description="Applicant age in years")
    person_income: float = Field(..., gt=0, le=100_000_000, description="Annual income")
    person_home_ownership: Literal["MORTGAGE", "OTHER", "OWN", "RENT"]
    person_emp_length: float = Field(..., ge=0, le=80, description="Employment length in years")
    loan_intent: Literal[
        "DEBTCONSOLIDATION",
        "EDUCATION",
        "HOMEIMPROVEMENT",
        "MEDICAL",
        "PERSONAL",
        "VENTURE",
    ]
    loan_grade: Literal["A", "B", "C", "D", "E", "F", "G"]
    loan_amnt: float = Field(..., gt=0, le=10_000_000, description="Requested loan amount")
    loan_int_rate: float = Field(..., ge=0, le=100, description="Loan interest rate (%)")
    loan_percent_income: float = Field(
        ..., ge=0, le=5, description="Loan amount as a percentage/ratio of income (e.g., 0.25 for 25%)"
    )
    cb_person_default_on_file: Literal["N", "Y"]
    cb_person_cred_hist_length: float = Field(
        ..., ge=0, le=100, description="Credit bureau history length in years"
    )


class CreditRiskResponse(BaseModel):
    prediction: int
    risk_level: str
    default_probability: float
    non_default_probability: float


@app.get("/api/health")
def health_check() -> dict:
    return {
        "status": "ok" if model is not None else "degraded",
        "model_loaded": model is not None,
        "model_file": MODEL_PATH.name,
    }


@app.get("/api/model-info")
def get_model_info() -> dict:
    return {
        "model_name": "CalibratedClassifierCV (Sigmoid) + XGBoost Pipeline",
        "model_loaded": model is not None,
        "class_mapping": {
            "0": "Non-Default (Low Risk)",
            "1": "Loan Default (High Risk)",
        },
        "expected_features": {
            "numerical": NUMERICAL_FEATURES,
            "categorical": CATEGORICAL_FEATURES,
            "ordered_columns": ALL_FEATURES,
        },
        "categories": CATEGORY_OPTIONS,
    }


@app.post("/api/predict", response_model=CreditRiskResponse)
def predict_credit_risk(payload: CreditRiskInput) -> CreditRiskResponse:
    if model is None:
        raise HTTPException(
            status_code=503,
            detail="Credit risk model is not loaded. Verify credit_risk_model.pkl exists and is valid.",
        )

    try:
        input_row = {col: getattr(payload, col) for col in ALL_FEATURES}
        df = pd.DataFrame([input_row], columns=ALL_FEATURES)

        probabilities = model.predict_proba(df)
        classes = list(getattr(model, "classes_", [0, 1]))

        default_idx = classes.index(1) if 1 in classes else 1
        non_default_idx = classes.index(0) if 0 in classes else 0

        default_prob = float(np.clip(probabilities[0][default_idx], 0.0, 1.0))
        non_default_prob = float(np.clip(probabilities[0][non_default_idx], 0.0, 1.0))

        # Normalize in case calibrated probabilities have minor floating-point drift
        prob_sum = default_prob + non_default_prob
        if prob_sum > 0:
            default_prob = round(default_prob / prob_sum, 6)
            non_default_prob = round(non_default_prob / prob_sum, 6)

        pred_class = int(model.predict(df)[0])
        risk_level = "High Risk" if pred_class == 1 else "Low Risk"

        return CreditRiskResponse(
            prediction=pred_class,
            risk_level=risk_level,
            default_probability=round(default_prob, 4),
            non_default_probability=round(non_default_prob, 4),
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Prediction error: %s", exc)
        raise HTTPException(status_code=500, detail=f"Inference failed: {str(exc)}") from exc