type DieMarkerProps = {
  color: "blanco" | "rojo" | "negro";
  shape?: "rombo" | "cuadrado";
  decorative?: boolean;
};

const dieStyles = {
  blanco: { label: "Dado blanco", fill: "#f5f2e8", border: "#3f3f46" },
  rojo: { label: "Dado rojo", fill: "#d33b34", border: "#ef8c81" },
  negro: { label: "Dado negro", fill: "#171717", border: "#d5b875" },
};

export function DieMarker({ color, shape = "rombo", decorative = false }: DieMarkerProps) {
  const die = dieStyles[color];
  return (
    <span
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : die.label}
      aria-hidden={decorative || undefined}
      title={decorative ? undefined : die.label}
      className={`inline-block h-3.5 w-3.5 shrink-0 border ${shape === "rombo" ? "rotate-45" : ""}`}
      style={{ backgroundColor: die.fill, borderColor: die.border }}
    />
  );
}
