import assert from "node:assert/strict";
import test from "node:test";
import type { NextFunction, Request, Response } from "express";

import {
  createRequireOwnerAccess,
  parseOwnerUserIds,
} from "../middleware/requireOwnerAccess.js";

const OWNER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function runGuard(configuration: string | undefined, authUserId?: string) {
  const state: { status?: number; body?: unknown; nextCalled: boolean } = { nextCalled: false };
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
  const next = (() => { state.nextCalled = true; }) as NextFunction;
  createRequireOwnerAccess(() => configuration)(
    { authUserId } as Request,
    response,
    next,
  );
  return state;
}

test("missing and empty owner configuration fail closed", () => {
  for (const value of [undefined, "", "   "]) {
    const result = runGuard(value, OWNER_ID);
    assert.equal(result.status, 403);
    assert.equal(result.nextCalled, false);
    assert.deepEqual(result.body, { error: "Forbidden" });
  }
});

test("an invalid UUID entry invalidates the complete allowlist", () => {
  assert.equal(parseOwnerUserIds(`${OWNER_ID},not-a-uuid`), null);
  const result = runGuard(`${OWNER_ID},not-a-uuid`, OWNER_ID);
  assert.equal(result.status, 403);
  assert.equal(result.nextCalled, false);
});

test("owner UUIDs are trimmed, normalized, and deduplicated", () => {
  const parsed = parseOwnerUserIds(` ${OWNER_ID.toUpperCase()} , ${OWNER_ID}, ${OTHER_ID} `);
  assert.ok(parsed);
  assert.deepEqual([...parsed], [OWNER_ID, OTHER_ID]);
});

test("unauthenticated requests receive 401 without configuration disclosure", () => {
  const result = runGuard(OWNER_ID);
  assert.equal(result.status, 401);
  assert.equal(result.nextCalled, false);
  assert.deepEqual(result.body, { error: "Authentication required" });
});

test("authenticated non-owners receive 403", () => {
  const result = runGuard(OWNER_ID, OTHER_ID);
  assert.equal(result.status, 403);
  assert.equal(result.nextCalled, false);
  assert.deepEqual(result.body, { error: "Forbidden" });
});

test("a configured owner continues to the next handler", () => {
  const result = runGuard(` ${OWNER_ID.toUpperCase()} `, OWNER_ID);
  assert.equal(result.status, undefined);
  assert.equal(result.body, undefined);
  assert.equal(result.nextCalled, true);
});
