const { spawnSync } = require("node:child_process");
const { existsSync } = require("node:fs");
const { resolve } = require("node:path");
const dotenv = require("dotenv");

const envPath = resolve(__dirname, "..", "..", ".env");
if (existsSync(envPath)) {
  dotenv.config({ path: envPath });
}

const [command, ...args] = process.argv.slice(2);
const entrypoints = {
  prisma: require.resolve("prisma/build/index.js"),
  tsx: require.resolve("tsx/cli"),
};

if (command === "node") {
  const result = spawnSync(process.execPath, args, {
    env: process.env,
    stdio: "inherit",
  });
  if (result.error) {
    console.error("Failed to run command", result.error);
    process.exitCode = 1;
  } else {
    process.exitCode = result.status ?? 1;
  }
} else if (command && entrypoints[command]) {
  const result = spawnSync(process.execPath, [entrypoints[command], ...args], {
    env: process.env,
    stdio: "inherit",
  });
  if (result.error) {
    console.error("Failed to run command", result.error);
    process.exitCode = 1;
  } else {
    process.exitCode = result.status ?? 1;
  }
} else {
  console.error("Expected a supported command: node, prisma, or tsx");
  process.exitCode = 1;
}
