import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

test("Pear request omits only input_fidelity and preserves prompt and PNG preparation", async () => {
  // Execute the real service with every I/O import replaced. No SDK client, key,
  // database, filesystem write, or provider transport is loaded.
  const source = readFileSync(path.resolve(__dirname, "../services/avatarGenerationService.ts"), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  } }).outputText;
  const reference = Buffer.from("mock-reference");
  const normalized = Buffer.from("mock-normalized-png");
  const upload = { name: "reference-photo.png", type: "image/png" };
  const preparation: unknown[] = [];
  let captured: Record<string, unknown> | undefined;
  let sharpCalls = 0;
  let uploadCalls = 0;
  const mockSharp = (input: Buffer) => {
    const preparing = sharpCalls++ === 0;
    if (preparing) assert.equal(input, reference);
    const chain = {
      rotate() { if (preparing) preparation.push(["rotate"]); return chain; },
      resize(...args: unknown[]) { if (preparing) preparation.push(["resize", ...args]); return chain; },
      png() { if (preparing) preparation.push(["png"]); return chain; },
      async toBuffer() { return normalized; },
      async toFile() {},
    };
    return chain;
  };
  const imports: Record<string, unknown> = {
    "../db/connect": {},
    "node:fs/promises": { async mkdir() {}, async readFile() { return reference; } },
    "node:path": path,
    sharp: mockSharp,
    "openai/uploads": { async toFile(bytes: Buffer, name: string, options: { type: string }) {
      uploadCalls++;
      assert.equal(bytes, normalized);
      assert.equal(name, "reference-photo.png");
      assert.equal(options.type, "image/png");
      return upload;
    } },
    "../lib/openai": { images: { async edit(body: Record<string, unknown>) {
      captured = body;
      return { data: [{ b64_json: Buffer.from("mock-output").toString("base64") }] };
    } } },
    "./latestAvatarGeneration": {},
    "./rectangleHeadComposite": {},
  };
  const module = { exports: {} as Record<string, any> };
  vm.runInNewContext(js, { module, exports: module.exports, Buffer,
    process: { env: {}, cwd: () => "/mock/server" },
    require(name: string) {
      assert.ok(Object.prototype.hasOwnProperty.call(imports, name), "unexpected import");
      return imports[name];
    },
  });
  await module.exports.generateAvatarFromPhoto({ generationId: 101,
    sourceImagePath: "/mock/reference", bodyType: "pear" });
  assert.ok(captured);
  assert.equal(Object.prototype.hasOwnProperty.call(captured, "input_fidelity"), false);
  assert.deepEqual(Object.keys(captured).sort(), ["image", "model", "output_format", "prompt", "quality", "size"]);
  assert.equal(captured.model, "gpt-image-2");
  assert.equal(captured.size, "1024x1536");
  assert.equal(captured.quality, "high");
  assert.equal(captured.output_format, "png");
  assert.equal(captured.image, upload);
  assert.equal(createHash("sha256").update(captured.prompt as string).digest("hex"),
    "9da01a5b4356c4a13213288d1a51ec08e842b180b3b49dd27511fce41128c266");
  assert.equal(uploadCalls, 1);
  // VM objects have different prototypes; compare their serialized values.
  assert.equal(JSON.stringify(preparation), JSON.stringify([
    ["rotate"], ["resize", 1024, 1024, { fit: "inside", withoutEnlargement: true }], ["png"],
  ]));
});
