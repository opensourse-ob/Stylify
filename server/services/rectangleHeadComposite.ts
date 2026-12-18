import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { toFile } from "openai/uploads";
import type OpenAI from "openai";
import { matchAvatarSkin, readSkinMask, type FacePoint, type FaceSamples } from "./avatarSkinColor";
import type { GenerationDiagnostics } from "./avatarGenerationDiagnostics";

const width = 1024;
const height = 1536;
const rectangleCrown = "374,8 650,8 650,120 625,185 621,229";
const rectangleLeft = "403,229 397,185 374,120";
const configurations = {
  rectangle: {
    templateSha256: "eb8e52b00f707b349302fdfa0fdd28e090842f0e1313b1cd6d27a6fd41926445",
    // The existing extraction mask is registered in the approved candidate coordinates.
    maskShiftRight: 4,
    maskLift: 21,
    chinTarget: [513, 247],
    neckSamples: [[495, 265], [523, 268], [510, 282]],
    requestPolygon: `${rectangleCrown} 610,245 553,249 547,276 477,276 471,249 414,245 ${rectangleLeft}`,
    extractionPolygon: `${rectangleCrown} 610,260 588,280 570,284 550,280 540,277 518,279 496,279 474,275 454,281 440,284 421,280 414,260 ${rectangleLeft}`,
    hairPolygons: null,
    crownEnd: 175,
    jawEnd: 256,
    backgroundLeft: 339,
    backgroundRight: 689,
  },
  apple: {
    templateSha256: "7fe5c84110c69edc6e9a1515e2132fd92e4304f720d62c6920a99164179c9b60",
    // Keep the extraction and hair masks registered to avatar-36.
    maskShiftRight: 0,
    maskLift: 0,
    chinTarget: [519, 255],
    neckSamples: [[500, 274], [535, 277], [520, 291]],
    requestPolygon: "374,8 668,8 668,158 650,220 615,250 567,257 551,268 487,268 468,256 424,267 393,255 379,204",
    extractionPolygon: "374,8 668,8 668,158 650,220 624,265 604,281 569,282 558,269 550,263 519,265 486,263 472,275 455,283 427,279 410,268 379,204",
    // The bob crosses the diagonal backdrop edge and slightly overlaps the
    // upper neck. Stop the foreground masks before the shoulder slopes.
    hairPolygons: [
      "565,178 641,178 633,235 620,262 604,279 574,282 558,275 551,265 553,246",
      "397,177 455,177 465,230 471,252 467,270 456,283 431,280 412,269 404,244",
    ],
    crownEnd: 185,
    jawEnd: 265,
    backgroundLeft: 362,
    backgroundRight: 690,
  },
  pear: {
    templateSha256: "054626537d2bc0eac1d47e62dc2ea67bf3263fae84dc08491c0ec4b68a724256",
    chinTarget: [514, 246],
    neckSamples: [[495, 265], [523, 268], [510, 282]],
    requestPolygon: "357,8 681,8 681,196 662,245 637,273 569,273 545,255 483,255 453,272 389,275 361,249",
    hairPolygons: null,
    crownEnd: 180,
    jawEnd: 255,
    backgroundLeft: 350,
    backgroundRight: 695,
  },
} as const;

type CompositePreset = keyof typeof configurations;
type CompositeConfiguration = (typeof configurations)[CompositePreset];

const prompt = [
  "Use the first image as the fixed base avatar and the second image as the reference for the person's head and face.",
  "Preserve recognizable facial identity, face shape and proportions, expression, skin details, and existing makeup as closely as possible.",
  "Do not beautify, retouch, stylize, add makeup, or invent hairstyle details or hair length. Preserve the visible hair color and texture. Keep hair away from the face and behind both shoulders.",
  "Connect the head naturally to the template neck. Keep the shoulders, body, clothing, pose, background, scale, and framing unchanged as closely as possible.",
  "Include the full crown and leave visible background above the hair. Keep shoulders, collarbones, tank straps, and chest outside the edit.",
].join("\n\n");

const unit = (value: number) => Math.max(0, Math.min(1, value));

async function detectDonorGeometry(donor: Buffer, [targetX, targetY]: readonly [number, number]) {
  const directory = await fs.mkdtemp(path.join(tmpdir(), "stylify-face-contour-"));
  let points: FacePoint[];
  let faceSamples: FaceSamples | null = null;
  try {
    const imagePath = path.join(directory, "donor.png");
    await fs.writeFile(imagePath, donor, { mode: 0o600 });
    const { stdout } = await promisify(execFile)("/usr/bin/swift", [
      "-module-cache-path", path.join(tmpdir(), "stylify-face-swift-cache"),
      path.join(__dirname, "pearFaceContour.swift"), imagePath,
    ], { timeout: 60_000 });
    const measurement = JSON.parse(stdout);
    points = measurement.contour;
    const samples = measurement.samples;
    if (Array.isArray(samples) && samples.length === 3 && samples.every(
      point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite),
    )) {
      faceSamples = { eyes: [samples[0], samples[1]], mouth: samples[2] };
    }
    if (points.length < 9 || points.some(point => point.length !== 2 || !point.every(Number.isFinite))) {
      throw new Error("Incomplete face contour");
    }
  } catch {
    throw new Error("Head placement requires a usable jaw contour from local macOS Vision.");
  } finally {
    await fs.unlink(path.join(directory, "donor.png")).catch(() => {});
    await fs.rmdir(directory).catch(() => {});
  }
  const [chinX, chinY] = points.reduce((lowest, point) => point[1] > lowest[1] ? point : lowest);
  if (chinX < 420 || chinX > 615 || chinY < 190 || chinY > 330) {
    throw new Error("Donor jaw falls outside the supported framing.");
  }
  const left = chinX - 145;
  const right = chinX + 145;
  const jaw = points.map(([x, y]) => `${x},${y + 7}`).join(" ");
  return {
    shiftRight: Math.round(targetX - chinX),
    lift: Math.round(chinY - targetY),
    extractionPolygon: `${left},8 ${right},8 ${right},${chinY + 40} ${left},${chinY + 40}`,
    jawPolygon: jaw,
    chinY,
    faceSamples,
  };
}

function donorEnvelope(...polygons: string[]) {
  const shapes = polygons.map(points => `<polygon points="${points}" fill="white"/>`).join("");
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="black"/>${shapes}</svg>`
  );
  return sharp(svg).removeAlpha().greyscale();
}

async function buildRequestMask(registeredMask: Buffer, config: CompositeConfiguration) {
  const [seed, envelope] = await Promise.all([
    readNativePng(registeredMask, true),
    donorEnvelope(config.requestPolygon).raw().toBuffer(),
  ]);
  const alpha = Buffer.allocUnsafe(width * height);
  for (let i = 0; i < alpha.length; i++) {
    const editable = envelope[i] >= 128
      && (i < config.crownEnd * width || seed[i * 4 + 3] === 0);
    alpha[i] = editable ? 0 : 255;
  }
  return sharp({
    create: { width, height, channels: 3, background: "white" },
  }).joinChannel(alpha, { raw: { width, height, channels: 1 } }).png().toBuffer();
}

async function readNativePng(bytes: Buffer, requireAlpha = false) {
  const image = sharp(bytes);
  const metadata = await image.metadata();
  if (metadata.format !== "png" || metadata.width !== width || metadata.height !== height
    || (requireAlpha && !metadata.hasAlpha)) {
    throw new Error("Canonical head attachment requires native 1024 × 1536 PNGs.");
  }
  return image.toColourspace("srgb").ensureAlpha().raw().toBuffer();
}

export function compositeRectangleHead(template: Buffer, donor: Buffer): Promise<Buffer> {
  return compositeCanonicalHead("rectangle", template, donor);
}

export async function compositeCanonicalHead(
  preset: CompositePreset,
  template: Buffer,
  donor: Buffer,
  skinMask?: Buffer,
): Promise<Buffer> {
  const config = configurations[preset];
  const placement = await detectDonorGeometry(donor, config.chinTarget);
  const fixedMask = "extractionPolygon" in config ? config : null;
  const [base, head, matte, jawMatte, hairMatte] = await Promise.all([
    readNativePng(template, true),
    readNativePng(donor),
    donorEnvelope(fixedMask?.extractionPolygon ?? placement.extractionPolygon).blur(2.5).raw().toBuffer(),
    donorEnvelope(placement.jawPolygon).blur(3).raw().toBuffer(),
    config.hairPolygons ? donorEnvelope(...config.hairPolygons).blur(2).raw().toBuffer() : null,
  ]);
  if (skinMask) {
    const result = matchAvatarSkin(base, head, skinMask, width, height, placement.faceSamples, config.neckSamples);
    console.info(JSON.stringify({ event: "avatar_skin_color", preset, status: result.status }));
  }
  const output = Buffer.allocUnsafe(width * height * 3);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    const donorY = Math.max(0, Math.min(y + placement.lift, height - 1));
    const donorRow = donorY * width;
    const maskRow = fixedMask ? Math.min(y + fixedMask.maskLift, height - 1) * width : donorRow;
    // Above the body, blend over the opaque backdrop on both sides of the
    // template's sloped cut edge so that edge cannot slice through the crown.
    const crown = unit((config.crownEnd - y) / 35);
    const jawFade = unit((config.jawEnd - y) / 5);
    for (let x = 0; x < width; x++) {
      const pixel = row + x;
      const baseOffset = pixel * 4;
      const donorX = Math.max(0, Math.min(x - placement.shiftRight, width - 1));
      const donorPixel = donorRow + donorX;
      const alpha = base[baseOffset + 3] / 255;
      // Only the configured crown, chin and hair may cross the template edge.
      const jaw = (jawMatte[donorPixel] / 255) * jawFade;
      const maskPixel = fixedMask ? maskRow + Math.max(0, x - fixedMask.maskShiftRight) : donorPixel;
      // The measured jaw can extend past the preset mask. Preserve the face
      // there, while the preset still bounds the crown and unsegmented hair.
      const face = jawMatte[donorPixel] / 255;
      const strand = unit((155 - head[donorPixel * 4]) / 40) * unit((279 - y) / 6);
      const aboveJaw = unit((placement.chinY - 18 - donorY) / 12);
      const hair = (hairMatte?.[maskPixel] ?? 0) / 255;
      const sideHair = preset === "rectangle"
        ? unit((Math.abs(x - config.chinTarget[0]) - 42) / 12) * unit((272 - y) / 10)
        : hair;
      const lowerEdge = Math.max(face, aboveJaw, strand, sideHair);
      const maskedDonor = (matte[maskPixel] / 255) * lowerEdge;
      const donorAlpha = fixedMask ? Math.max(maskedDonor, face * jawFade) : maskedDonor;
      const foreground = Math.max(crown, jaw, hair);
      const headWeight = donorAlpha * (1 - alpha + alpha * foreground);
      const backgroundWeight = (1 - alpha) * (1 - donorAlpha);
      const baseWeight = alpha * (1 - donorAlpha * foreground);
      const gradient = unit((x - config.backgroundLeft) / (config.backgroundRight - config.backgroundLeft));
      for (let channel = 0; channel < 3; channel++) {
        const background = base[(row + config.backgroundLeft) * 4 + channel] * (1 - gradient)
          + base[(row + config.backgroundRight) * 4 + channel] * gradient;
        output[pixel * 3 + channel] = Math.round(
          base[baseOffset + channel] * baseWeight
          + background * backgroundWeight
          + head[donorPixel * 4 + channel] * headWeight
        );
      }
    }
  }
  return sharp(output, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

async function readPrivateFile(file: string | undefined) {
  if (!file || !path.isAbsolute(file)) throw new Error("Configure absolute private experiment paths.");
  const [repo, resolved] = await Promise.all([
    fs.realpath(path.resolve(__dirname, "../..")),
    fs.realpath(file),
  ]);
  if (resolved === repo || resolved.startsWith(repo + path.sep)) {
    throw new Error("Store the avatar experiment registry and images outside the repository.");
  }
  return fs.readFile(resolved);
}

function verifyChecksum(bytes: Buffer, expected: string) {
  if (createHash("sha256").update(bytes).digest("hex") !== expected) {
    throw new Error("Avatar experiment input checksum did not match.");
  }
}

export async function prepareCanonicalHeadComposite(
  preset: CompositePreset,
  client: OpenAI,
  model: string,
  photo: Awaited<ReturnType<typeof toFile>>,
  diagnostics?: GenerationDiagnostics,
) {
  if (process.platform !== "darwin") throw new Error("Experimental head placement requires macOS Vision.");
  await fs.access("/usr/bin/swift");
  const registryBytes = await readPrivateFile(process.env.STYLIFY_TEMPLATE_AVATAR_REGISTRY);
  const registry = JSON.parse(registryBytes.toString("utf8"));
  const config = configurations[preset];
  const entry = registry[preset];
  if (!entry?.template || !entry?.mask) throw new Error(`Configure the approved ${preset} template and request mask.`);
  const [template, requestMask] = await Promise.all([
    readPrivateFile(entry.template.path),
    readPrivateFile(entry.mask.path),
  ]);
  verifyChecksum(template, config.templateSha256);
  verifyChecksum(requestMask, entry.mask.sha256);
  await readNativePng(template, true);
  await readNativePng(requestMask, true);
  const { channels } = await sharp(requestMask).stats();
  if (channels[3].min !== 0 || channels[3].max !== 255) {
    throw new Error("The request mask must contain editable and protected pixels.");
  }
  const expandedMask = await buildRequestMask(requestMask, config);
  const [tempRoot, repo, publicDir] = await Promise.all([
    fs.realpath(tmpdir()),
    fs.realpath(path.resolve(__dirname, "../..")),
    fs.realpath(path.resolve(process.cwd(), "public")),
  ]);
  if ([repo, publicDir].some(dir => tempRoot === dir || tempRoot.startsWith(dir + path.sep))) {
    throw new Error("Store raw avatar responses in a private temporary directory outside the app.");
  }
  const rawDirectory = await fs.mkdtemp(path.join(tempRoot, `stylify-${preset}-raw-`));
  await fs.chmod(rawDirectory, 0o700);

  diagnostics?.stage("openai_request_started");
  const response = await client.withOptions({ maxRetries: 0 }).images.edit({
    model,
    image: [await toFile(template, `${preset}-template.png`, { type: "image/png" }), photo],
    mask: await toFile(expandedMask, `${preset}-head-mask.png`, { type: "image/png" }),
    prompt,
    size: "1024x1536",
    quality: "high",
    output_format: "png",
    n: 1,
  });
  diagnostics?.stage("openai_response_received");
  diagnostics?.stage("image_decoding");
  const encoded = response.data?.[0]?.b64_json;
  if (!encoded) throw new Error("OpenAI did not return an image.");
  const raw = Buffer.from(encoded, "base64");
  await fs.writeFile(path.join(rawDirectory, "raw.png"), raw, { flag: "wx", mode: 0o600 });
  let skinMask: Buffer | undefined;
  if (entry.skinMask) {
    try {
      const bytes = await readPrivateFile(entry.skinMask.path);
      verifyChecksum(bytes, entry.skinMask.sha256);
      skinMask = await readSkinMask(bytes, width, height);
    } catch {
      console.info(JSON.stringify({ event: "avatar_skin_color", preset, status: "invalid-mask" }));
    }
  } else {
    console.info(JSON.stringify({ event: "avatar_skin_color", preset, status: "missing-mask" }));
  }
  const composite = await compositeCanonicalHead(preset, template, raw, skinMask);
  diagnostics?.stage("image_decoded");
  return composite;
}
