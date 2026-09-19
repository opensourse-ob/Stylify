export type AvatarGenerationStatus = "pending" | "processing" | "ready" | "failed";

export type LayoutPreset = "slim" | "average" | "curvy";

export type AvatarGeneration = {
  id?: number;
  userProfileId: string;
  promptVersion: string;
  model: string;
  status: AvatarGenerationStatus;
  imageUrl?: string | null;
  layoutPreset?: LayoutPreset | null;
  createdAt?: string;
  updatedAt?: string;
};
