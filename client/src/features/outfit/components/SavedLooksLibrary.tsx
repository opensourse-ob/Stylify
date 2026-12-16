import { useEffect, useMemo, useState } from "react";
import type { BodyPreset } from "../../../config/bodyPresets";
import { resolveCatalogImagePath } from "../../../config/overlayPlacements";
import { resolveCatalogDisplayName } from "../catalogDisplayNames";
import {
  reopenSavedOutfit,
  selectAvailableSavedOutfitId,
  type SavedOutfit,
} from "../savedOutfits";
import OutfitPreview from "./OutfitPreview";

type Props = {
  outfits: SavedOutfit[];
  loading: boolean;
  error: string;
  avatarUrl: string;
  bodyPreset: BodyPreset;
  wearingId: string | null;
  deletingIds: Set<string>;
  onClose: () => void;
  onWear: (outfitId: string) => Promise<boolean>;
  onDelete: (outfitId: string) => Promise<boolean>;
};

export default function SavedLooksLibrary({
  outfits,
  loading,
  error,
  avatarUrl,
  bodyPreset,
  wearingId,
  deletingIds,
  onClose,
  onWear,
  onDelete,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(() => outfits[0]?.id ?? null);
  const [deleteCandidateId, setDeleteCandidateId] = useState<string | null>(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    setSelectedId((current) => selectAvailableSavedOutfitId(outfits, current));
  }, [outfits]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (deleteCandidateId) setDeleteCandidateId(null);
      else onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [deleteCandidateId, onClose]);

  const selected = outfits.find((outfit) => outfit.id === selectedId) ?? null;
  const preview = useMemo(
    () => selected ? reopenSavedOutfit(selected) : { selected: {}, unavailableSlots: [] },
    [selected]
  );
  const deleting = deleteCandidateId ? deletingIds.has(deleteCandidateId) : false;

  async function confirmDelete() {
    if (!deleteCandidateId || deleting) return;
    const deleted = await onDelete(deleteCandidateId);
    if (deleted) setDeleteCandidateId(null);
  }

  return (
    <div className="saved-looks-overlay" role="dialog" aria-modal="true" aria-label="Saved Looks">
      <div className="saved-looks-shell">
        <header className="saved-looks-header">
          <div>
            <div className="saved-looks-eyebrow">Your wardrobe</div>
            <h2>Saved Looks</h2>
          </div>
          <button className="saved-looks-close" type="button" onClick={onClose}>
            Close
          </button>
        </header>

        {error && <p className="saved-looks-error">{error}</p>}

        {loading ? (
          <div className="saved-looks-empty">Loading saved looks...</div>
        ) : outfits.length === 0 ? (
          <div className="saved-looks-empty">
            <h3>No saved looks yet</h3>
            <p>Select clothing in the fitting room, then choose Save Look.</p>
          </div>
        ) : (
          <div className="saved-looks-layout">
            <section className="saved-looks-list" aria-label="Saved look list">
              {outfits.map((outfit, index) => {
                const unavailable = outfit.items.filter((item) => !item.item).length;
                return (
                  <button
                    type="button"
                    key={outfit.id}
                    className={`saved-look-card${selectedId === outfit.id ? " is-selected" : ""}`}
                    onClick={() => setSelectedId(outfit.id)}
                  >
                    <span className="saved-look-card-title">Look {index + 1}</span>
                    <span className="saved-look-thumbnails">
                      {outfit.items.map((savedItem) => savedItem.item ? (
                        <img
                          key={savedItem.slot}
                          src={resolveCatalogImagePath(savedItem.item)}
                          alt=""
                        />
                      ) : (
                        <span key={savedItem.slot} className="saved-look-unavailable-dot" title={`${savedItem.slot} unavailable`} />
                      ))}
                    </span>
                    <span className="saved-look-card-meta">
                      {outfit.items.length} {outfit.items.length === 1 ? "item" : "items"}
                      {unavailable > 0 ? ` · ${unavailable} unavailable` : ""}
                    </span>
                  </button>
                );
              })}
            </section>

            <section className="saved-look-preview" aria-label="Selected saved look preview">
              {selected && (
                <OutfitPreview
                  avatarUrl={avatarUrl}
                  selectedBySlot={preview.selected}
                  layerOrder={["shoes", "bottom", "top", "outerwear"]}
                  width={420}
                  height={630}
                  bodyPreset={bodyPreset}
                />
              )}
            </section>

            <aside className="saved-look-summary">
              <h3>Selected Look</h3>
              <div className="saved-look-items">
                {selected?.items.map((savedItem) => (
                  <div className="saved-look-item-row" key={savedItem.slot}>
                    {savedItem.item ? (
                      <img src={resolveCatalogImagePath(savedItem.item)} alt="" />
                    ) : (
                      <div className="saved-look-item-placeholder">Unavailable</div>
                    )}
                    <div>
                      <strong>{savedItem.slot}</strong>
                      <span>{savedItem.item ? resolveCatalogDisplayName(savedItem.item) : "Item no longer available"}</span>
                    </div>
                  </div>
                ))}
              </div>
              {preview.unavailableSlots.length > 0 && (
                <p className="saved-look-notice">
                  Some items are no longer available. The remaining items can still be worn.
                </p>
              )}
              <div className="saved-look-actions">
                <button
                  type="button"
                  className="saved-look-wear"
                  disabled={!selected || wearingId !== null}
                  onClick={() => selected && void onWear(selected.id)}
                >
                  {wearingId === selected?.id ? "Opening..." : "Wear This Look"}
                </button>
                <button
                  type="button"
                  className="saved-look-delete"
                  disabled={!selected || deletingIds.has(selected.id)}
                  onClick={() => selected && setDeleteCandidateId(selected.id)}
                >
                  Delete
                </button>
              </div>
            </aside>
          </div>
        )}
      </div>

      {deleteCandidateId && (
        <div className="saved-look-confirm-backdrop" role="presentation">
          <div className="saved-look-confirm" role="alertdialog" aria-modal="true" aria-labelledby="delete-look-title">
            <h3 id="delete-look-title">Delete saved look?</h3>
            <p>This saved look will be removed from your library. Your currently worn clothing will not change.</p>
            <div>
              <button type="button" autoFocus onClick={() => setDeleteCandidateId(null)} disabled={deleting}>
                Cancel
              </button>
              <button type="button" className="is-danger" onClick={() => void confirmDelete()} disabled={deleting}>
                {deleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
