import { PrismaClient } from "@prisma/client";
import { resolve } from "node:path";
import { Router } from "express";
import { createApp } from "./app.js";
import { config } from "./config.js";
import { createAuthRouter } from "./modules/auth/auth.routes.js";
import { createApprovalRouter } from "./modules/approvals/approval.routes.js";
import { createBatchRouter } from "./modules/batches/batch.routes.js";
import { createCourseRouter } from "./modules/courses/course.routes.js";
import { createCertificateRouter } from "./modules/certificates/certificate.routes.js";

const prisma = new PrismaClient();

async function start() {
  const apiRouter = Router();
  apiRouter.use("/auth", createAuthRouter());
  apiRouter.use("/certificates", createCertificateRouter(prisma));
  apiRouter.use("/courses", createCourseRouter(prisma));
  apiRouter.use(
    "/batches",
    createBatchRouter(prisma, resolve(__dirname, "..", "storage", "uploads")),
  );
  apiRouter.use("/batches", createApprovalRouter(prisma));
  const app = createApp({
    checkDatabase: () => prisma.$queryRaw`SELECT 1`,
    apiRouter,
  });
  const server = app.listen(config.PORT, () => {
    console.log(`SkillPass API listening on port ${config.PORT}`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch(async (error: unknown) => {
  console.error("Failed to start SkillPass API", error);
  await prisma.$disconnect();
  process.exitCode = 1;
});
