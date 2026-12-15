# UI Mockup Specification — Course Lifecycle Diagram (`EDU-COURSE-001`)

## Visual State Machine

```mermaid
stateDiagram-v2
    [*] --> DRAFT: Tutor creates course / draft version
    DRAFT --> AI_REVIEW: Tutor runs AI Quality Review (optional)
    AI_REVIEW --> DRAFT: AI returns advisory suggestions
    DRAFT --> SUBMITTED: Tutor submits for Admin approval
    AI_REVIEW --> SUBMITTED: Tutor confirms & submits

    SUBMITTED --> CHANGES_REQUESTED: Admin requests corrections (feedback required)
    SUBMITTED --> APPROVED: Admin approves course
    SUBMITTED --> REJECTED: Admin rejects submission (reason required)

    CHANGES_REQUESTED --> DRAFT: Tutor edits draft
    CHANGES_REQUESTED --> SUBMITTED: Tutor resubmits after fixes

    APPROVED --> PUBLISHED: Admin explicitly publishes (separate action)
    PUBLISHED --> ARCHIVED: Admin archives / unpublishes
    ARCHIVED --> APPROVED: Admin restores (or creates new draft)
```

## Key Invariants Shown in UI

1. **Student Discovery Visibility:** Only `PUBLISHED` courses appear in `/courses`, `/student/explore`, and `POST /api/v1/enrolments/courses`.
2. **Approval ≠ Publication:** `APPROVED` is an internal review milestone; `PUBLISHED` requires a separate explicit Admin action.
3. **Self-Approval Blocked:** Backend rejects approval if `submittedBy === reviewerUserId`.
4. **Published Immutability:** Editing a `PUBLISHED` course clones a new `DRAFT` `CourseVersion` so enrolled students keep uninterrupted access to the published version.
