import { useState } from "react";
import { createRoot } from "react-dom/client";
import ItemCard from "../features/outfit/components/ItemCard";
import OutfitPreview from "../features/outfit/components/OutfitPreview";
import type { SelectedBySlot, Slot } from "../features/outfit/types";
import { demoCatalog } from "./catalog";
import "./styles.css";

const sections = [
  { slot: "top", label: "Tops" },
  { slot: "bottom", label: "Bottoms" },
  { slot: "outerwear", label: "Outerwear" },
  { slot: "shoes", label: "Shoes" },
] as const;
const layerOrder: Slot[] = ["shoes", "bottom", "top", "outerwear"];
const starter: SelectedBySlot = {};
for (const item of demoCatalog) {
  if (["gray_sweater", "bottom_001", "black_wavy_sole_sneakers"].includes(item.id)) {
    starter[item.category] = item;
  }
}

function Demo() {
  const [slot, setSlot] = useState<Slot>("top");
  const [outfit, setOutfit] = useState<SelectedBySlot>(starter);

  return (
    <main>
      <header>
        <span className="brand">Stylify</span>
        <a href="https://github.com/opensourse-ob/Stylify">View source</a>
      </header>
      <div className="layout">
        <section className="preview" aria-label="Outfit preview">
          <OutfitPreview avatarUrl="/rectangle_type.png" bodyPreset="rectangle" selectedBySlot={outfit}
            layerOrder={layerOrder} width={430} height={645} />
        </section>
        <section className="wardrobe" aria-labelledby="demo-title">
          <h1 id="demo-title">Build an outfit</h1>
          <p>Try pieces from the Stylify catalog on a sample mannequin. This guest demo uses a fixed sample mannequin and keeps selections for this visit.</p>
          <div className="categories" aria-label="Garment categories">
            {sections.map(section => (
              <button key={section.slot} type="button" aria-pressed={slot === section.slot}
                onClick={() => setSlot(section.slot)}>{section.label}</button>
            ))}
          </div>
          <div className="items">
            {demoCatalog.filter(item => item.category === slot).map(item => (
              <ItemCard key={item.id} item={item} onSelect={selected =>
                setOutfit(current => ({ ...current, [selected.category]: selected }))
              } />
            ))}
          </div>
          <div className="worn" aria-live="polite">
            <h2>Currently wearing</h2>
            {Object.values(outfit).some(Boolean) ? (
              <ul>{layerOrder.map(key => {
                const item = outfit[key];
                return item && <li key={key}>{item.name}
                  <button type="button" aria-label={`Remove ${item.name}`} onClick={() =>
                    setOutfit(current => ({ ...current, [key]: undefined }))
                  }>Remove</button>
                </li>;
              })}</ul>
            ) : <p>No garments selected.</p>}
            <button type="button" onClick={() => setOutfit(starter)}>Reset outfit</button>
          </div>
        </section>
      </div>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Demo />);
