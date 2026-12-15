# EDU-COURSE-005 – API verification

Method: `services/api/src/modules/learning-content/tests/course-content.db.spec.ts`, real NestJS `AppModule` + supertest over HTTP against a throwaway embedded PostgreSQL (35 migrations, 261 tables). Synthetic accounts only.

Result: **29/29 tests pass; 178 logged checks, 177 PASS, 1 FAIL** (storage, a true limitation – see below). Evidence: `docs/evidence/EDU-COURSE-005/http-results.json`.

Covered:
1. Dashboard data: own courses only; status, counts, dates, subject, completion.
2. Modules: create/edit/list/reorder/delete, contiguous sequence, insert at occupied position.
3. Lessons: all lesson types, content blocks (valid → 201; invalid type → 400; duplicate block position → 400), reorder, objectives, preview flag, failed update keeps old content.
4. Materials: external-link resources created and attached; upload initiate validation (exe, wrong MIME, oversize refused); students refused.
5. Ownership and roles: other tutor, students and anonymous refused on every content route; cross-course module/lesson/version ids refused.
6. Published safety: published version edits 409; draft clone; second open draft 409; submit-review → approve → publish; old version archived; students see v2 only after publish.
7. Student access: enrolled sees outline/lesson/resources; tutor-only materials hidden; non-enrolled refused; progress rows survive draft deletion; students cannot write content.

The one FAIL row, "upload URL points at a real storage service": initiate returns the placeholder host `https://storage.private.edu-platform.internal`. Left failing on purpose; it is the evidence for the upload blocker.
