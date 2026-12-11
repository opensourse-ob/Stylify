// Импортируем тип Item, который описывает структуру объекта одежды
// (например: { id, name, image, category, color, season, ... })
import type { Item } from "../types";
import { useEffect, useRef, useState } from "react";

// Описываем интерфейс Props — какие свойства получает этот компонент
interface Props {
  item: Item; // один объект вещи (например, "white sweater")
  onSelect: (item: Item) => void; // функция, которая вызывается, когда пользователь нажимает "Wear"
}

// Создаём функциональный React-компонент ItemCard
// который отображает карточку вещи в каталоге
export default function ItemCard({ item, onSelect }: Props) {
  // Деструктурируем нужные поля из объекта item
  // чтобы не писать каждый раз item.name, item.image, item.category
  const { name, image } = item;
  const cardRef = useRef<HTMLDivElement>(null);
  const [shouldLoadImage, setShouldLoadImage] = useState(false);

  useEffect(() => {
    const card = cardRef.current;
    if (!card || shouldLoadImage) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setShouldLoadImage(true);
        observer.disconnect();
      },
      { rootMargin: "300px 0px" }
    );
    observer.observe(card);
    return () => observer.disconnect();
  }, [shouldLoadImage]);

return (
  <div
    ref={cardRef}
    style={{
      background: "rgba(255, 250, 245, 0.82)",
      border: "1px solid rgba(228, 216, 204, 0.7)",
      borderRadius: "18px",
      padding: "10px",
      boxSizing: "border-box",
      display: "grid",
      gridTemplateRows: "160px 34px 34px",
      gap: 8,
      overflow: "hidden",
      boxShadow: "0 6px 18px rgba(80, 60, 40, 0.06)",
    }}
  >
    {/* IMAGE */}
    <div
      style={{
        width: "100%",
        height: "100%",
        borderRadius: 14,
        background: "rgba(243, 237, 231, 0.65)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <img
        src={shouldLoadImage ? image : undefined}
        alt={name}
        draggable={false}
        loading="lazy"
        decoding="async"
        style={{
          width: "92%",
          height: "92%",
          objectFit: "contain",
        }}
      />
    </div>

    {/* CONTENT */}
    <div
      title={name}
      style={{
        fontSize: 14,
        fontWeight: 700,
        color: "#2e2a25",
        lineHeight: "17px",
        height: 34,
        display: "-webkit-box",
        WebkitBoxOrient: "vertical",
        WebkitLineClamp: 2,
        overflow: "hidden",
        overflowWrap: "anywhere",
      }}
    >
      {name}
    </div>

    <button
      type="button"
      onClick={() => onSelect(item)}
      style={{
        width: "100%",
        minHeight: 34,
        borderRadius: "999px",
        padding: "7px 14px",
        border: "none",
        background: "#2e2a25",
        color: "#fff",
        fontSize: 13,
        fontWeight: 700,
        cursor: "pointer",
      }}
    >
      Wear
    </button>
  </div>
);
}
