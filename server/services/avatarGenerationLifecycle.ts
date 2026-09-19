type Generation = {
  id: number;
  status: "pending" | "processing" | "ready" | "failed";
  image_url?: string | null;
  layout_preset?: string | null;
};

type GeneratedImage = {
  imageUrl: string;
  outputPath: string;
  skinToneHex: string | null;
};

export type GenerationAttemptResult =
  | { kind: "ready"; generation: Generation; replayed: boolean; skinToneHex?: string | null }
  | { kind: "processing" }
  | { kind: "failed" }
  | { kind: "not-found" };

export async function runAvatarGenerationAttempt(
  id: number,
  userId: string,
  bodyType: "rectangle" | "pear" | "hourglass" | "apple",
  dependencies: {
    find: (id: number, userId: string) => Promise<Generation | null>;
    claim: (id: number, userId: string) => Promise<Generation | null>;
    getSourceImagePath: (userId: string) => Promise<string | null>;
    generate: (input: {
      generationId: number;
      sourceImagePath: string;
      bodyType: "rectangle" | "pear" | "hourglass" | "apple";
    }) => Promise<GeneratedImage>;
    persistReady: (
      id: number,
      userId: string,
      generated: GeneratedImage,
      layoutPreset?: string | null
    ) => Promise<Generation>;
    markFailed: (id: number, userId: string) => Promise<void>;
    removeGeneratedFile: (outputPath: string) => Promise<void>;
  }
): Promise<GenerationAttemptResult> {
  const current = await dependencies.find(id, userId);
  if (!current) return { kind: "not-found" };
  if (current.status === "ready") return { kind: "ready", generation: current, replayed: true };
  if (current.status === "processing") return { kind: "processing" };
  if (current.status === "failed") return { kind: "failed" };

  const claimed = await dependencies.claim(id, userId);
  if (!claimed) {
    const winner = await dependencies.find(id, userId);
    if (!winner) return { kind: "not-found" };
    if (winner.status === "ready") return { kind: "ready", generation: winner, replayed: true };
    return { kind: winner.status === "failed" ? "failed" : "processing" };
  }

  let generated: GeneratedImage | null = null;
  try {
    const sourceImagePath = await dependencies.getSourceImagePath(userId);
    if (!sourceImagePath) throw new Error("REFERENCE_PHOTO_MISSING");
    generated = await dependencies.generate({ generationId: id, sourceImagePath, bodyType });
    const persisted = await dependencies.persistReady(
      id,
      userId,
      generated,
      claimed.layout_preset
    );
    return {
      kind: "ready",
      generation: persisted,
      replayed: false,
      skinToneHex: generated.skinToneHex,
    };
  } catch (error) {
    if (generated) await dependencies.removeGeneratedFile(generated.outputPath).catch(() => {});
    await dependencies.markFailed(id, userId).catch(() => {});
    throw error;
  }
}
