import assert from "node:assert/strict";
import { test } from "node:test";
import { createApp } from "./app.js";

test("liveness does not require the database", async () => {
    const app = createApp({
      checkDatabase: () => Promise.resolve(1),
    });
    const server = app.listen(0);
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Test server did not bind to a TCP port");
    }

    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/health`);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { status: "ok" });
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
});

test("readiness returns 503 when the database check fails", async () => {
    const app = createApp({
      checkDatabase: () => Promise.reject(new Error("database down")),
    });
    const server = app.listen(0);
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Test server did not bind to a TCP port");
    }

    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/ready`);
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { status: "not_ready" });
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
});
