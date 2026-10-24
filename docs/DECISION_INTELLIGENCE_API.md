# CampusPulseAI Decision Intelligence API

The decision-intelligence API is part of the existing Express service, mounted at `/api/risk-intelligence`. It reuses the current Student, AcademicRecord, Attendance, LMSActivity, Engagement, Placement, SkillAssessment, RiskAssessment, StudyProgress, Feedback, and Intervention models.

## Authentication and access

Send `Authorization: Bearer <token>` for every endpoint. Admins can view institutional student insights and cohort aggregates. Faculty and mentors receive only active students assigned to their account; the server filters student records before reading their academic and intervention data. Students cannot access these staff endpoints. Intervention mutations and dated assessments repeat the student assignment check.

Use HTTPS and institutional identity in deployed environments. Demo mode uses synthetic data, in-memory storage, and temporary authentication secrets; it is not suitable for operational student decisions. Existing records with unknown synthetic-data provenance must be reviewed before use.

## Endpoints

### `GET /api/risk-intelligence`

Returns rule-based assessments for the caller's authorized scope.

```json
{
  "view": "admin",
  "dataSource": "institutional",
  "persistence": "persistent",
  "assessments": [
    {
      "student": { "studentId": "STU1001", "name": "Student", "department": "CSE", "year": 2, "successScore": 71 },
      "riskScore": 42.5,
      "riskLevel": "Moderate",
      "riskCategory": "Moderate",
      "metrics": { "academic": 58, "attendance": 69, "placementReadiness": 54, "subjectWarnings": [] },
      "failureProximity": {
        "status": "Near screening pass mark",
        "urgent": false,
        "belowPassMarkSubjects": [],
        "screeningPassMark": { "passMark": 40, "source": "STUDENT_PASS_MARK_PERCENT" }
      },
      "possibleOutcomes": ["Academic difficulty in one or more subjects"],
      "reasons": ["Academic performance is 58%."],
      "protectiveFactors": [],
      "prediction": {
        "method": "transparent-rules",
        "horizonDays": 30,
        "signalCoverage": { "available": 5, "total": 8 },
        "historicalAssessments": 1,
        "available": false,
        "explanation": "Rule-based screening is not a probability or a validated model."
      },
      "recommendations": [],
      "interventions": [],
      "history": [],
      "dataCoverage": { "availableCategories": 5, "totalCategories": 8, "missingCategories": [] }
    }
  ],
  "summary": {
    "assessedStudents": 1,
    "riskDistribution": [],
    "departments": [],
    "years": [],
    "categoryAverages": {}
  }
}
```

`dataSource` is `institutional`, `synthetic-demo`, or `unverified`. `persistence` is `persistent` or `session-only`. `summary` is available only to Admin. Student-level risk categories are Low (0–30), Moderate (31–60), and High (61–100); a missing score is Unavailable. Subject screening uses `STUDENT_PASS_MARK_PERCENT`, defaulting to a provisional 40% when unset. Pass-mark screening compares percentage scores or raw internal marks with a recorded maximum only.

No prediction-confidence value is returned: the baseline has not been trained, calibrated, or validated against held-out historical outcomes. Historical score projections are only exposed after dated assessments exist. Reasons are observations from recorded signals; possible outcomes are conditional screening scenarios, not guaranteed events.

### `POST /api/risk-intelligence/assessments/:studentId`

Records or updates the caller's daily dated risk snapshot. No request body is required. Returns `201` and `{ "assessment": { ... } }`. Returns `404` when the student is outside the caller's access scope and `422` when no score can be calculated.

### `POST /api/risk-intelligence/:studentId/interventions`

Creates a follow-up plan for an authorized student.

```json
{
  "riskType": "academic",
  "priority": "HIGH",
  "recommendation": "Schedule focused revision with the course instructor.",
  "dueDate": "2026-11-02",
  "successIndicator": "Complete the topic practice test and review its result."
}
```

Supported `riskType` values: `academic`, `assignments`, `attendance`, `learning`, `engagement`, `administrative`, `placement`, `general`. Priority must be `LOW`, `MEDIUM`, or `HIGH`. The action is limited to 500 characters; the measurable success indicator to 300 characters. Target date must be today or later. The server sets the action owner from the authenticated staff account and captures the pre-intervention indicator. Admin may optionally provide a 1–120-character `assignedFaculty`.

Returns `201` with `{ "intervention": { ... } }`, `400` for invalid input, or `404` outside the caller's access scope.

### `PATCH /api/risk-intelligence/interventions/:id`

Updates an authorized intervention. Accepted fields: `status` (`Open`, `In Progress`, `Completed`, `Escalated`), `actionTaken`, `studentResponse`, `followUpDate`, `outcomeRiskScore` (0–100), `outcome`, and `outcomeAssessment` (`Not Yet Reviewed`, `Improved`, `No Change`, `Needs More Support`). A human-reviewed outcome requires both a recorded before score and a new after score. Updates record `lastFollowUpAt` and `followedUpBy`; outcome review additionally records `outcomeReviewedAt` and `outcomeReviewedBy`. Response: `{ "intervention": { ... } }`. The UI presents `Open` as “Pending” while retaining the existing database enum.

## Shared response codes

- `400`: invalid field or request.
- `401` / `403`: missing or invalid authentication / role.
- `404`: student or intervention does not exist in the caller's allowed scope.
- `422`: insufficient recorded data for a dated assessment.
- `5xx`: unexpected service or persistence error; errors go through the existing Express error handler.

## Model and evaluation boundary

The baseline is deterministic, explainable screening; it does not learn from intervention outcomes. Evidence coverage counts available signal categories and is not confidence. To add a trained model, first define institution-approved outcome labels and prediction horizons, assemble enough permissioned longitudinal records, exclude post-outcome leakage, and evaluate with time-based holdout, class-aware metrics, calibration, subgroup checks, and documented model versioning. Do not present model confidence until that evaluation exists.
