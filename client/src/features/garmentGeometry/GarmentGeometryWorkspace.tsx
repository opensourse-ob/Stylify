import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import GarmentGeometryEditor from "./GarmentGeometryEditor";
import {
  applyWorkspaceCorrection,
  createCategoryTemplate,
  releaseObjectUrl,
  replaceObjectUrl,
  type WorkspaceCategory,
  type WorkspaceFitIntent,
} from "./garmentGeometryWorkspaceModel";
import {
  validateWearPng,
  type WearPngSourceMetadata,
  type WearPngValidationResult,
} from "./wearPngValidation";

const categories: readonly WorkspaceCategory[] = ["tops", "bottoms", "outerwear", "shoes"];
const fitIntents: readonly WorkspaceFitIntent[] = ["fitted", "regular", "relaxed", "oversized"];

export default function GarmentGeometryWorkspace() {
  const [itemName, setItemName] = useState("");
  const [category, setCategory] = useState<WorkspaceCategory>("tops");
  const [fitIntent, setFitIntent] = useState<WorkspaceFitIntent>("regular");
  const [geometry, setGeometry] = useState(() => createCategoryTemplate("tops"));
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [validation, setValidation] = useState<WearPngValidationResult | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const validationRequestRef = useRef(0);

  useEffect(() => () => {
    validationRequestRef.current += 1;
    releaseObjectUrl(objectUrlRef.current);
  }, []);

  const resetTemplate = (nextCategory = category) => setGeometry(createCategoryTemplate(nextCategory));

  const selectFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    const requestId = ++validationRequestRef.current;
    releaseObjectUrl(objectUrlRef.current);
    objectUrlRef.current = null;
    setImageUrl(null);
    setValidation(null);
    const result = await validateWearPng(file);
    if (validationRequestRef.current !== requestId) return;
    setValidation(result);
    if (result.status !== "valid") return;
    const nextUrl = replaceObjectUrl(null, file);
    objectUrlRef.current = nextUrl;
    setImageUrl(nextUrl);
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
  }), [itemName, category, fitIntent, sourceMetadata, geometry]);

  return (
    <main style={{ minHeight: "100vh", padding: 24, background: "#f5f1ea", color: "#2d241f", fontFamily: "system-ui" }}>
      <header style={{ marginBottom: 20 }}>
        <h1 style={{ margin: 0 }}>Garment geometry workspace</h1>
        <strong style={{ color: "#a33" }}>Local prototype — not saved</strong>
      </header>
      <section style={{ display: "grid", gridTemplateColumns: "minmax(240px, 320px) minmax(320px, 1fr) minmax(280px, 420px)", gap: 20, alignItems: "start" }}>
        <form style={{ display: "grid", gap: 14 }} onSubmit={(event) => event.preventDefault()}>
          <label>Item name<input value={itemName} onChange={(event) => setItemName(event.target.value)} style={{ display: "block", width: "100%" }} /></label>
          <label>Category<select value={category} onChange={(event) => {
            const next = event.target.value as WorkspaceCategory;
            setCategory(next);
            resetTemplate(next);
          }} style={{ display: "block", width: "100%" }}>{categories.map((value) => <option key={value}>{value}</option>)}</select></label>
          <label>Fit intent<select value={fitIntent} onChange={(event) => setFitIntent(event.target.value as WorkspaceFitIntent)} style={{ display: "block", width: "100%" }}>{fitIntents.map((value) => <option key={value}>{value}</option>)}</select></label>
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
          <button type="button" onClick={() => resetTemplate()}>Reset to template</button>
        </form>
        <div style={{ background: "repeating-conic-gradient(#fff 0 25%,#ddd 0 50%) 50%/24px 24px", maxWidth: 640 }}>
          {imageUrl ? <GarmentGeometryEditor
            imageUrl={imageUrl}
            imageAlt={itemName || sourceMetadata?.filename || "Selected garment"}
            contour={geometry.contour}
            pointAnchors={geometry.pointAnchors}
            segmentAnchors={geometry.segmentAnchors}
            onChange={(correction) => setGeometry((current) => applyWorkspaceCorrection(current, correction))}
          /> : <div style={{ padding: 40, lineHeight: 1.5 }}>Select a valid 1024×1536 transparent PNG to begin.</div>}
        </div>
        <pre style={{ margin: 0, padding: 14, maxHeight: "80vh", overflow: "auto", background: "#211c19", color: "#f7efe6", whiteSpace: "pre-wrap", fontSize: 12 }}>{JSON.stringify(profilePreview, null, 2)}</pre>
      </section>
    </main>
  );
}
