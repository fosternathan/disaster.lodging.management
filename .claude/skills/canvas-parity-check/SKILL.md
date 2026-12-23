---
name: canvas-parity-check
description: Use when implementing or changing a feature that existed in the legacy Power Apps Canvas App, to take field names, rules and formulas from the legacy source instead of guessing.
---

# Legacy parity check

The app is a rewrite of the Lodging Operations Canvas App; field and column names, status values and business rules must match it unless a deliberate improvement is documented.

1. Find the legacy screen/formula in the canvas source (the `.pa.yaml` files, or the app via the canvas-apps plugin; connection details are in memory `reference_canvas_app_connection`).
2. Write down: field names and labels, defaults, required/validation rules, calculated fields (Power Fx), and who could edit.
3. Compare against the web form, API validation and DTOs. List differences as *intentional* (record in the feature doc, e.g. the extra grid features) or *gaps* (fix).
4. Power Fx subtleties to port exactly: ID generation (`MAX()` hardening is intentional), date-range availability, rounding/tax math, blank vs. empty.
5. Add a test per ported rule, and cite the legacy source in a code comment.
