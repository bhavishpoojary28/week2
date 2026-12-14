import cors from "cors";
import express from "express";
import expensesRouter from "./routes/expenses.js";
import peopleRouter from "./routes/people.js";

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    res.status(200).json({ ok: true });
  });

  app.use("/api/people", peopleRouter);
  app.use("/api/expenses", expensesRouter);

  app.use((err, _req, res, _next) => {
    if (err instanceof SyntaxError && "body" in err) {
      return res.status(400).json({ error: "Invalid JSON in request body." });
    }
    if (err?.name === "ValidationError") {
      const message = Object.values(err.errors ?? {})[0]?.message || "Validation failed.";
      return res.status(400).json({ error: message });
    }
    console.error(err);
    return res.status(500).json({ error: "Internal server error." });
  });

  return app;
}
