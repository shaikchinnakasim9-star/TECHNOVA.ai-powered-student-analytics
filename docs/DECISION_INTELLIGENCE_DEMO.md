# Judge demo: Predictive Decision Intelligence

## Setup

1. Configure `STUDENT_PASS_MARK_PERCENT` to the institution's official percentage pass mark. The default 40% is provisional.
2. Start MongoDB and the API for persistent demo records, or start the API without a configured MongoDB URI to use temporary synthetic data.
3. Start the Vite client. Demo credentials are listed on the login page.
4. Sign in as Admin and open **Predictive Success** from the sidebar.
5. In-memory demo data is randomized at startup; do not present it as real or validated institutional results.

## Three-minute walkthrough

1. **Population overview:** Explain the Low/Moderate/High support-indicator distribution, branch/year aggregates, and under-served count. Say that these are deterministic support rules, not a validated model.
2. **Select a student or segment:** Search by student ID or name; filter by branch, year, risk category, trend, or support need. Open the linked student profile when more authorized detail is needed.
3. **Explain what may happen next:** Point to the 30-day conditional outlook and its data-backed reasons. Show subject-level marks near/below the configured screening threshold, attendance and assignment indicators, positive protective factors, missing signals, and dated trend history. Explicitly distinguish observed measurements from hypothetical outcomes.
4. **Recommend what to do now:** Choose a prioritized action. Review its suggested owner, deadline, and measurable success indicator, then create the intervention plan. The system records the signed-in staff member as owner.
5. **Track progress:** Reopen the intervention, set it In Progress or Completed, record a follow-up score and student response, and enter a human-reviewed outcome. Explain that before/after changes are observational and do not prove the intervention caused improvement.
6. **Demonstrate reassessment:** Save a dated assessment. A first assessment is a baseline; later dated observations can support cautious rule-based trend extrapolation. No statistical confidence or failure probability is shown.
7. **Executive decision brief:** Summarize the priority students/groups, a clearly hypothetical “signals remain unresolved” scenario, the recommended support actions, and measurable monitoring goals.

## What is implemented vs. simulated

**Implemented:** React dashboard; authenticated Express APIs; role-scoped Admin versus assigned Faculty/Mentor data; explainable rule-based signals; screening pass-mark configuration; dated risk assessments; branch/year summaries; intervention creation and follow-up; before/after recording; existing MongoDB persistence.

**Simulated:** Demo-mode student records and in-memory changes when MongoDB is not configured. These examples demonstrate workflow only and are not evidence about real students.

**Not claimed / future work:** A trained or validated machine-learning model, calibrated probabilities, automatic prediction of actual failure, causal intervention effectiveness, institution-wide tenant isolation, and live integrations with external LMS or placement systems. Historical outcome collection and temporal model evaluation are required before any of these prediction claims are made.
