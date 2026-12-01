## Project rules (LPU Hostel Exchange)

- Frontend only; all data goes through `src/services/*` with a `USE_MOCK` switch so a Django REST backend can replace mocks later.
- Auth is a mock Zustand store (`src/store/auth.js`, persisted); role pages guard via `DashboardLayout` `roles` prop on the client.
- Routing uses TanStack Router (`src/routes/*.jsx`).
- Brand colours live as tokens in `src/styles.css` (`navy`, `lpu-orange`, `lpu-yellow`, `blue-tint/wash`); never hardcode hex in components.
- Policy values must come from a policy service/store, never hardcoded in components.
- AI features run only inside `createServerFn` (`src/lib/*.functions.js`) with `OPENAI_API_KEY` kept strictly on the server; hard filters like gender-block run before the model, which only ranks.
