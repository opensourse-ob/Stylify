import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import GarmentGeometryEditor from "./GarmentGeometryEditor";
import {
  analyzeTopGarment, GarmentDraftSaveError, GarmentProposalRequestError, saveReviewedGarment,
} from "../../api/client";
import {
  applyWorkspaceCorrection,
  createCategoryTemplate,
  releaseObjectUrl,
  replaceObjectUrl,
  parseGarmentZIndex,
  upsertCorrection,
  validGarmentItemName,
  workspaceGeometryFromProposal,
  type GarmentProposalIdentity,
  type GarmentStyleTag,
  type SaveReviewedGarmentResult,
  type WorkspaceCategory,
  type WorkspaceFitIntent,
} from "./garmentGeometryWorkspaceModel";
import type { GarmentGeometryCorrection } from "./garmentGeometryEditorModel";
import {
  validateWearPng,
  type WearPngSourceMetadata,
  type WearPngValidationResult,
} from "./wearPngValidation";

const categories: readonly WorkspaceCategory[] = ["tops", "bottoms", "outerwear", "shoes"];
const fitIntents: readonly WorkspaceFitIntent[] = ["fitted", "regular", "relaxed", "oversized"];
const styleTags: readonly GarmentStyleTag[] = ["casual", "sport", "classic"];
type AnalysisState = "idle" | "analyzing" | "success" | "validation_error" | "unauthorized" | "forbidden" | "server_error";
type SaveState = "idle" | "saving" | "success" | "validation_error" | "unauthorized" | "forbidden" | "reconciliation" | "server_error";

export default function GarmentGeometryWorkspace() {
  const [itemName, setItemName] = useState("");
  const [category, setCategory] = useState<WorkspaceCategory>("tops");
  const [fitIntent, setFitIntent] = useState<WorkspaceFitIntent>("regular");
  const [selectedStyleTags, setSelectedStyleTags] = useState<readonly GarmentStyleTag[]>([]);
  const [zIndexInput, setZIndexInput] = useState("");
  const [universalFit, setUniversalFit] = useState(false);
  const [geometry, setGeometry] = useState(() => createCategoryTemplate("tops"));
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [validation, setValidation] = useState<WearPngValidationResult | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [proposalIdentity, setProposalIdentity] = useState<GarmentProposalIdentity | null>(null);
  const [proposalGeometry, setProposalGeometry] = useState<ReturnType<typeof createCategoryTemplate> | null>(null);
  const [corrections, setCorrections] = useState<readonly GarmentGeometryCorrection[]>([]);
  const [analysisState, setAnalysisState] = useState<AnalysisState>("idle");
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [savedResult, setSavedResult] = useState<SaveReviewedGarmentResult | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const validationRequestRef = useRef(0);
  const saveRequestRef = useRef(false);

  useEffect(() => () => {
    validationRequestRef.current += 1;
    releaseObjectUrl(objectUrlRef.current);
  }, []);

  const invalidateProposal = () => {
    setProposalIdentity(null);
    setProposalGeometry(null);
    setCorrections([]);
    setAnalysisState("idle");
    setSaveState("idle");
    setSavedResult(null);
  };
  const clearSavedResult = () => {
    setSaveState("idle");
    setSavedResult(null);
  };
  const resetTemplate = (nextCategory = category) => {
    if (proposalGeometry && nextCategory === "tops") {
      setGeometry(structuredClone(proposalGeometry));
      setCorrections([]);
      return;
    }
    setGeometry(createCategoryTemplate(nextCategory));
  };

  const selectFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    const requestId = ++validationRequestRef.current;
    releaseObjectUrl(objectUrlRef.current);
    objectUrlRef.current = null;
    setImageUrl(null);
    setValidation(null);
    setSelectedFile(null);
    invalidateProposal();
    setGeometry(createCategoryTemplate(category));
    const result = await validateWearPng(file);
    if (validationRequestRef.current !== requestId) return;
    setValidation(result);
    if (result.status !== "valid") return;
    const nextUrl = replaceObjectUrl(null, file);
    objectUrlRef.current = nextUrl;
    setImageUrl(nextUrl);
    setSelectedFile(file);
  };

  const analyzeGarment = async () => {
    if (!selectedFile || validation?.status !== "valid" || category !== "tops" ||
        analysisState === "analyzing" || saveState === "saving") return;
    clearSavedResult();
    setAnalysisState("analyzing");
    try {
      const response = await analyzeTopGarment(selectedFile, fitIntent);
      const proposed = workspaceGeometryFromProposal(response);
      setProposalIdentity(response.proposalIdentity);
      setProposalGeometry(structuredClone(proposed));
      setGeometry(proposed);
      setCorrections([]);
      setAnalysisState("success");
    } catch (error) {
      if (error instanceof GarmentProposalRequestError) {
        setAnalysisState(error.status === 400 ? "validation_error" : error.status === 401
          ? "unauthorized" : error.status === 403 ? "forbidden" : "server_error");
      } else setAnalysisState("server_error");
    }
  };

  const parsedZIndex = parseGarmentZIndex(zIndexInput);
  const catalogValid = category === "tops" && validGarmentItemName(itemName) &&
    selectedStyleTags.length > 0 && parsedZIndex !== null;
  const saveEnabled = Boolean(selectedFile && validation?.status === "valid" && proposalIdentity && catalogValid &&
    analysisState !== "analyzing" && saveState !== "saving");
  const saveGarment = async () => {
    if (!saveEnabled || !selectedFile || !proposalIdentity || parsedZIndex === null || saveRequestRef.current) return;
    saveRequestRef.current = true;
    setSaveState("saving");
    setSavedResult(null);
    try {
      const result = await saveReviewedGarment(selectedFile, {
        catalog: {
          name: itemName.trim(), category: "tops", styleTags: selectedStyleTags, zIndex: parsedZIndex,
          universalFit, fitIntent,
        },
        proposalIdentity,
        corrections,
      });
      setSavedResult(result);
      setSaveState("success");
    } catch (error) {
      if (error instanceof GarmentDraftSaveError) {
        setSaveState(error.kind === "validation" ? "validation_error"
          : error.kind === "server" ? "server_error" : error.kind);
      }
      else setSaveState("server_error");
    } finally {
      saveRequestRef.current = false;
    }
  };

  const sourceMetadata: WearPngSourceMetadata | null = validation?.status === "valid"
    ? validation.metadata
    : null;

  const profilePreview = useMemo(() => ({
    itemName,
    category,
    fitIntent,
    source: sourceMetadata ? {
      filename: sourceMetadata.filename,
      checksum: sourceMetadata.sha256,
      dimensions: { width: sourceMetadata.width, height: sourceMetadata.height },
      byteSize: sourceMetadata.byteSize,
      visiblePixelCount: sourceMetadata.visiblePixelCount,
      transparentPixelCount: sourceMetadata.transparentPixelCount,
      visiblePixelRatio: sourceMetadata.visiblePixelRatio,
      transparentPixelRatio: sourceMetadata.transparentPixelRatio,
    } : null,
    coordinateSystemVersion: "garment-normalized-v1",
    geometry,
    proposalIdentity,
    corrections,
  }), [itemName, category, fitIntent, sourceMetadata, geometry, proposalIdentity, corrections]);

  const analysisMessage = analysisState === "analyzing" ? "Analyzing garment…"
    : analysisState === "success" ? "Garment proposal ready."
    : analysisState === "validation_error" ? "The garment proposal input is invalid."
    : analysisState === "unauthorized" ? "Sign-in required."
    : analysisState === "forbidden" ? "Owner access required."
    : analysisState === "server_error" ? "Unable to analyze the garment."
    : null;
  const saveMessage = saveState === "saving" ? "Saving garment…"
    : saveState === "success" ? "Garment saved."
    : saveState === "validation_error" ? "The reviewed garment is stale or invalid. Analyze it again and review your edits."
    : saveState === "unauthorized" ? "Sign-in required."
    : saveState === "forbidden" ? "Owner access required."
    : saveState === "reconciliation" ? "Save outcome requires reconciliation. Do not retry automatically."
    : saveState === "server_error" ? "Unable to save the garment. Please try again later."
    : null;

  return (
    <main style={{ minHeight: "100vh", padding: 24, background: "#f5f1ea", color: "#2d241f", fontFamily: "system-ui" }}>
      <header style={{ marginBottom: 20 }}>
        <h1 style={{ margin: 0 }}>Garment geometry workspace</h1>
        <strong style={{ color: "#a33" }}>Local prototype — not saved</strong>
      </header>
      <section style={{ display: "grid", gridTemplateColumns: "minmax(240px, 320px) minmax(320px, 1fr) minmax(280px, 420px)", gap: 20, alignItems: "start" }}>
        <form style={{ display: "grid", gap: 14 }} onSubmit={(event) => event.preventDefault()}>
          <label>Item name<input required maxLength={120} value={itemName} onChange={(event) => {
            setItemName(event.target.value);
            clearSavedResult();
          }} style={{ display: "block", width: "100%" }} /></label>
          <label>Category<select value={category} onChange={(event) => {
            const next = event.target.value as WorkspaceCategory;
            setCategory(next);
            invalidateProposal();
            resetTemplate(next);
          }} style={{ display: "block", width: "100%" }}>{categories.map((value) => <option key={value} disabled={value !== "tops"}>{value}</option>)}</select></label>
          <label>Fit intent<select value={fitIntent} onChange={(event) => {
            setFitIntent(event.target.value as WorkspaceFitIntent);
            invalidateProposal();
            setGeometry(createCategoryTemplate(category));
          }} style={{ display: "block", width: "100%" }}>{fitIntents.map((value) => <option key={value}>{value}</option>)}</select></label>
          <fieldset style={{ margin: 0 }}>
            <legend>Style tags</legend>
            {styleTags.map((tag) => <label key={tag} style={{ display: "block" }}>
              <input type="checkbox" checked={selectedStyleTags.includes(tag)} onChange={(event) => {
                setSelectedStyleTags((current) => event.target.checked
                  ? [...current, tag]
                  : current.filter((value) => value !== tag));
                clearSavedResult();
              }} /> {tag}
            </label>)}
          </fieldset>
          <label>Z-index<input type="number" step="1" min="-100" max="100" value={zIndexInput} onChange={(event) => {
            setZIndexInput(event.target.value);
            clearSavedResult();
          }} style={{ display: "block", width: "100%" }} /></label>
          <label><input type="checkbox" checked={universalFit} onChange={(event) => {
            setUniversalFit(event.target.checked);
            clearSavedResult();
          }} /> Universal fit</label>
          <label>Transparent garment PNG<input type="file" accept="image/png,.png" onChange={selectFile} style={{ display: "block", width: "100%" }} /></label>
          {validation ? <div>
            <b>File:</b> {validation.metadata.filename ?? "—"}<br />
            <b>Dimensions:</b> {validation.metadata.width && validation.metadata.height
              ? `${validation.metadata.width}×${validation.metadata.height}` : "unavailable"}<br />
            <b>Bytes:</b> {validation.metadata.byteSize ?? "—"}<br />
            <b>SHA-256:</b> <span style={{ overflowWrap: "anywhere" }}>{validation.metadata.sha256 ?? "unavailable"}</span><br />
            <b>Visible pixels:</b> {validation.metadata.visiblePixelCount ?? "unavailable"}<br />
            <b>Transparent pixels:</b> {validation.metadata.transparentPixelCount ?? "unavailable"}<br />
            <b>Visible ratio:</b> {validation.metadata.visiblePixelRatio != null
              ? `${(validation.metadata.visiblePixelRatio * 100).toFixed(2)}%` : "unavailable"}<br />
            <b>Transparent ratio:</b> {validation.metadata.transparentPixelRatio != null
              ? `${(validation.metadata.transparentPixelRatio * 100).toFixed(2)}%` : "unavailable"}<br />
            <b>Status:</b> {validation.status}<br />
            <b>Error:</b> {validation.error ?? "none"}
          </div> : null}
          {validation?.error ? <div role="alert" style={{ color: "#a00" }}>{validation.error}</div> : null}
          {category !== "tops" ? <div role="status">Geometry analysis is not supported yet</div> : null}
          <button type="button" disabled={!selectedFile || validation?.status !== "valid" || category !== "tops" || analysisState === "analyzing" || saveState === "saving"} onClick={analyzeGarment}>Analyze garment</button>
          {analysisMessage ? <div role="status">{analysisMessage}</div> : null}
          <button type="button" disabled={!saveEnabled} onClick={saveGarment}>Save reviewed garment</button>
          {saveMessage ? <div role="status">{saveMessage}</div> : null}
          {saveState === "success" && savedResult ? <dl style={{ margin: 0 }}>
            <dt>Item ID</dt><dd>{savedResult.item.id}</dd>
            <dt>Item image URL</dt><dd>{savedResult.item.imageUrl}</dd>
            <dt>Draft ID</dt><dd>{savedResult.draft.id}</dd>
            <dt>Draft version</dt><dd>{savedResult.draft.version}</dd>
            <dt>Draft status</dt><dd>{savedResult.draft.status}</dd>
          </dl> : null}
          <button type="button" onClick={() => { resetTemplate(); clearSavedResult(); }}>Reset to template</button>
        </form>
        <div style={{ background: "repeating-conic-gradient(#fff 0 25%,#ddd 0 50%) 50%/24px 24px", maxWidth: 640 }}>
          {imageUrl ? <GarmentGeometryEditor
            imageUrl={imageUrl}
            imageAlt={itemName || sourceMetadata?.filename || "Selected garment"}
            contour={geometry.contour}
            pointAnchors={geometry.pointAnchors}
            segmentAnchors={geometry.segmentAnchors}
            onChange={(correction) => {
              setGeometry((current) => applyWorkspaceCorrection(current, correction));
              if (proposalIdentity) setCorrections((current) => upsertCorrection(current, correction));
              clearSavedResult();
            }}
          /> : <div style={{ padding: 40, lineHeight: 1.5 }}>Select a valid 1024×1536 transparent PNG to begin.</div>}
        </div>
        <pre style={{ margin: 0, padding: 14, maxHeight: "80vh", overflow: "auto", background: "#211c19", color: "#f7efe6", whiteSpace: "pre-wrap", fontSize: 12 }}>{JSON.stringify(profilePreview, null, 2)}</pre>
      </section>
    </main>
  );
}
