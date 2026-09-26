# Recorded Claude responses

Tests never call the real `claude` CLI. They replay recordings from this folder through a fake `Runner`.

To record a fixture:
1. Run the real call once through the recording script (added with the llm module in the product phases).
2. Save the `structured_output` JSON as `fixtures/llm/<prompt-name>.<case>.json`.
3. Check it parses with the matching Zod schema from packages/shared, then commit it.

Re-record when the prompt or the schema changes (see the /llm-prompt skill).
