---
paths: ["worker/**/*.py"]
---
# Python worker rules
- The worker only analyzes media and prints JSON lines; no business decisions, no DB, no network except model downloads.
- Every command prints {"type":"progress"|"log"|"result"|"error", ...} lines; nothing else on stdout. Logs go to stderr.
- Type hints everywhere; dataclasses for internal data; plain dicts only at the JSON boundary.
- Heavy ML tests get @pytest.mark.heavy. Keep pure helpers (math, smoothing, mapping) testable without models.
- Add dependencies only with `uv add` after human approval (/add-dependency).
