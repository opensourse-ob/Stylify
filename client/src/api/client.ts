import { supabase } from "../lib/supabase";
import { ensureProfile } from "../services/profileRecovery";
import { normalizeStyleSelection } from "../services/onboardingWorkflow";
import { buildCatalogQuery } from "../features/outfit/catalogState";
import type {
  SavedOutfit,
  SaveOutfitPayload,
} from "../features/outfit/savedOutfits";
import type {
  GarmentProposalResponse,
  SaveReviewedGarmentPayload,
  SaveReviewedGarmentResult,
  WorkspaceFitIntent,
} from "../features/garmentGeometry/garmentGeometryWorkspaceModel";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:3000";

type GetOutfitSimpleParams = {
  style: "all" | "casual" | "sport" | "classic";
  limit?: number;
  signal?: AbortSignal;
};

export async function getOutfitSimple(params: GetOutfitSimpleParams) {
  const query = buildCatalogQuery(params.style, params.limit);
  const suffix = query ? `?${query}` : "";
  const res = await fetch(`${API_BASE}/api/outfits/simple${suffix}`, {
    signal: params.signal,
  });

  if (!res.ok) {
    throw new Error(`getOutfitSimple failed: ${res.status}`);
  }

  return res.json();
}

async function authenticatedFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  const { data, error } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token;

  if (error || !accessToken) {
    throw new Error("Your session has expired. Please sign in again.");
  }

  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);

  const response = await fetch(input, { ...init, headers });
  if (response.status === 401) {
    throw new Error("Your session has expired. Please sign in again.");
  }
  if (response.status === 403) {
    throw new Error("You do not have permission to access this resource.");
  }
  return response;
}

export class GarmentProposalRequestError extends Error {
  constructor(readonly status: number) {
    super(`Garment proposal request failed: ${status}`);
  }
}

export async function analyzeTopGarment(file: File, fitIntent: WorkspaceFitIntent) {
  const formData = new FormData();
  formData.append("wearPng", file);
  formData.append("payload", JSON.stringify({ category: "tops", fitIntent }));
  let response: Response;
  try {
    response = await authenticatedFetch(`${API_BASE}/api/owner/garment-draft-proposals`, {
      method: "POST",
      body: formData,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("sign in")) throw new GarmentProposalRequestError(401);
    if (message.includes("permission")) throw new GarmentProposalRequestError(403);
    throw error;
  }
  if (!response.ok) throw new GarmentProposalRequestError(response.status);
  return response.json() as Promise<GarmentProposalResponse>;
}

export class GarmentDraftSaveError extends Error {
  constructor(
    readonly kind: "validation" | "unauthorized" | "forbidden" | "reconciliation" | "server",
    readonly status: number,
  ) {
    super(`Garment draft save failed: ${status}`);
  }
}

export async function saveReviewedGarment(file: File, payload: SaveReviewedGarmentPayload) {
  const formData = new FormData();
  formData.append("wearPng", file);
  formData.append("payload", JSON.stringify(payload));
  let response: Response;
  try {
    response = await authenticatedFetch(`${API_BASE}/api/owner/garment-drafts`, {
      method: "POST",
      body: formData,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("sign in")) throw new GarmentDraftSaveError("unauthorized", 401);
    if (message.includes("permission")) throw new GarmentDraftSaveError("forbidden", 403);
    throw new GarmentDraftSaveError("server", 0);
  }
  const body = await response.json().catch(() => null) as SaveReviewedGarmentResult | null;
  if (response.status === 503 && body?.do_not_retry === true) {
    throw new GarmentDraftSaveError("reconciliation", response.status);
  }
  if (!response.ok) {
    const kind = response.status === 400 ? "validation"
      : response.status === 401 ? "unauthorized"
      : response.status === 403 ? "forbidden"
      : "server";
    throw new GarmentDraftSaveError(kind, response.status);
  }
  if (!body?.item?.id || !body.item.imageUrl || !body.draft?.id ||
      !Number.isInteger(body.draft.version) || !body.draft.status) {
    throw new GarmentDraftSaveError("server", response.status);
  }
  return body;
}

export async function saveOutfit(payload: SaveOutfitPayload) {
  const response = await authenticatedFetch(`${API_BASE}/api/saved-outfits`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error("We couldn’t save this outfit. Please try again.");
  return response.json() as Promise<SavedOutfit>;
}

export async function listSavedOutfits() {
  const response = await authenticatedFetch(`${API_BASE}/api/saved-outfits`);
  if (!response.ok) throw new Error("We couldn’t load your saved outfits.");
  return response.json() as Promise<SavedOutfit[]>;
}

export async function getSavedOutfit(outfitId: string) {
  const response = await authenticatedFetch(`${API_BASE}/api/saved-outfits/${outfitId}`);
  if (!response.ok) throw new Error("We couldn’t open this outfit. Please try again.");
  return response.json() as Promise<SavedOutfit>;
}

export async function deleteSavedOutfit(outfitId: string) {
  const response = await authenticatedFetch(`${API_BASE}/api/saved-outfits/${outfitId}`, {
    method: "DELETE",
  });
  if (!response.ok) throw new Error("We couldn’t delete this outfit. Please try again.");
}

export async function getLatestAvatarGeneration(userId: string) {
  const res = await authenticatedFetch(
    `${API_BASE}/api/avatar-generations/user/${userId}/latest`
  );

  if (!res.ok) {
    throw new Error(`getLatestAvatarGeneration failed: ${res.status}`);
  }

  return res.json();
}

export async function uploadAvatarPhoto(userId: string, file: File) {
  const formData = new FormData();
  formData.append("photo", file);

  const url = `${API_BASE}/api/avatar-photo/user/${userId}/upload-photo`;

  const res = await authenticatedFetch(url, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    throw new Error(`Photo upload failed: ${res.status}`);
  }

  return res.json();
}

export async function createAvatarGeneration(userId: string) {
  const url = `${API_BASE}/api/avatar-generations/user/${userId}`;

  const res = await authenticatedFetch(url, {
    method: "POST",
  });

  if (!res.ok) {
    throw new Error(`Avatar creation failed: ${res.status}`);
  }

  return res.json();
}

export async function generateAvatarFromPhoto(
  avatarId: number,
  bodyType: "rectangle" | "pear" | "hourglass" | "apple"
) {
  const res = await authenticatedFetch(
    `${API_BASE}/api/avatar-generations/${avatarId}/generate-from-photo`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ bodyType }),
    }
  );

  if (!res.ok) {
  const errorData = await res.json().catch(() => null);

  if (res.status === 429) {
    throw new Error(
      errorData?.error ||
        "You’ve reached your monthly avatar generation limit. Please try again next month."
    );
  }

  throw new Error(
    errorData?.error || `Avatar generation failed. Please try again.`
  );
}

  return res.json();
}

export async function getAvatarImageObjectUrl(avatarId: number) {
  const response = await authenticatedFetch(
    `${API_BASE}/api/avatar-generations/${avatarId}/image`
  );
  if (!response.ok) {
    throw new Error(`Avatar image request failed: ${response.status}`);
  }
  return URL.createObjectURL(await response.blob());
}

export async function getAvatarUsage(userId: string) {
  const response = await authenticatedFetch(`${API_BASE}/api/avatar-generations/user/${userId}/usage`);

  if (!response.ok) {
    const errorData = await response.json().catch(() => null);
    throw new Error(errorData?.error || "Failed to load avatar usage.");
  }

  return response.json() as Promise<{
    used: number;
    limit: number;
    remaining: number;
  }>;
}

async function readProfile(userId: string) {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data;
}

async function createProfile(userId: string) {
  const { data, error } = await supabase
    .from("profiles")
    .insert({
      id: userId,
    })
    .select()
    .single();

  if (error) {
    throw error;
  }

  return data;
}

export async function getProfile(userId: string) {
  const { data, error } = await supabase.auth.getSession();
  const sessionUserId = data.session?.user.id;
  if (error || !sessionUserId) throw new Error("Authentication required");
  if (sessionUserId !== userId) throw new Error("Profile access is forbidden");

  return ensureProfile(sessionUserId, {
    read: readProfile,
    create: createProfile,
  });
}

export async function updateProfile(
  userId: string,
  profile: {
    display_name?: string;
    body_type?: string;
    fit_preference?: string;
    onboarding_completed?: boolean;
  }
) {
  const { data, error } = await supabase
    .from("profiles")
    .update(profile)
    .eq("id", userId)
    .select()
    .single();

  if (error) {
    throw error;
  }

  return data;
};

async function upsertStylePreferences(userId: string, styles: string[]) {
  const rows = styles.map((style) => ({
    user_id: userId,
    style,
  }));

  const { data, error } = await supabase
    .from("user_style_preferences")
    .upsert(rows, { onConflict: "user_id,style", ignoreDuplicates: true })
    .select();

  if (error) {
    throw error;
  }

  return data;
};

export async function getStylePreferences(userId: string) {
  const { data, error } = await supabase
    .from("user_style_preferences")
    .select("style")
    .eq("user_id", userId);

  if (error) throw error;

  return (data ?? []).map((row) => row.style);
}

async function deleteStylePreferences(userId: string, styles: string[]) {
  if (styles.length === 0) return;
  const { error } = await supabase
    .from("user_style_preferences")
    .delete()
    .eq("user_id", userId)
    .in("style", styles);

  if (error) {
    throw error;
  }
}

export async function syncStylePreferences(userId: string, styles: string[]) {
  const selectedStyles = normalizeStyleSelection(styles);
  if (selectedStyles.length === 0) {
    throw new Error("At least one style preference is required");
  }

  const existingStyles = await getStylePreferences(userId);
  await upsertStylePreferences(userId, selectedStyles);

  const selected = new Set(selectedStyles);
  const stylesToDelete = existingStyles.filter((style) => !selected.has(style));
  await deleteStylePreferences(userId, stylesToDelete);
}

export async function saveOnboardingProgress(
  userId: string,
  data: {
    display_name: string;
    body_type: string;
    fit_preference: string;
  }
) {
  return updateProfile(userId, {
    display_name: data.display_name,
    body_type: data.body_type,
    fit_preference: data.fit_preference,
    onboarding_completed: false,
  });
}

export async function markOnboardingComplete(userId: string) {
  return updateProfile(userId, { onboarding_completed: true });
}
