import { randomBytes, timingSafeEqual } from "node:crypto";
import type { DemoRole } from "../middleware/demo-role.js";

type DemoAccount = {
  email: string;
  password: string;
  displayName: string;
  role: DemoRole;
};

export type DemoUser = Omit<DemoAccount, "password">;

export type DemoSession = {
  accessToken: string;
  expiresAt: string;
  user: DemoUser;
};

const sessionLifetimeMs = 8 * 60 * 60 * 1000;

const demoAccounts: DemoAccount[] = [
  {
    email: "state.officer@skillpass.local",
    password: "SkillPass-State-Demo",
    displayName: "State Officer",
    role: "STATE_OFFICER",
  },
  {
    email: "district.officer@skillpass.local",
    password: "SkillPass-District-Demo",
    displayName: "District Officer",
    role: "DISTRICT_OFFICER",
  },
  {
    email: "training.centre@skillpass.local",
    password: "SkillPass-Centre-Demo",
    displayName: "Training Centre",
    role: "TRAINING_CENTRE",
  },
];

const sessions = new Map<string, { user: DemoUser; expiresAt: number }>();

function constantTimeEquals(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);
  return (
    leftBytes.length === rightBytes.length &&
    timingSafeEqual(leftBytes, rightBytes)
  );
}

function removeExpiredSessions(now: number): void {
  for (const [token, session] of sessions) {
    if (session.expiresAt <= now) {
      sessions.delete(token);
    }
  }
}

export function createDemoSession(
  email: string,
  password: string,
): DemoSession | null {
  const account = demoAccounts.find(
    (candidate) =>
      candidate.email === email.trim().toLowerCase() &&
      constantTimeEquals(candidate.password, password),
  );
  if (!account) {
    return null;
  }

  const now = Date.now();
  removeExpiredSessions(now);
  const accessToken = randomBytes(32).toString("base64url");
  const expiresAt = now + sessionLifetimeMs;
  const { password: _password, ...user } = account;
  sessions.set(accessToken, { user, expiresAt });

  return {
    accessToken,
    expiresAt: new Date(expiresAt).toISOString(),
    user,
  };
}

export function getDemoSession(accessToken: string): DemoSession | null {
  const session = sessions.get(accessToken);
  if (!session) {
    return null;
  }
  if (session.expiresAt <= Date.now()) {
    sessions.delete(accessToken);
    return null;
  }

  return {
    accessToken,
    expiresAt: new Date(session.expiresAt).toISOString(),
    user: session.user,
  };
}

export function revokeDemoSession(accessToken: string): void {
  sessions.delete(accessToken);
}

export function bearerToken(authorization: string | undefined): string | null {
  const match = authorization?.match(/^Bearer ([A-Za-z0-9_-]+)$/);
  return match?.[1] ?? null;
}
