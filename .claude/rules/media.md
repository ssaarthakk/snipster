---
paths: ["packages/core/src/render/**", "packages/core/src/steps/**", "worker/src/**"]
---
# Media pipeline rules
- ffmpeg commands are built by pure functions (args arrays, never shell strings) and unit-tested as arrays.
- Every step: inputs → output file in the job folder; skip if output exists and inputs are unchanged.
- Times: seconds as numbers with 3 decimals; clip-time vs source-time always named explicitly (srcStart, clipT).
