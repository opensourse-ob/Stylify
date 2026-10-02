import assert from "node:assert/strict";
import test from "node:test";
import { runOnboardingWorkflow } from "../../client/src/services/onboardingWorkflow";
import { ensureProfile, type ProfileRecord } from "../../client/src/services/profileRecovery";
import { getSignupNextStep } from "../../client/src/services/signupFlow";
import { getLatestReadyAvatarGeneration } from "../services/latestAvatarGeneration";

const USER_ID = ["22222222", "2222", "4222", "8222", "222222222222"].join("-");
const profile: ProfileRecord = { id: USER_ID, onboarding_completed: false };

test("profile recovery returns an existing profile without inserting", async () => {
  let creates = 0;
  const result = await ensureProfile(USER_ID, {
    async read() { return profile; },
    async create() { creates += 1; return profile; },
  });
  assert.equal(result, profile);
  assert.equal(creates, 0);
});

test("profile recovery creates a missing profile for the authenticated ID", async () => {
  let createdId: string | undefined;
  const result = await ensureProfile(USER_ID, {
    async read() { return null; },
    async create(userId) { createdId = userId; return profile; },
  });
  assert.equal(result, profile);
  assert.equal(createdId, USER_ID);
});

test("profile recovery handles a concurrent profile insert by re-reading", async () => {
  let reads = 0;
  const result = await ensureProfile(USER_ID, {
    async read() { reads += 1; return reads === 1 ? null : profile; },
    async create() { throw new Error("conflict"); },
  });
  assert.equal(result, profile);
  assert.equal(reads, 2);
});

test("signup without a session requires email confirmation", () => {
  assert.equal(getSignupNextStep(null), "email-confirmation");
  assert.equal(getSignupNextStep({} as never), "authenticated");
});

const progress = {
  displayName: "Person",
  bodyType: "rectangle",
  fitPreference: "regular",
  styles: ["casual", "classic"],
};

test("onboarding success marks completion last", async () => {
  const order: string[] = [];
  await runOnboardingWorkflow(progress, {
    async saveProgress() { order.push("progress"); },
    async syncStyles() { order.push("styles"); },
    async generateAndPersistAvatar() { order.push("avatar"); },
    async markComplete() { order.push("complete"); },
  });
  assert.deepEqual(order, ["progress", "styles", "avatar", "complete"]);
});

test("generation failure leaves onboarding incomplete", async () => {
  let completed = true;
  await assert.rejects(
    runOnboardingWorkflow(progress, {
      async saveProgress() { completed = false; },
      async syncStyles() {},
      async generateAndPersistAvatar() { throw new Error("generation failed"); },
      async markComplete() { completed = true; },
    })
  );
  assert.equal(completed, false);
});

test("retrying onboarding does not duplicate preferences", async () => {
  const storedStyles = new Set<string>();
  let attempts = 0;
  const operations = {
    async saveProgress() {},
    async syncStyles(styles: string[]) {
      for (const style of styles) storedStyles.add(style);
    },
    async generateAndPersistAvatar() {
      attempts += 1;
      if (attempts === 1) throw new Error("retryable failure");
    },
    async markComplete() {},
  };

  await assert.rejects(runOnboardingWorkflow({ ...progress, styles: ["Casual", "casual"] }, operations));
  await runOnboardingWorkflow({ ...progress, styles: ["Casual", "casual"] }, operations);
  assert.deepEqual([...storedStyles], ["casual"]);
});

test("latest avatar query ignores failed and pending generations", async () => {
  let sql = "";
  const readyAvatar = { status: "ready" };
  const result = await getLatestReadyAvatarGeneration(
    {
      async query(text) {
        sql = text;
        return { rows: text.includes("status = 'ready'") ? [readyAvatar] : [] };
      },
    },
    USER_ID
  );
  assert.equal(result, readyAvatar);
  assert.match(sql, /status = 'ready'/);
  assert.match(sql, /ORDER BY created_at DESC/);
});
