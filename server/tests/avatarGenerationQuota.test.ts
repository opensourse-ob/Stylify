import assert from "node:assert/strict";
import test from "node:test";
import { getAvatarGenerationQuota } from "../services/avatarGenerationQuota";

test("unset or false override keeps the monthly cutoff at three", () => {
  for (const env of [{}, { STYLIFY_DISABLE_AVATAR_GENERATION_LIMIT: "false" }]) {
    const quota = getAvatarGenerationQuota(env);
    assert.equal(quota.admissionLimit, 3);
    assert.deepEqual(quota.usage(2), { used: 2, limit: 3, remaining: 1 });
    assert.deepEqual(quota.usage(3), { used: 3, limit: 3, remaining: 0 });
  }
});

test("an explicit development override permits generation after the cutoff", () => {
  const quota = getAvatarGenerationQuota({
    NODE_ENV: "development",
    HOST: "127.0.0.1",
    STYLIFY_DISABLE_AVATAR_GENERATION_LIMIT: "true",
    STYLIFY_AVATAR_GENERATION_BYPASS_USER_ID: "local-profile",
  }, "local-profile");
  assert.equal(quota.admissionLimit, Infinity);
  assert.deepEqual(quota.usage(3), { used: 3, limit: 3, remaining: 1 });
});

test("production ignores the override", () => {
  const quota = getAvatarGenerationQuota({
    NODE_ENV: "production",
    STYLIFY_DISABLE_AVATAR_GENERATION_LIMIT: "true",
  });
  assert.equal(quota.admissionLimit, 3);
  assert.deepEqual(quota.usage(3), { used: 3, limit: 3, remaining: 0 });
});

test("the bypass requires a matching authenticated user on loopback in development", () => {
  const env = {
    NODE_ENV: "development",
    HOST: "127.0.0.1",
    STYLIFY_DISABLE_AVATAR_GENERATION_LIMIT: "true",
    STYLIFY_AVATAR_GENERATION_BYPASS_USER_ID: "local-profile",
  };
  assert.equal(getAvatarGenerationQuota(env, "other-profile").admissionLimit, 3);
  assert.equal(getAvatarGenerationQuota(env).admissionLimit, 3);
  assert.equal(getAvatarGenerationQuota({ ...env, HOST: "0.0.0.0" }, "local-profile").admissionLimit, 3);
  assert.equal(getAvatarGenerationQuota({ ...env, NODE_ENV: "production" }, "local-profile").admissionLimit, 3);
  assert.equal(getAvatarGenerationQuota({ ...env, STYLIFY_AVATAR_GENERATION_BYPASS_USER_ID: "" }, "local-profile").admissionLimit, 3);
});
