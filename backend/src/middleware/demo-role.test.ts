import assert from "node:assert/strict";
import express from "express";
import { test } from "node:test";
import { createAuthRouter } from "../modules/auth/auth.routes.js";
import {
  requireDemoRole,
  roleForReviewStage,
} from "./demo-role.js";

test("demo sign-in creates sessions that enforce route roles", async () => {
  const app = express();
  app.use(express.json());
  app.use("/auth", createAuthRouter());
  app.post(
    "/courses",
    requireDemoRole("STATE_OFFICER"),
    (request, response) =>
      response.status(200).json({ email: request.demoUser?.email }),
  );
  const server = app.listen(0);
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Test server did not bind to a TCP port");
  }

  try {
    const anonymous = await fetch(`http://127.0.0.1:${address.port}/courses`, {
      method: "POST",
    });
    assert.equal(anonymous.status, 401);

    const loginResponse = await fetch(
      `http://127.0.0.1:${address.port}/auth/login`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "state.officer@skillpass.local",
          password: "SkillPass-State-Demo",
        }),
      },
    );
    assert.equal(loginResponse.status, 200);
    const session = (await loginResponse.json()) as {
      accessToken: string;
      user: { role: string };
    };
    assert.equal(session.user.role, "STATE_OFFICER");

    const wrongRoleLogin = await fetch(
      `http://127.0.0.1:${address.port}/auth/login`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "district.officer@skillpass.local",
          password: "SkillPass-District-Demo",
        }),
      },
    );
    const wrongRoleSession = (await wrongRoleLogin.json()) as {
      accessToken: string;
    };
    const wrongRole = await fetch(
      `http://127.0.0.1:${address.port}/courses`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${wrongRoleSession.accessToken}` },
      },
    );
    assert.equal(wrongRole.status, 403);

    const allowed = await fetch(`http://127.0.0.1:${address.port}/courses`, {
      method: "POST",
      headers: { Authorization: `Bearer ${session.accessToken}` },
    });
    assert.equal(allowed.status, 200);

    const logoutResponse = await fetch(
      `http://127.0.0.1:${address.port}/auth/logout`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${session.accessToken}` },
      },
    );
    assert.equal(logoutResponse.status, 200);

    const revoked = await fetch(`http://127.0.0.1:${address.port}/courses`, {
      method: "POST",
      headers: { Authorization: `Bearer ${session.accessToken}` },
    });
    assert.equal(revoked.status, 401);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test("district and state review stages map to their respective demo roles", () => {
  assert.equal(roleForReviewStage("DISTRICT"), "DISTRICT_OFFICER");
  assert.equal(roleForReviewStage("STATE"), "STATE_OFFICER");
});
