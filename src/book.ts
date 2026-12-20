import { invoke, isTauri } from "@tauri-apps/api/core";
import { openDB } from "idb";
import type { BinaryFiles } from "@excalidraw/excalidraw/types";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { exportToCanvas, getCommonBounds } from "@excalidraw/excalidraw";

export const sizes = {
  A4: [794, 1123],
  A3: [1123, 1587],
  A5: [559, 794],
  Letter: [816, 1056],
};
export const patterns = [
  "Blank",
  "Grid",
  "Ruled",
  "Dotted",
  "Isometric",
] as const;
export type Page = {
  id: string;
  color: string;
  pattern: (typeof patterns)[number];
  size: keyof typeof sizes;
  landscape: boolean;
  elements: readonly ExcalidrawElement[];
  files: BinaryFiles;
};
export function blank(): Page {
  return {
    id: crypto.randomUUID(),
    color: "#ffffff",
    pattern: "Blank",
    size: "A4",
    landscape: false,
    elements: [],
    files: {},
  };
}
export type Book = { title: string; pages: Page[]; index: number };
export function dimensions(p: Page) {
  const [w, h] = sizes[p.size];
  return p.landscape ? [h, w] : [w, h];
}
const db = isTauri()
  ? null
  : openDB("nona-draw", 1, {
      upgrade(db) {
        db.createObjectStore("books");
      },
    });
export async function load(): Promise<Book> {
  const data = db
    ? await (await db).get("books", 1)
    : await invoke<string | null>("load");
  return data
    ? JSON.parse(data)
    : { title: "Untitled notebook", pages: [blank()], index: 0 };
}
export async function save(data: string) {
  if (db) await (await db).put("books", data, 1);
  else await invoke("save", { data });
}

export function paper(p: Page, scale: number) {
  const [w, h] = dimensions(p);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.fillStyle = p.color;
  ctx.fillRect(0, 0, w, h);
  const dark = parseInt(p.color.slice(3, 5), 16) < 120;
  ctx.strokeStyle = dark ? "#ffffff50" : "#41698c38";
  ctx.fillStyle = dark ? "#ffffff80" : "#41698c75";
  const step = p.pattern === "Ruled" ? 34 : 24;
  for (let y = step; y < h; y += step) {
    if (p.pattern === "Grid" || p.pattern === "Ruled") {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    if (p.pattern === "Dotted")
      for (let x = step; x < w; x += step) ctx.fillRect(x - 1, y - 1, 2, 2);
  }
  for (let x = step; x < w; x += step)
    if (p.pattern === "Grid") {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
  if (p.pattern === "Isometric") {
    for (let x = 0; x < w; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = -w; y < h + w; y += (step * 2) / Math.sqrt(3)) {
      for (const sign of [-1, 1]) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y + (sign * w) / Math.sqrt(3));
      }
    }
  }
  ctx.stroke();
  return canvas;
}

export async function render(p: Page, scale: number) {
  const canvas = paper(p, scale);
  const elements = p.elements.filter((e) => !e.isDeleted);
  if (elements.length) {
    const [x, y, right, bottom] = getCommonBounds(elements);
    const ink = await exportToCanvas({
      elements,
      files: p.files,
      appState: { exportBackground: false },
      exportPadding: 8,
      maxWidthOrHeight: Math.min(
        4096,
        Math.ceil(Math.max(right - x + 16, bottom - y + 16) * scale),
      ),
    });
    canvas
      .getContext("2d")!
      .drawImage(ink, x - 8, y - 8, right - x + 16, bottom - y + 16);
  }
  return canvas;
}
export async function pdf(book: Book) {
  const { jsPDF } = await import("jspdf");
  let doc: InstanceType<typeof jsPDF> | undefined;
  for (const p of book.pages) {
    const [w, h] = dimensions(p).map((x) => x * 0.75);
    const orientation = p.landscape ? "landscape" : "portrait";
    if (doc) doc.addPage([w, h], orientation);
    else doc = new jsPDF({ unit: "pt", format: [w, h], orientation });
    doc.addImage(await render(p, 3), "PNG", 0, 0, w, h, undefined, "FAST");
  }
  return doc!.output("blob");
}
