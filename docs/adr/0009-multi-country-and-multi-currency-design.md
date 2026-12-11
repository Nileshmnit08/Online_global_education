# ADR-0009: Multi-Country and Multi-Currency Design

- **Status:** Proposed
- **Date:** 2026-12-09
- **Sprint:** EDU-002

## Context
EDU-001 mandates zero hardcoded countries, curricula, grades, or subjects, with initial launch in India and architectural readiness for USA, UK, Canada, Australia, and other markets.

## Decision
1. Drive country behavior (supported curricula, digital consent age, tax rules, currency, timezone, payment gateway) from database-backed `country_configs`.
2. Implement a **Dual-Vertical Academic Taxonomy** (`SCHOOL` and `PROFESSIONAL`) with configurable hierarchy labels, **Global Concept** mappings, and **Academic Versioning**.
3. Store all monetary amounts in **integer minor units** (e.g., paise/cents) paired with ISO 4217 currency codes, and timestamps in UTC with user/country timezone rendering.

## Consequences
- **Positive:** Expanding to a new country or professional domain is a configuration and content operation rather than a code release.
- **Negative:** Requires strict discipline in UI/API localization and avoiding floating-point arithmetic for currency.
