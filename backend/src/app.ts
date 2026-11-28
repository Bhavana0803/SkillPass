import cors from "cors";
import express, { type Router } from "express";
import helmet from "helmet";

type Dependencies = {
  checkDatabase: () => Promise<unknown>;
  apiRouter?: Router;
};

export function createApp({ checkDatabase, apiRouter }: Dependencies) {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: process.env.CORS_ORIGIN ?? "http://localhost:5173" }));
  app.use(express.json({ limit: "1mb" }));
  if (apiRouter) {
    app.use("/api/v1", apiRouter);
  }

  app.get("/health", (_request, response) => {
    response.json({ status: "ok" });
  });

  app.get("/ready", async (_request, response) => {
    try {
      await checkDatabase();
      response.json({ status: "ready" });
    } catch {
      response.status(503).json({ status: "not_ready" });
    }
  });

  app.get("/api/v1", (_request, response) => {
    response.json({ service: "skillpass-platform-api", version: "v1" });
  });

  app.use(
    (
      error: unknown,
      request: express.Request,
      response: express.Response,
      next: express.NextFunction,
    ) => {
      if (response.headersSent) {
        next(error);
        return;
      }

      console.error("API request failed", {
        method: request.method,
        path: request.path,
        error,
      });
      response.status(500).json({
        error: "INTERNAL_SERVER_ERROR",
        message: "The request could not be completed.",
      });
    },
  );

  return app;
}
