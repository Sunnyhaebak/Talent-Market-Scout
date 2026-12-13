import { createApiApp } from "../server/app.ts";

// Vercel serverless entry point exporting the shared Express API app.
const app = createApiApp();

export default app;
