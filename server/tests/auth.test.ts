import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { Router } from "express";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { createApp } from "../app";
import { createAvatarImageHandler } from "../controllers/avatarImageHandler";
import { createAvatarPhotoUploadHandler } from "../controllers/avatarPhotoUploadHandler";
import {
  createRequireSupabaseAuth,
  requireMatchingUserId,
} from "../middleware/requireSupabaseAuth";
import { createAvatarGenerationRoutes } from "../routes/createAvatarGenerationRoutes";
import { createAvatarPhotoRoutes } from "../routes/createAvatarPhotoRoutes";

const VERIFIED_USER_ID = ["11111111", "1111", "4111", "8111", "111111111111"].join("-");

function responseMock() {
  const state: { status?: number; body?: unknown } = {};
  const response = {
    status(code: number) {
      state.status = code;
      return response;
    },
    json(body: unknown) {
      state.body = body;
      return response;
    },
  } as unknown as Response;
  return { response, state };
}

async function runMiddleware(handler: RequestHandler, authorization?: string) {
  const req = {
    get(name: string) {
      return name.toLowerCase() === "authorization" ? authorization : undefined;
    },
    params: {},
  } as unknown as Request;
  const { response, state } = responseMock();
  let nextCalled = false;
  const next = (() => {
    nextCalled = true;
  }) as NextFunction;
  await handler(req, response, next);
  return { req, state, nextCalled };
}

async function withServer(
  app: ReturnType<typeof createApp>,
  run: (baseUrl: string) => Promise<void>
) {
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
}

const noopHandler: RequestHandler = (_req, res) => {
  res.status(204).end();
};

function emptyRouter() {
  return Router();
}

test("authentication rejects a missing Authorization header", async () => {
  const result = await runMiddleware(createRequireSupabaseAuth(async () => VERIFIED_USER_ID));
  assert.equal(result.state.status, 401);
  assert.equal(result.nextCalled, false);
});

test("authentication rejects a malformed Bearer header", async () => {
  const result = await runMiddleware(
    createRequireSupabaseAuth(async () => VERIFIED_USER_ID),
    "Basic invalid"
  );
  assert.equal(result.state.status, 401);
  assert.equal(result.nextCalled, false);
});

test("authentication rejects an invalid or expired token", async () => {
  const result = await runMiddleware(
    createRequireSupabaseAuth(async () => null),
    `Bearer ${["opaque", "credential"].join("-")}`
  );
  assert.equal(result.state.status, 401);
  assert.equal(result.nextCalled, false);
});

test("authentication attaches only the verified user ID", async () => {
  const result = await runMiddleware(
    createRequireSupabaseAuth(async () => VERIFIED_USER_ID),
    `Bearer ${["opaque", "credential"].join("-")}`
  );
  assert.equal(result.state.status, undefined);
  assert.equal(result.nextCalled, true);
  assert.equal(result.req.authUserId, VERIFIED_USER_ID);
});

test("ownership rejects a mismatched caller-supplied user ID", async () => {
  const req = {
    authUserId: VERIFIED_USER_ID,
    params: { userId: "different-user" },
  } as unknown as Request;
  const { response, state } = responseMock();
  let nextCalled = false;
  requireMatchingUserId(req, response, (() => { nextCalled = true; }) as NextFunction);
  assert.equal(state.status, 403);
  assert.equal(nextCalled, false);
});

test("photo controller queries by the verified UUID", async () => {
  let queryParams: unknown[] | undefined;
  const handler = createAvatarPhotoUploadHandler({
    async query(text, params) {
      if (text.includes("UPDATE profiles")) queryParams = params;
      return { rows: [{}] };
    },
  });
  const req = {
    authUserId: VERIFIED_USER_ID,
    params: { userId: "untrusted-value" },
    file: { filename: "reference.png", path: "/managed/reference.png" },
  } as unknown as Request;
  const { response, state } = responseMock();
  await handler(req, response, (() => undefined) as NextFunction);
  assert.equal(state.status, 201);
  assert.equal(queryParams?.[1], VERIFIED_USER_ID);
  assert.notEqual(queryParams?.[1], req.params.userId);
});

test("CORS only grants browser access to configured origins", async () => {
  const allowedOrigin = "https://demo.example";
  const app = createApp({
    outfitRoutes: emptyRouter(),
    itemRoutes: emptyRouter(),
    avatarGenerationRoutes: emptyRouter(),
    avatarPhotoRoutes: emptyRouter(),
    allowedOrigins: [allowedOrigin],
  });

  await withServer(app, async (baseUrl) => {
    for (const origin of [allowedOrigin, "https://other.example"]) {
      const response = await fetch(`${baseUrl}/health`, {
        method: "OPTIONS",
        headers: { Origin: origin, "Access-Control-Request-Method": "GET" },
      });
      assert.equal(response.headers.get("access-control-allow-origin"), origin === allowedOrigin ? allowedOrigin : null);
    }
  });
});

test("private static files are blocked while health and catalog stay public", async () => {
  const publicDirectory = await mkdtemp(path.join(tmpdir(), "stylify-public-"));
  await mkdir(path.join(publicDirectory, "uploads"));
  await mkdir(path.join(publicDirectory, "generated-avatars"));
  await writeFile(path.join(publicDirectory, "uploads", "private.png"), "private");
  await writeFile(path.join(publicDirectory, "generated-avatars", "private.png"), "private");

  const outfitRoutes = Router();
  outfitRoutes.get("/simple", (_req, res) => res.json({ items: [] }));
  const app = createApp({
    outfitRoutes,
    itemRoutes: emptyRouter(),
    avatarGenerationRoutes: emptyRouter(),
    avatarPhotoRoutes: emptyRouter(),
    publicDirectory,
  });

  await withServer(app, async (baseUrl) => {
    assert.equal((await fetch(`${baseUrl}/uploads/private.png`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/generated-avatars/private.png`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/health`)).status, 200);
    assert.equal((await fetch(`${baseUrl}/api/outfits/simple`)).status, 200);
  });
});

test("authenticated image endpoint rejects missing authentication", async () => {
  const authenticate = createRequireSupabaseAuth(async () => VERIFIED_USER_ID);
  const controller = {
    createAvatar: noopHandler,
    generateAvatarFromPhoto: noopHandler,
    getLatestAvatarByUserId: noopHandler,
    getAvatarUsage: noopHandler,
    getAvatarImage: noopHandler,
    getAvatarById: noopHandler,
  };
  const app = createApp({
    outfitRoutes: emptyRouter(),
    itemRoutes: emptyRouter(),
    avatarGenerationRoutes: createAvatarGenerationRoutes({
      controller,
      authenticate,
      authorizeUserId: requireMatchingUserId,
    }),
    avatarPhotoRoutes: emptyRouter(),
  });

  await withServer(app, async (baseUrl) => {
    assert.equal((await fetch(`${baseUrl}/api/avatar-generations/1/image`)).status, 401);
  });
});

test("one authenticated user cannot retrieve another user's generation image", async () => {
  const authenticate: RequestHandler = (req, _res, next) => {
    req.authUserId = VERIFIED_USER_ID;
    next();
  };
  const imageHandler = createAvatarImageHandler({
    async findAvatar(_id, userId) {
      assert.equal(userId, VERIFIED_USER_ID);
      return null;
    },
  });
  const controller = {
    createAvatar: noopHandler,
    generateAvatarFromPhoto: noopHandler,
    getLatestAvatarByUserId: noopHandler,
    getAvatarUsage: noopHandler,
    getAvatarImage: imageHandler,
    getAvatarById: noopHandler,
  };
  const app = createApp({
    outfitRoutes: emptyRouter(),
    itemRoutes: emptyRouter(),
    avatarGenerationRoutes: createAvatarGenerationRoutes({
      controller,
      authenticate,
      authorizeUserId: requireMatchingUserId,
    }),
    avatarPhotoRoutes: emptyRouter(),
  });

  await withServer(app, async (baseUrl) => {
    assert.equal((await fetch(`${baseUrl}/api/avatar-generations/99/image`)).status, 404);
  });
});

test("rejected upload requests never invoke the file-writing middleware", async () => {
  let uploadParserCalls = 0;
  const parseUpload: RequestHandler = (_req, _res, next) => {
    uploadParserCalls += 1;
    next();
  };
  const missingAuthRouter = createAvatarPhotoRoutes({
    authenticate: createRequireSupabaseAuth(async () => VERIFIED_USER_ID),
    authorizeUserId: requireMatchingUserId,
    parseUpload,
    uploadPhoto: noopHandler,
  });
  const mismatchedRouter = createAvatarPhotoRoutes({
    authenticate(req, _res, next) {
      req.authUserId = VERIFIED_USER_ID;
      next();
    },
    authorizeUserId: requireMatchingUserId,
    parseUpload,
    uploadPhoto: noopHandler,
  });

  const app = createApp({
    outfitRoutes: emptyRouter(),
    itemRoutes: emptyRouter(),
    avatarGenerationRoutes: emptyRouter(),
    avatarPhotoRoutes: missingAuthRouter,
  });
  await withServer(app, async (baseUrl) => {
    assert.equal(
      (await fetch(`${baseUrl}/api/avatar-photo/user/any/upload-photo`, { method: "POST" })).status,
      401
    );
  });

  const mismatchApp = createApp({
    outfitRoutes: emptyRouter(),
    itemRoutes: emptyRouter(),
    avatarGenerationRoutes: emptyRouter(),
    avatarPhotoRoutes: mismatchedRouter,
  });
  await withServer(mismatchApp, async (baseUrl) => {
    assert.equal(
      (await fetch(`${baseUrl}/api/avatar-photo/user/different/upload-photo`, { method: "POST" })).status,
      403
    );
  });
  assert.equal(uploadParserCalls, 0);
});
