export type OnboardingProgress = {
  displayName: string;
  bodyType: string;
  fitPreference: string;
  styles: string[];
};

export function normalizeStyleSelection(styles: string[]) {
  return [...new Set(styles.map((style) => style.trim().toLowerCase()).filter(Boolean))];
}

export async function runOnboardingWorkflow(
  progress: OnboardingProgress,
  operations: {
    saveProgress: (progress: OnboardingProgress) => Promise<void>;
    syncStyles: (styles: string[]) => Promise<void>;
    generateAndPersistAvatar: () => Promise<void>;
    markComplete: () => Promise<void>;
  }
) {
  const normalizedProgress = {
    ...progress,
    styles: normalizeStyleSelection(progress.styles),
  };

  await operations.saveProgress(normalizedProgress);
  await operations.syncStyles(normalizedProgress.styles);
  await operations.generateAndPersistAvatar();
  await operations.markComplete();
}
