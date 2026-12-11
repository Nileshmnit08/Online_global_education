# ADR-0008: Payment Provider Abstraction

- **Status:** Proposed
- **Date:** 2026-12-09
- **Sprint:** EDU-002

## Context
The platform launches in India (INR) and expands to the USA, UK, Canada, and Australia (USD, GBP, CAD, AUD), requiring region-appropriate gateways and strict PCI DSS compliance.

## Decision
1. Route all payment, refund, subscription, and payout operations through `IPaymentProviderAdapter` in the `payments` module.
2. Support region-specific gateway adapters (e.g., Razorpay/Cashfree for India; Stripe for international markets) selected via `country_configs`.
3. Use **hosted or tokenized checkout flows only**—raw card data must never touch platform servers—and verify all asynchronous status updates via signed webhooks.

## Consequences
- **Positive:** Minimizes PCI DSS compliance scope and enables seamless multi-country gateway routing.
- **Negative:** Requires maintaining an internal canonical payment ledger and reconciliation jobs across multiple provider webhook formats.
