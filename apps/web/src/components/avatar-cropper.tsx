"use client";

import { useRef, useState } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const VIEW = 256; // size of the crop square on screen, in px (fits a 320px-wide phone)
const OUTPUT = 512; // size of the saved photo, in px
const MAX_ZOOM = 4;

type Point = { x: number; y: number };

/**
 * Lets the user choose which part of a picture becomes their round profile photo:
 * drag (or arrow keys) to move it, the slider or mouse wheel to zoom.
 * `src` is an object URL for the chosen picture; the caller creates and releases it.
 * `onSave` receives the chosen square as a new JPEG file.
 */
export function AvatarCropper({
  src,
  onCancel,
  onSave,
}: {
  src: string;
  onCancel: () => void;
  onSave: (cropped: File) => void;
}) {
  const image = useRef<HTMLImageElement>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 }); // picture centre relative to the square's centre
  const drag = useRef<{ start: Point; from: Point } | null>(null);

  // At zoom 1 the picture just covers the square; the offset may never uncover an edge.
  const scale = natural ? Math.max(VIEW / natural.w, VIEW / natural.h) * zoom : 1;
  const clamp = (p: Point, s = scale): Point => {
    if (!natural) return { x: 0, y: 0 };
    const maxX = (natural.w * s - VIEW) / 2;
    const maxY = (natural.h * s - VIEW) / 2;
    return { x: Math.min(maxX, Math.max(-maxX, p.x)), y: Math.min(maxY, Math.max(-maxY, p.y)) };
  };

  function changeZoom(next: number) {
    if (!natural) return;
    const z = Math.min(MAX_ZOOM, Math.max(1, next));
    setZoom(z);
    setOffset((p) => clamp(p, Math.max(VIEW / natural.w, VIEW / natural.h) * z));
  }

  function save() {
    const img = image.current;
    if (!img || !natural) return;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = OUTPUT;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; // behind transparent pictures, since JPEG has no transparency
    ctx.fillRect(0, 0, OUTPUT, OUTPUT);
    // The part of the original picture that is inside the square right now.
    const side = VIEW / scale;
    const sx = natural.w / 2 - offset.x / scale - side / 2;
    const sy = natural.h / 2 - offset.y / scale - side / 2;
    ctx.drawImage(img, sx, sy, side, side, 0, 0, OUTPUT, OUTPUT);
    canvas.toBlob(
      (blob) => blob && onSave(new File([blob], "profile-photo.jpg", { type: "image/jpeg" })),
      "image/jpeg",
      0.9
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Position your photo</DialogTitle>
          <DialogDescription>Drag the picture to move it and use the slider to zoom.</DialogDescription>
        </DialogHeader>

        <div
          role="application"
          aria-label="Photo position. Use the arrow keys to move the picture."
          tabIndex={0}
          className="relative mx-auto cursor-grab touch-none overflow-hidden rounded-lg bg-black select-none active:cursor-grabbing"
          style={{ width: VIEW, height: VIEW }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { start: { x: e.clientX, y: e.clientY }, from: offset };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (d) setOffset(clamp({ x: d.from.x + e.clientX - d.start.x, y: d.from.y + e.clientY - d.start.y }));
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onWheel={(e) => changeZoom(zoom - e.deltaY * 0.002)}
          onKeyDown={(e) => {
            const step = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[e.key];
            if (!step) return;
            e.preventDefault();
            setOffset((p) => clamp({ x: p.x + step[0], y: p.y + step[1] }));
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={image}
            src={src}
            alt=""
            draggable={false}
            onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            className="pointer-events-none absolute top-1/2 left-1/2 max-w-none"
            style={
              natural
                ? {
                    width: natural.w * scale,
                    height: natural.h * scale,
                    transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                  }
                : { visibility: "hidden" }
            }
          />
          {/* Dims everything outside the circle that the photo will be shown in. */}
          <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_9999px_rgb(0_0_0/0.55)] ring-2 ring-white/80" />
        </div>

        <div className="flex items-center gap-3">
          <ZoomOut className="size-4 shrink-0 text-muted-foreground" />
          <input
            type="range"
            aria-label="Zoom"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={zoom}
            onChange={(e) => changeZoom(Number(e.target.value))}
            className="h-10 w-full accent-primary"
          />
          <ZoomIn className="size-4 shrink-0 text-muted-foreground" />
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" onClick={save} disabled={!natural}>
            Save photo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
