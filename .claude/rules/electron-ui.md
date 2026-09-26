---
paths: ["packages/app/**"]
---
# App rules
- The renderer never touches Node APIs; everything goes through the typed preload bridge.
- contextIsolation on, nodeIntegration off, sandbox on.
- React function components, local state first; lift state only when two components need it.
- Tailwind utility classes; no CSS-in-JS; no component library unless approved.
