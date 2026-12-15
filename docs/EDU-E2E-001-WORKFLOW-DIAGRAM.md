# EDU-E2E-001: Academic Lifecycle, Current State

Green works (API and screen). Amber works partly or through the API only. Red is missing or broken.

```mermaid
flowchart TD
  P[Admin: accounts, tutor approval, course] --> T[Admin assigns tutor to course]
  T --> E[Students enrol]
  E --> R[Parents linked and permitted]

  E --> CI[Individual class]
  E --> CG[Group or small-group class]
  CI --> RS[Reschedule, cancel, complete]
  CI --> AT[Record attendance]
  CG --> AT

  E --> AC[Tutor creates assignment]
  AC --> SU[Student submits text]
  SU --> AF[Attach files]
  SU --> GR[Tutor grades]
  GR --> RB[Rubric]
  GR --> RT[Return and resubmit]

  E --> XC[Tutor creates exam]
  XC --> XT[Student sits timed exam]
  XT --> XM[Tutor marks written answers]
  XM --> XR[Release result]

  GR --> IR[Individual reports]
  XR --> IR
  AT --> IR
  IR --> GP[Group report]
  IR --> PV[Parent views results and progress]
  R --> PV

  classDef ok fill:#d1fae5,stroke:#047857,color:#064e3b
  classDef part fill:#fef3c7,stroke:#b45309,color:#78350f
  classDef no fill:#fee2e2,stroke:#b91c1c,color:#7f1d1d
  class T,E,CI,RS,XT,RT ok
  class P,R,SU,GR,AC,XC,XM,XR,IR,GP,PV part
  class CG,AT,AF,RB no
```

## Why each amber step is only partly working

| Step | Reason |
|---|---|
| Accounts | Invitations are not delivered (no email provider) |
| Parent link | No screen for a student to share results, assignments or attendance |
| Submit | Withdrawn students can still submit; double-click can duplicate |
| Grade | One mark only; a draft cannot be released; a release cannot be corrected |
| Create assignment, create exam, mark exam | No tutor screen |
| Release result | Allowed while the exam is in progress or unmarked |
| Individual and group reports | Live figures only; no attendance, snapshot or tutor report screen |
| Parent view | Assignment marks visible when permitted; exam results, attendance and progress are not connected |

## Target flow for group classes

```mermaid
sequenceDiagram
  participant T as Tutor
  participant API
  participant DB
  participant S as Students A-D
  T->>API: Create one class with four student IDs
  API->>API: Check tutor and every student on the course
  API->>DB: One class, five participant rows, one event
  API->>S: One notice each
  T->>API: Mark attendance per student, after the start
  API->>DB: One attendance row per student, with history
  S->>API: Open the class
  API-->>S: Own participation only, no classmates' records
```
