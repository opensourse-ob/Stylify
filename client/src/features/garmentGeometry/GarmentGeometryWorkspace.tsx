import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import GarmentGeometryEditor from "./GarmentGeometryEditor";
import {
  applyWorkspaceCorrection,
  createCategoryTemplate,
  releaseObjectUrl,
  replaceObjectUrl,
  validatePngFile,
  validatePrototypeDimensions,
  type WorkspaceCategory,
  type WorkspaceFitIntent,
} from "./garmentGeometryWorkspaceModel";

const categories: readonly WorkspaceCategory[] = ["tops", "bottoms", "outerwear", "shoes"];
const fitIntents: readonly WorkspaceFitIntent[] = ["fitted", "regular", "relaxed", "oversized"];

export default function GarmentGeometryWorkspace() {
  const [itemName, setItemName] = useState("");
  const [category, setCategory] = useState<WorkspaceCategory>("tops");
  const [fitIntent, setFitIntent] = useState<WorkspaceFitIntent>("regular");
  const [geometry, setGeometry] = useState(() => createCategoryTemplate("tops"));
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [filename, setFilename] = useState<string | null>(null);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => () => releaseObjectUrl(objectUrlRef.current), []);

  const resetTemplate = (nextCategory = category) => setGeometry(createCategoryTemplate(nextCategory));

  const selectFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    const fileError = validatePngFile(file);
    if (fileError) {
      setError(fileError);
      return;
    }
    const nextUrl = replaceObjectUrl(objectUrlRef.current, file);
    objectUrlRef.current = nextUrl;
    setFilename(file.name);
    setDimensions(null);
    setImageUrl(null);
    setError(null);
    const probe = new Image();
    probe.onload = () => {
      if (objectUrlRef.current !== nextUrl) return;
      const nextDimensions = { width: probe.naturalWidth, height: probe.naturalHeight };
      setDimensions(nextDimensions);
      const dimensionError = validatePrototypeDimensions(nextDimensions.width, nextDimensions.height);
      if (dimensionError) {
        setError(dimensionError);
        releaseObjectUrl(nextUrl);
        objectUrlRef.current = null;
        return;
      }
      setImageUrl(nextUrl);
    };
    probe.onerror = () => {
      if (objectUrlRef.current !== nextUrl) return;
      setError("PNG could not be decoded.");
      releaseObjectUrl(nextUrl);
      objectUrlRef.current = null;
    };
    probe.src = nextUrl;
  };

  const profilePreview = useMemo(() => ({
    itemName,
    category,
    fitIntent,
    source: { filename, dimensions },
    coordinateSystemVersion: "garment-normalized-v1",
    geometry,
  }), [itemName, category, fitIntent, filename, dimensions, geometry]);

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
          {filename ? <div><b>File:</b> {filename}<br /><b>Dimensions:</b> {dimensions ? `${dimensions.width}×${dimensions.height}` : "reading…"}</div> : null}
          {error ? <div role="alert" style={{ color: "#a00" }}>{error}</div> : null}
          <button type="button" onClick={() => resetTemplate()}>Reset to template</button>
        </form>
        <div style={{ background: "repeating-conic-gradient(#fff 0 25%,#ddd 0 50%) 50%/24px 24px", maxWidth: 640 }}>
          {imageUrl ? <GarmentGeometryEditor
            imageUrl={imageUrl}
            imageAlt={itemName || filename || "Selected garment"}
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
