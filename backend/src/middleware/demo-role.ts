import type { RequestHandler } from "express";
import { bearerToken, getDemoSession } from "../auth/demo-session.js";

export type DemoRole =
  | "STATE_OFFICER"
  | "DISTRICT_OFFICER"
  | "TRAINING_CENTRE";

export type ReviewStage = "DISTRICT" | "STATE";

export const requireDemoAuth: RequestHandler = (request, response, next) => {
  const token = bearerToken(request.header("authorization"));
  const session = token ? getDemoSession(token) : null;
  if (!session) {
    response.status(401).json({
      error: "AUTHENTICATION_REQUIRED",
      message: "Sign in to continue.",
    });
    return;
  }

  request.demoUser = session.user;
  next();
};

export function roleForReviewStage(stage: ReviewStage): DemoRole {
  return stage === "DISTRICT" ? "DISTRICT_OFFICER" : "STATE_OFFICER";
}

export function requireDemoRole(...allowedRoles: DemoRole[]): RequestHandler {
  return (request, response, next) => {
    const token = bearerToken(request.header("authorization"));
    const session = token ? getDemoSession(token) : null;
    if (!session) {
      response.status(401).json({
        error: "AUTHENTICATION_REQUIRED",
        message: "Sign in to continue.",
      });
      return;
    }

    request.demoUser = session.user;
    if (!allowedRoles.includes(session.user.role)) {
      response.status(403).json({
        error: "ROLE_REQUIRED",
        message: `This action requires one of these roles: ${allowedRoles.join(", ")}.`,
        allowedRoles,
      });
      return;
    }

    next();
  };
}
