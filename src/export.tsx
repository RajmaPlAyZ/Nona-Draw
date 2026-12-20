import { useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  exportToBlob,
  exportToSvg,
  getCommonBounds,
} from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI as API } from "@excalidraw/excalidraw/types";
import { X, Copy } from "lucide-react";
import { animate } from "animejs";
import type { Page } from "./book";

export type Format = "pdf" | "nona" | "png" | "svg";
export async function writeFile(title: string, format: Format, blob: Blob) {
  const name =
    title
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
      .trim()
      .slice(0, 120) || "Notebook";
  if (!blob.size) throw Error("Empty export");
  if (isTauri() && navigator.userAgent.includes("Windows")) {
    const path = await invoke<string | null>(
      "export_file",
      await blob.arrayBuffer(),
      {
        headers: { "x-format": format, "x-name": name.replace(/[^ -~]/g, "_") },
      },
    );
    return path
      ? (format === "nona" ? "Notebook" : format.toUpperCase()) +
          " saved to " +
          path
      : "Save canceled";
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name + "." + format;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return "Download started for " + a.download;
}

export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      animate(el, {
        opacity: [0, 1],
        scale: [0.96, 1],
        duration: 200,
        ease: "outQuad",
      });
    return () => el.close();
  }, []);
  return (
    <dialog aria-label={title} className="nd-dialog" ref={ref} onCancel={close}>
      <div className="nd-row">
        <strong>{title}</strong>
        <button title="Close" onClick={close}>
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function ImageExport({
  api,
  page,
  close,
  save,
}: {
  api: API;
  page: Page;
  close: () => void;
  save: (format: Format, blob: Blob) => Promise<boolean>;
}) {
  const [scene] = useState(() => ({
    all: api.getSceneElements(),
    ids: api.getAppState().selectedElementIds,
    files: api.getFiles(),
  }));
  const hasSelection = scene.all.some((e) => scene.ids[e.id]);
  const [selected, select] = useState(hasSelection);
  const [background, bg] = useState(true);
  const [dark, toggleDark] = useState(false);
  const [embed, toggleEmbed] = useState(false);
  const [scale, setScale] = useState(2);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const elements = selected
    ? scene.all.filter(
        (e) =>
          scene.ids[e.id] ||
          ("containerId" in e && e.containerId && scene.ids[e.containerId]),
      )
    : scene.all;
  const [x, y, r, b] = getCommonBounds(elements);
  const width = Math.ceil(r - x + 20),
    height = Math.ceil(b - y + 20);
  const opts = {
    elements,
    files: scene.files,
    exportPadding: 10,
    appState: {
      exportBackground: background,
      viewBackgroundColor: page.color,
      exportWithDarkMode: dark,
      exportEmbedScene: embed,
      exportScale: scale,
    },
  };
  useEffect(() => {
    let stale = false,
      url = "";
    if (elements.length)
      exportToBlob({
        ...opts,
        appState: { ...opts.appState, exportEmbedScene: false },
        maxWidthOrHeight: 640,
      })
        .then((blob: Blob) => {
          if (!stale) {
            url = URL.createObjectURL(blob);
            setPreview(url);
          }
        })
        .catch(() => {
          if (!stale) setMessage("Preview unavailable");
        });
    return () => {
      stale = true;
      URL.revokeObjectURL(url);
    };
  }, [background, selected, dark]);
  async function run(format: "png" | "svg" | "copy") {
    setBusy(true);
    setMessage("");
    try {
      if (format === "svg") {
        const svg = await exportToSvg(opts);
        svg.setAttribute("width", String(width * scale));
        svg.setAttribute("height", String(height * scale));
        if (
          await save(
            format,
            new Blob([new XMLSerializer().serializeToString(svg)], {
              type: "image/svg+xml",
            }),
          )
        )
          close();
        else setMessage("Image was not saved.");
      } else {
        if (
          width * height * scale * scale > 64000000 ||
          Math.max(width, height) * scale > 16384
        )
          throw Error("Choose a smaller scale or selection.");
        const blob = await exportToBlob({
          ...opts,
          getDimensions: (w: number, h: number) => ({
            width: Math.ceil(w * scale),
            height: Math.ceil(h * scale),
            scale,
          }),
        });
        if (format === "copy") {
          await navigator.clipboard.write([
            new ClipboardItem({ "image/png": blob }),
          ]);
          setMessage("Image copied");
        } else if (await save(format, blob)) close();
        else setMessage("Image was not saved.");
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Export failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Export image" close={close}>
      {!elements.length ? (
        <p>Add a drawing or image first.</p>
      ) : (
        <>
          <div className="nd-checker">
            {preview && <img src={preview} alt="Export preview" />}
          </div>
          <div className="nd-row">
            <span>
              {width * scale} × {height * scale} px
            </span>
            {[1, 2, 3, 4].map((n) => (
              <button
                key={n}
                aria-pressed={scale === n}
                onClick={() => setScale(n)}
              >
                {n}×
              </button>
            ))}
          </div>
          <label>
            Only selected
            <input
              type="checkbox"
              disabled={!hasSelection}
              checked={selected}
              onChange={() => select(!selected)}
            />
          </label>
          <label>
            Background
            <input
              type="checkbox"
              checked={background}
              onChange={() => bg(!background)}
            />
          </label>
          <label>
            Dark mode
            <input
              type="checkbox"
              checked={dark}
              onChange={() => toggleDark(!dark)}
            />
          </label>
          <label>
            Embed editable scene
            <input
              type="checkbox"
              checked={embed}
              onChange={() => toggleEmbed(!embed)}
            />
          </label>
          {message && <small role="status">{message}</small>}
          <div className="nd-row">
            <button disabled={busy} onClick={() => run("copy")}>
              <Copy size={16} />
              Copy
            </button>
            <button disabled={busy} onClick={() => run("svg")}>
              SVG
            </button>
            <button
              className="primary"
              disabled={busy}
              onClick={() => run("png")}
            >
              PNG
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
