import assert from "node:assert/strict";
import test from "node:test";
import { matchAvatarSkin, type FaceSamples } from "../services/avatarSkinColor";

const size = 64;
const face: FaceSamples = { eyes: [[22, 15], [42, 15]], mouth: [32, 33] };
const neck: [number, number][] = [[30, 45]];
function image(r: number, g: number, b: number) {
  return Buffer.from(Array.from({ length: size * size }, () => [r, g, b, 255]).flat());
}
function skinMask() {
  const mask = Buffer.alloc(size * size);
  for (let y = 40; y < 52; y++) mask.fill(255, y * size + 24, y * size + 38);
  return mask;
}

test("skin correction measures the donor, bounds its Lab shift, and preserves unmasked RGBA", () => {
  const mask = skinMask();
  const first = image(180, 128, 90);
  const second = Buffer.from(first);
  const original = Buffer.from(first);
  const pale = matchAvatarSkin(first, image(231, 182, 160), mask, size, size, face, neck);
  const darker = matchAvatarSkin(second, image(126, 83, 63), mask, size, size, face, neck);
  assert.equal(pale.status, "applied");
  assert.equal(darker.status, "applied");
  assert.equal(pale.delta[0], 4);
  assert.equal(darker.delta[0], -4);
  assert.notDeepEqual(first, second);
  for (let pixel = 0; pixel < mask.length; pixel++) {
    const offset = pixel * 4;
    if (!mask[pixel]) assert.deepEqual(first.subarray(offset, offset + 4), original.subarray(offset, offset + 4));
    assert.equal(first[offset + 3], original[offset + 3]);
  }
});

test("missing landmarks, uneven illumination, and a mask over transparency all leave the base untouched", () => {
  const base = image(180, 128, 90);
  const donor = image(231, 182, 160);
  const mask = skinMask();
  const before = Buffer.from(base);
  assert.equal(matchAvatarSkin(base, donor, mask, size, size, null, neck).status, "unreliable-sample");
  for (let y = 20; y <= 28; y++) {
    for (let x = 40; x <= 49; x++) donor.fill(35, (y * size + x) * 4, (y * size + x) * 4 + 3);
  }
  assert.equal(matchAvatarSkin(base, donor, mask, size, size, face, neck).status, "unreliable-sample");
  assert.deepEqual(base, before);
  mask[0] = 255;
  base[3] = 0;
  before[3] = 0;
  assert.equal(matchAvatarSkin(base, donor, mask, size, size, face, neck).status, "invalid-mask");
  assert.deepEqual(base, before);
});
