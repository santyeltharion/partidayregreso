"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import Image from "next/image";

const cropSize = 240;
const outputSize = 512;

type Offset = { x: number; y: number };

export function CircularImageCropper({ source, onCrop }: {
  source: string;
  onCrop: (file: File) => void;
}) {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<Offset>({ x: 0, y: 0 });
  const [error, setError] = useState("");
  const dragStart = useRef<{ pointerX: number; pointerY: number; offset: Offset } | null>(null);

  useEffect(() => {
    const loadedImage = new window.Image();
    if (/^https?:/i.test(source)) loadedImage.crossOrigin = "anonymous";
    loadedImage.onload = () => setImage(loadedImage);
    loadedImage.onerror = () => setError("No se pudo cargar la imagen para recortarla.");
    loadedImage.src = source;
    return () => {
      loadedImage.onload = null;
      loadedImage.onerror = null;
    };
  }, [source]);

  const coverScale = image
    ? Math.max(cropSize / image.naturalWidth, cropSize / image.naturalHeight) * zoom
    : 1;
  const imageWidth = image ? image.naturalWidth * coverScale : cropSize;
  const imageHeight = image ? image.naturalHeight * coverScale : cropSize;
  const imageLeft = (cropSize - imageWidth) / 2 + offset.x;
  const imageTop = (cropSize - imageHeight) / 2 + offset.y;

  function constrainOffset(nextOffset: Offset, nextZoom = zoom): Offset {
    if (!image) return { x: 0, y: 0 };
    const nextScale = Math.max(cropSize / image.naturalWidth, cropSize / image.naturalHeight) * nextZoom;
    const maxX = Math.max(0, (image.naturalWidth * nextScale - cropSize) / 2);
    const maxY = Math.max(0, (image.naturalHeight * nextScale - cropSize) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, nextOffset.x)),
      y: Math.max(-maxY, Math.min(maxY, nextOffset.y)),
    };
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!image) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = { pointerX: event.clientX, pointerY: event.clientY, offset };
    event.preventDefault();
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const start = dragStart.current;
    if (!start) return;
    setOffset(constrainOffset({
      x: start.offset.x + event.clientX - start.pointerX,
      y: start.offset.y + event.clientY - start.pointerY,
    }));
  }

  function finishDrag() {
    dragStart.current = null;
  }

  function updateZoom(value: number) {
    setZoom(value);
    setOffset((current) => constrainOffset(current, value));
  }

  function createCrop() {
    if (!image) return;
    const canvas = document.createElement("canvas");
    canvas.width = outputSize;
    canvas.height = outputSize;
    const context = canvas.getContext("2d");
    if (!context) {
      setError("El navegador no pudo preparar el recorte.");
      return;
    }

    try {
      const ratio = outputSize / cropSize;
      context.drawImage(image, imageLeft * ratio, imageTop * ratio, imageWidth * ratio, imageHeight * ratio);
      canvas.toBlob((blob) => {
        if (!blob) {
          setError("No se pudo generar el icono. Comprueba que la imagen permite el recorte.");
          return;
        }
        onCrop(new File([blob], "icono-circular.png", { type: "image/png" }));
        setError("");
      }, "image/png");
    } catch {
      setError("No se pudo recortar esta imagen; prueba a cargarla como archivo local.");
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-[#c8bea9]">Recorta la imagen de carta para crear el icono circular.</p>
      <div
        role="img"
        aria-label="Área de recorte circular; arrastra la imagen para ajustar el encuadre"
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        className="relative mx-auto h-60 w-60 touch-none cursor-grab overflow-hidden rounded-full border border-[#a58b55]/50 bg-transparent active:cursor-grabbing"
      >
        {image
          ? <Image
            src={source}
            alt=""
            draggable={false}
            width={Math.ceil(imageWidth)}
            height={Math.ceil(imageHeight)}
            unoptimized
            className="pointer-events-none absolute max-w-none select-none"
            style={{ left: imageLeft, top: imageTop, width: imageWidth, height: imageHeight }}
          />
          : <span className="flex h-full items-center justify-center px-6 text-center text-xs text-[#817967]">{error || "Cargando imagen..."}</span>}
      </div>
      <label className="block text-xs text-[#aaa18e]">
        Zoom
        <input
          type="range"
          min="1"
          max="3"
          step="0.05"
          value={zoom}
          onChange={(event) => updateZoom(Number(event.target.value))}
          disabled={!image}
          className="mt-2 w-full accent-[#c5a96b]"
        />
      </label>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={() => { updateZoom(1); setOffset({ x: 0, y: 0 }); }} disabled={!image} className="border border-[#a58b55]/40 px-3 py-2 text-xs text-[#d5b875] disabled:opacity-50">Centrar</button>
        <button type="button" onClick={createCrop} disabled={!image} className="bg-[#c5a96b] px-3 py-2 text-xs font-semibold text-[#11110f] disabled:opacity-50">Usar este recorte</button>
      </div>
      {error && image && <p role="alert" className="text-xs text-red-300">{error}</p>}
    </div>
  );
}
