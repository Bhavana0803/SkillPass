import type { DemoUser } from "../auth/demo-session.js";

declare global {
  namespace Express {
    interface Request {
      demoUser?: DemoUser;
    }
  }
}

export {};
