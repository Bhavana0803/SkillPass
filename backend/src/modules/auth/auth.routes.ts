import { Router } from "express";
import { z } from "zod";
import {
  bearerToken,
  createDemoSession,
  revokeDemoSession,
} from "../../auth/demo-session.js";
import { requireDemoAuth } from "../../middleware/demo-role.js";

const loginSchema = z
  .object({
    email: z.string().trim().email().max(254),
    password: z.string().min(1).max(200),
  })
  .strict();

export function createAuthRouter() {
  const router = Router();

  router.post("/login", (request, response) => {
    const input = loginSchema.safeParse(request.body);
    if (!input.success) {
      response.status(400).json({
        error: "INVALID_INPUT",
        details: input.error.issues.map((issue) => ({
          field: issue.path.map(String).join("."),
          message: issue.message,
        })),
      });
      return;
    }

    const session = createDemoSession(input.data.email, input.data.password);
    if (!session) {
      response.status(401).json({
        error: "INVALID_CREDENTIALS",
        message: "The email or password is not valid for a demo account.",
      });
      return;
    }

    response.json(session);
  });

  router.get("/me", requireDemoAuth, (request, response) => {
    if (!request.demoUser) {
      response.status(401).json({
        error: "AUTHENTICATION_REQUIRED",
        message: "Sign in to continue.",
      });
      return;
    }

    response.json({ user: request.demoUser });
  });

  router.post("/logout", requireDemoAuth, (request, response) => {
    const token = bearerToken(request.header("authorization"));
    if (!token) {
      response.status(401).json({
        error: "AUTHENTICATION_REQUIRED",
        message: "Sign in to continue.",
      });
      return;
    }

    revokeDemoSession(token);
    response.json({ loggedOut: true });
  });

  return router;
}
