---
name: project-traits
description: Build a concise technical profile of a product's runtime, data, identity, integrations, scale, deployment, cost, and compliance needs.
when: Starting a new product, adding a major capability, changing runtime/deployment, or reviewing architecture fit.
---

# Product architecture profile

Create a proportionate profile from the actual business requirement. Do not force every product through a huge questionnaire or a fixed list of dimensions.

## Profile dimensions
- Product outcome and user journeys.
- Runtime targets: browser, Node, Cloudflare Worker/edge, mobile, CLI, or combinations.
- Data model, persistence, consistency, backup, and export needs.
- Identity, authorization, tenant boundaries, and audit requirements.
- External integrations and provider substitution requirements.
- Workload, scale, latency, availability, and resource limits.
- Deployment environments, release, rollback, and operations.
- Security, privacy, licensing, and compliance.
- Cost constraints, free-tier quotas, observability, and exit strategy.
- AI operation needs: discoverable contracts, permissions, previews, and verification.

## Method
1. Start with the business outcome and non-goals.
2. Ask only for missing business or authorization information; AI selects technical details.
3. Select the simplest runtime and architecture that meets requirements.
4. Keep core logic headless and isolate real external boundaries with ports/adapters.
5. Use TypeScript as the unified first-party maintained source language and ESM as the default module system.
6. Record the profile in the product repository, not as a platform-wide duplicate.
7. Revisit only when workload, compliance, or product scope materially changes.

Do not map products to historical System/Layer counts or fixed directory shapes. Use actual capability contracts and deployment units.
