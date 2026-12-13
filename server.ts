import "dotenv/config";
import path from "node:path";
import express from "express";
import { createApiApp } from "./server/app.ts";

const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = process.cwd();

async function startServer() {
  const app = createApiApp();

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(ROOT_DIR, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Talent Market Scout server listening on http://localhost:${PORT}`);
  });
}

startServer();
