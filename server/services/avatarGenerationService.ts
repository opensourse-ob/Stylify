import type { GenerationDiagnostics } from "./avatarGenerationDiagnostics";
import db, { pool } from "../db/connect";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { toFile } from "openai/uploads";
import openai from "../lib/openai";
import { getLatestReadyAvatarGeneration } from "./latestAvatarGeneration";
import { prepareCanonicalHeadComposite } from "./rectangleHeadComposite";

import type {
  AvatarGeneration,
  AvatarGenerationStatus,
  LayoutPreset,
} from "../types/avatarGeneration";

type BodyType = "rectangle" | "pear" | "hourglass" | "apple";

export const OPENAI_IMAGE_MODEL =
  process.env.OPENAI_IMAGE_MODEL || "gpt-image-2";

function getBodyDescription(bodyType: BodyType) {
  switch (bodyType) {
    case "apple":
      return "apple body shape: fuller midsection, softer waist definition, balanced legs";
    case "pear":
      return "pear body shape: narrower shoulders, fuller hips and thighs";
    case "hourglass":
      return "hourglass body shape: balanced shoulders and hips with defined waist";
    case "rectangle":
      return "rectangle body shape: balanced shoulders, waist, and hips with a straighter silhouette";
    default:
      return "natural balanced body shape";
  }
}

function buildFullBodyAvatarPrompt(bodyType: BodyType) {
  return `
Transform this uploaded user photo into a standardized realistic full-body avatar for a virtual try-on application.

Primary goal:
- create a full-body avatar of the same person from the uploaded photo
- preserve as much of the person's identity as possible
- the face should remain recognizably based on the uploaded person
- do not create a generic model face
- do not redesign the person's face

Preserve:
- facial features
- face shape
- eye shape and eye spacing
- eyebrow shape
- nose shape
- lip shape
- jawline
- skin tone
- age impression
- hair color
- hair style
- general appearance

Normalize everything into a consistent try-on template:
- ${getBodyDescription(bodyType)}
- front-facing
- full body visible from head to toes
- standing straight
- arms relaxed close to body
- hands visible
- legs straight
- feet visible
- symmetrical neutral pose
- realistic polished computer-generated look
- professional virtual fitting-room asset

Clothing:
- simple fitted beige athletic tank top
- fitted beige biker shorts
- barefoot
- clothing must be clearly visible as clothing
- no accessories
- no jewelry
- no jacket
- no jeans
- no skirt
- no outerwear
- no swimsuit
- no underwear
- no lingerie
- no revealing outfit

Background:
- clean warm off-white or very light beige background
- no props
- no background scene
- no text
- no watermark

Do not crop the body.
Do not rotate the pose.
Do not add props.
Do not change the person into someone else.
`.trim();
}

// export async function generateAvatarFromPhoto({
//   generationId,
//   sourceImagePath,
// }: {
//   generationId: number;
//   sourceImagePath: string;
// }) {
//   const imageFile = await fs.readFile(sourceImagePath);

//   const prompt = `
// Transform this uploaded user photo into a standardized full-body avatar for a virtual try-on application.

// Keep as much of the person's identity as possible:
// - facial features
// - hair color
// - hair style
// - general appearance

// But normalize everything into a consistent try-on template:
// - front-facing
// - full body visible from head to toes
// - standing straight
// - arms relaxed close to body
// - symmetrical pose
// - clean white background
// - realistic polished computer-generated look

// Clothing:
// - simple fitted beige athletic tank top
// - fitted biker shorts
// - barefoot
// - no accessories
// - no jewelry
// - no jacket
// - no jeans
// - no skirt
// - no outerwear

// Do not crop the body.
// Do not rotate the pose.
// Do not add props or background scene.
// `.trim();

//   const result = await openai.images.edit({
//     model: "gpt-image-1.5",
//     image: new File([imageFile], "avatar-photo.png", { type: "image/png" }),
//     prompt,
//     size: "1024x1536",
//     quality: "high",
//     output_format: "png",
//     input_fidelity: "high",
//   });

//   const b64 = result.data?.[0]?.b64_json;
//   if (!b64) {
//     throw new Error("OpenAI edit did not return image data");
//   }

//   const buffer = Buffer.from(b64, "base64");

//   const outputDir = path.resolve(process.cwd(), "public", "generated-avatars");
//   await fs.mkdir(outputDir, { recursive: true });

//   const filename = `avatar-${generationId}-from-photo.png`;
//   const filePath = path.join(outputDir, filename);

//   await fs.writeFile(filePath, buffer);

//   return {
//     imageUrl: `/generated-avatars/${filename}`,
//   };
// }

export async function generateAvatarFromPhoto({
  generationId,
  sourceImagePath,
  bodyType,
  diagnostics,
}: {
  generationId: number;
  sourceImagePath: string;
  bodyType: BodyType;
  diagnostics?: GenerationDiagnostics;
}): Promise<{ imageUrl: string; outputPath: string; skinToneHex: string | null }> {
  diagnostics?.stage("reference_image_preparing");
  const publicDir = path.resolve(process.cwd(), "public");
  const outputDir = path.join(publicDir, "generated-avatars");

  await fs.mkdir(outputDir, { recursive: true });

  const rawBuffer = await fs.readFile(sourceImagePath);

  const normalizedPhotoBuffer = await sharp(rawBuffer)
    .rotate()
    .resize(1024, 1024, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .png()
    .toBuffer();

  const photoFile = await toFile(normalizedPhotoBuffer, "reference-photo.png", {
    type: "image/png",
  });

  if (process.env.NODE_ENV !== "production" && (
    (bodyType === "rectangle" && process.env.STYLIFY_ENABLE_RECTANGLE_HEAD_COMPOSITE === "true")
    || (bodyType === "apple" && process.env.STYLIFY_ENABLE_APPLE_HEAD_COMPOSITE === "true")
    || (bodyType === "pear" && process.env.STYLIFY_ENABLE_PEAR_HEAD_COMPOSITE === "true")
  )) {
    const composite = await prepareCanonicalHeadComposite(bodyType, openai, OPENAI_IMAGE_MODEL, photoFile, diagnostics);
    const outputFileName = `avatar-${generationId}.png`;
    const outputPath = path.join(outputDir, outputFileName);
    diagnostics?.stage("png_persisting");
    await fs.writeFile(outputPath, composite, { flag: "wx" });
    diagnostics?.stage("png_persisted");
    return { imageUrl: `/generated-avatars/${outputFileName}`, outputPath, skinToneHex: null };
  }

  diagnostics?.stage("openai_request_started");
  const result = await openai.images.edit({
  model: OPENAI_IMAGE_MODEL,
  image: photoFile,
  prompt: buildFullBodyAvatarPrompt(bodyType),
  size: "1024x1536",
  quality: "high",
  output_format: "png",
});

  diagnostics?.stage("openai_response_received");
  diagnostics?.stage("image_decoding");
  const b64 = result.data?.[0]?.b64_json;

  if (!b64) {
    throw new Error("OpenAI did not return an image.");
  }

  const generatedBuffer = Buffer.from(b64, "base64");

  diagnostics?.stage("image_decoded");
  const outputFileName = `avatar-${generationId}.png`;
  const outputPath = path.join(outputDir, outputFileName);

  diagnostics?.stage("png_persisting");
  await sharp(generatedBuffer)
    .resize(1024, 1536, {
      fit: "contain",
      background: { r: 255, g: 255, b: 255, alpha: 0 },
    })
    .png()
    .toFile(outputPath);

  diagnostics?.stage("png_persisted");
  return {
    imageUrl: `/generated-avatars/${outputFileName}`,
    outputPath,
    skinToneHex: null,
  };
}

export async function createAvatarGenerationWithinMonthlyLimit(
  input: AvatarGeneration,
  limit: number
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [input.userProfileId]);
    // Every row consumes quota, including pending and failed attempts. This is
    // deliberately conservative and prevents retries of one ID bypassing quota.
    const countResult = await client.query(
      `SELECT COUNT(*)::int AS count
       FROM avatar_generations
       WHERE user_profile_id = $1
         AND created_at >= date_trunc('month', NOW())`,
      [input.userProfileId]
    );
    if ((countResult.rows[0]?.count ?? 0) >= limit) {
      await client.query("ROLLBACK");
      return null;
    }
    const result = await client.query(
      `INSERT INTO avatar_generations
        (user_profile_id, prompt_version, model, status, image_url, layout_preset)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [input.userProfileId, input.promptVersion, input.model, input.status,
       input.imageUrl ?? null, input.layoutPreset ?? null]
    );
    await client.query("COMMIT");
    return result.rows[0];
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function claimPendingAvatarGeneration(id: number, userProfileId: string) {
  const result = await db.query(
    `UPDATE avatar_generations
     SET status = 'processing', updated_at = NOW()
     WHERE id = $1 AND user_profile_id = $2 AND status = 'pending'
     RETURNING *`,
    [id, userProfileId]
  );
  return result.rows[0] ?? null;
}

export async function persistReadyGenerationAndActiveAvatar(
  id: number,
  userProfileId: string,
  imageUrl: string,
  layoutPreset?: string | null
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const generationResult = await client.query(
      `UPDATE avatar_generations
       SET status = 'ready', image_url = $1,
           layout_preset = COALESCE($2, layout_preset), updated_at = NOW()
       WHERE id = $3 AND user_profile_id = $4 AND status = 'processing'
       RETURNING *`,
      [imageUrl, layoutPreset ?? null, id, userProfileId]
    );
    if (!generationResult.rows[0]) throw new Error("Generation was not processing");

    await client.query(
      `UPDATE avatars SET is_active = false WHERE user_id = $1 AND is_active = true`,
      [userProfileId]
    );
    await client.query(
      `INSERT INTO avatars (user_id, image_url, is_active)
       VALUES ($1, $2, true)`,
      [userProfileId, imageUrl]
    );
    await client.query("COMMIT");
    return generationResult.rows[0];
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function getAvatarGenerationByIdForUser(
  id: number,
  userProfileId: string
) {
  const result = await db.query(
    `SELECT * FROM avatar_generations
     WHERE id = $1 AND user_profile_id = $2`,
    [id, userProfileId]
  );

  return result.rows[0] ?? null;
}

export async function getLatestAvatarGenerationByUserProfileId(userProfileId: string) {
  return getLatestReadyAvatarGeneration(db, userProfileId);
}

export async function updateAvatarGenerationById(
  id: number,
  userProfileId: string,
  updates: {
    status?: AvatarGenerationStatus;
    imageUrl?: string | null;
    layoutPreset?: LayoutPreset | null;
  }
) {
  const result = await db.query(
    `UPDATE avatar_generations
     SET
       status        = COALESCE($1, status),
       image_url     = COALESCE($2, image_url),
       layout_preset = COALESCE($3, layout_preset),
       updated_at    = NOW()
     WHERE id = $4 AND user_profile_id = $5
     RETURNING *`,
    [
      updates.status ?? null,
      updates.imageUrl ?? null,
      updates.layoutPreset ?? null,
      id,
      userProfileId,
    ]
  );

  return result.rows[0] ?? null;
};

export async function countAvatarGenerationsThisMonth(userProfileId: string) {
  const result = await db.query(
    `
      SELECT COUNT(*)::int AS count
      FROM avatar_generations
      WHERE user_profile_id = $1
        AND created_at >= date_trunc('month', NOW())
    `,
    [userProfileId]
  );

  return result.rows[0]?.count ?? 0;
}
