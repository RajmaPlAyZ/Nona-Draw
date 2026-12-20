import { createRoot } from "react-dom/client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Excalidraw,
  getSceneVersion,
  restoreElements,
} from "@excalidraw/excalidraw";
import type {
  ExcalidrawImperativeAPI as API,
  AppState,
} from "@excalidraw/excalidraw/types";
import { isTauri } from "@tauri-apps/api/core";
import {
  Check,
  Plus,
  Copy,
  Trash2,
  PanelLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Scan,
  Palette,
  ChevronUp,
  ChevronDown,
  FileText,
  FolderOpen,
} from "lucide-react";
import {
  dimensions,
  load,
  save,
  paper,
  patterns,
  sizes,
  render,
  pdf,
  type Book,
  type Page,
} from "./book";
import { zipSync, strToU8, unzipSync, strFromU8 } from "fflate";
import "@excalidraw/excalidraw/index.css";
import "./style.css";

if (import.meta.env.PROD && !isTauri() && "serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js");

function Preview({ page }: { page: Page }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(
      () =>
        render(page, 0.18)
          .then((c) => {
            if (current) ref.current?.replaceChildren(c);
          })
          .catch(console.error),
      250,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [page]);
  return (
    <div
      className="preview"
      ref={ref}
      style={{
        aspectRatio: dimensions(page).join("/"),
        background: page.color,
      }}
    />
  );
}

function Sheet({
  p,
  edit,
  api,
}: {
  p: Page;
  edit: (v: Partial<Page>) => void;
  api: React.RefObject<API | null>;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [w, h] = dimensions(p);
  const texture = useMemo(
    () => paper(p, 1).toDataURL(),
    [p.color, p.pattern, w, h],
  );
  const version = useRef(getSceneVersion(p.elements));
  const [view, setView] = useState({ x: 0, y: 0, z: 1 });
  function fit() {
    const el = host.current!;
    const z = Math.max(
      0.1,
      Math.min((el.clientWidth - 32) / w, (el.clientHeight - 144) / h, 1.5),
    );
    api.current?.updateScene({
      appState: {
        zoom: { value: z as AppState["zoom"]["value"] },
        scrollX: (el.clientWidth / z - w) / 2,
        scrollY: (el.clientHeight / z - h) / 2 + 10 / z,
      },
    });
  }
  useLayoutEffect(() => {
    const observer = new ResizeObserver(fit);
    observer.observe(host.current!);
    return () => observer.disconnect();
  }, [w, h]);
  const { x, y, z } = view;
  function outside(e: React.MouseEvent) {
    const rect = host.current!.getBoundingClientRect();
    const a = e.clientX - rect.left - x,
      b = e.clientY - rect.top - y;
    return a < 0 || a > w * z || b < 0 || b > h * z;
  }
  return (
    <div
      className="surface"
      ref={host}
      style={
        {
          "--clip": `inset(${y}px calc(100% - ${x + w * z}px) calc(100% - ${y + h * z}px) ${x}px)`,
        } as React.CSSProperties
      }
      onPointerDownCapture={(e) => {
        if (
          e.target instanceof HTMLCanvasElement &&
          outside(e) &&
          e.button === 0 &&
          api.current?.getAppState().activeTool.type !== "hand"
        )
          e.stopPropagation();
      }}
      onDropCapture={(e) => {
        if (outside(e)) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <div
        className="paper"
        style={{
          left: x,
          top: y,
          width: w * z,
          height: h * z,
          backgroundImage: "url(" + texture + ")",
        }}
      />
      <Excalidraw
        excalidrawAPI={(a) => {
          if (api.current !== a) {
            api.current = a;
            requestAnimationFrame(fit);
          }
        }}
        initialData={{
          elements: p.elements,
          files: p.files,
          appState: {
            viewBackgroundColor: "transparent",
            scrollX: 0,
            scrollY: 0,
          },
        }}
        UIOptions={{
          canvasActions: {
            changeViewBackgroundColor: false,
            toggleTheme: false,
          },
        }}
        onChange={(elements, state, files) => {
          const zoom = state.zoom.value;
          const left = state.scrollX * zoom,
            top = state.scrollY * zoom;
          // Keep a page edge within reach after a long trackpad pan.
          const clamp = (pos: number, size: number, viewport: number) =>
            Math.max(64 - size, Math.min(pos, viewport - 64));
          if (state.width > 128 && state.height > 128) {
            const dx = clamp(left, w * zoom, state.width),
              dy = clamp(top, h * zoom, state.height);
            if (Math.abs(dx - left) > 0.5 || Math.abs(dy - top) > 0.5)
              api.current?.updateScene({
                appState: { scrollX: dx / zoom, scrollY: dy / zoom },
              });
          }
          if (left !== x || top !== y || zoom !== z)
            setView({ x: left, y: top, z: zoom });
          const next = getSceneVersion(elements);
          if (
            next !== version.current ||
            Object.keys(files).length !== Object.keys(p.files).length
          ) {
            version.current = next;
            edit({ elements: elements.filter((e) => !e.isDeleted), files });
          }
        }}
      />
      <button className="fit" title="Fit page" onClick={fit}>
        <Scan />
        Fit page
      </button>
    </div>
  );
}

function App({ initial }: { initial: Book }) {
  const [book, setBook] = useState(initial);
  const [status, setStatus] = useState("Local notebook");
  const [side, setSide] = useState(innerWidth > 740);
  useEffect(() => {
    const media = matchMedia("(max-width:740px)");
    const resize = () => setSide(!media.matches);
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);
  const [settings, setSettings] = useState(false);
  const api = useRef<API | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef(Promise.resolve());
  const { index, pages, title } = book;
  const p = pages[index];
  useEffect(() => {
    if (book === initial) return;
    setStatus("Saving…");
    let active = true,
      started = false;
    function flush() {
      if (started) return;
      started = true;
      pending.current = pending.current
        .then(() => save(JSON.stringify(book)))
        .then(() => {
          if (active) setStatus("Saved locally");
        })
        .catch(() => {
          if (active) setStatus("Save failed — export a copy");
        });
    }
    const timer = setTimeout(flush, 220);
    const visibility = () => {
      if (document.hidden) flush();
    };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", flush);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", flush);
    };
  }, [book]);
  function edit(values: Partial<Page>) {
    setBook((b) => ({
      ...b,
      pages: b.pages.map((page) =>
        page.id === p.id ? { ...page, ...values } : page,
      ),
    }));
  }
  function go(i: number, next = pages) {
    setBook({ ...book, pages: next, index: i });
    if (innerWidth <= 740) setSide(false);
  }
  function add(duplicate = false) {
    const next = pages.slice();
    const page = { ...p, id: crypto.randomUUID() };
    next.splice(
      index + 1,
      0,
      duplicate ? structuredClone(page) : { ...page, elements: [], files: {} },
    );
    go(index + 1, next);
  }
  function move(i: number, j: number) {
    const next = pages.slice();
    next.splice(j, 0, ...next.splice(i, 1));
    go(j, next);
  }
  function download() {
    const bytes = zipSync({
      "manifest.json": strToU8(JSON.stringify({ version: 1, ...book })),
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([new Uint8Array(bytes)]));
    a.download = (title || "Notebook") + ".nona";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  async function open(file: File) {
    try {
      const data = unzipSync(new Uint8Array(await file.arrayBuffer()), {
        filter: (e) =>
          e.name === "manifest.json" && e.originalSize < 100_000_000,
      });
      const b = JSON.parse(strFromU8(data["manifest.json"]));
      if (
        b.version !== 1 ||
        typeof b.title !== "string" ||
        !Array.isArray(b.pages) ||
        !Number.isInteger(b.index) ||
        !b.pages[b.index] ||
        !b.pages.every(
          (q: Page) =>
            Object.hasOwn(sizes, q.size) &&
            patterns.includes(q.pattern) &&
            /^#[0-9a-f]{6}$/i.test(q.color) &&
            Array.isArray(q.elements) &&
            q.files,
        )
      )
        throw Error();
      const restored = b.pages.map((q: Page) => ({
        ...q,
        elements: restoreElements(q.elements, null),
        id: crypto.randomUUID(),
      }));
      if (
        confirm(
          "Open this notebook in place of your local notebook? Export your current notebook first to keep a copy.",
        )
      ) {
        setBook({ ...b, pages: restored });
      }
    } catch {
      alert("Could not read this Nona Draw notebook.");
    }
  }
  return (
    <>
      <header className="nd-header">
        <button title="Toggle pages" onClick={() => setSide(!side)}>
          <PanelLeft />
        </button>
        <img src="/nona.svg" width="30" height="30" alt="" />
        <strong>Nona Draw</strong>
        <input
          aria-label="Notebook name"
          value={title}
          placeholder="Untitled notebook"
          onChange={(e) => setBook({ ...book, title: e.target.value })}
        />
        <small
          className={status.startsWith("Save failed") ? "error" : ""}
          role="status"
        >
          {status.startsWith("Saved") && <Check />}
          {status}
        </small>
        <input
          type="file"
          hidden
          ref={input}
          accept=".nona"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void open(f);
            e.target.value = "";
          }}
        />
        <button title="Open notebook" onClick={() => input.current?.click()}>
          <FolderOpen />
        </button>
        <button
          title="Export PDF"
          onClick={() => pdf(book).catch(() => alert("PDF export failed."))}
        >
          <FileText />
          <span>PDF</span>
        </button>
        <button
          className="primary"
          title="Save notebook copy"
          onClick={download}
        >
          <Download />
          <span>Save copy</span>
        </button>
      </header>
      <main className="nd-main">
        {side && (
          <aside className="nd-aside">
            <div className="nd-row">
              <b>Pages</b>
              <button title="Add page" onClick={() => add()}>
                <Plus />
              </button>
            </div>
            <nav className="nd-nav">
              {pages.map((q, i) => (
                <button
                  key={q.id}
                  className="thumb"
                  draggable
                  onDragStart={(e) =>
                    e.dataTransfer.setData("application/nona-page", String(i))
                  }
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const from = e.dataTransfer.getData(
                      "application/nona-page",
                    );
                    if (from && pages[+from]) move(+from, i);
                  }}
                  aria-current={i === index}
                  onClick={() => go(i)}
                >
                  <Preview page={q} />
                  Page {i + 1}
                </button>
              ))}
            </nav>
            <div className="nd-row">
              <button
                title="Move up"
                disabled={!index}
                onClick={() => move(index, index - 1)}
              >
                <ChevronUp />
              </button>
              <button
                title="Move down"
                disabled={index === pages.length - 1}
                onClick={() => move(index, index + 1)}
              >
                <ChevronDown />
              </button>
              <button title="Duplicate page" onClick={() => add(true)}>
                <Copy />
              </button>
              <button
                title="Delete page"
                disabled={pages.length === 1}
                onClick={() => {
                  if (confirm("Delete page " + (index + 1) + "?"))
                    go(
                      Math.max(0, index - 1),
                      pages.filter((q) => q !== p),
                    );
                }}
              >
                <Trash2 />
              </button>
            </div>
          </aside>
        )}
        <Sheet key={p.id} p={p} edit={edit} api={api} />
      </main>
      <footer className="nd-footer">
        <button
          title="Previous page"
          disabled={!index}
          onClick={() => go(index - 1)}
        >
          <ChevronLeft />
        </button>
        Page {index + 1} of {pages.length}
        <button
          title="Next page"
          disabled={index === pages.length - 1}
          onClick={() => go(index + 1)}
        >
          <ChevronRight />
        </button>
        <button title="New page" onClick={() => add()}>
          <Plus />
        </button>
        <button
          className="settings"
          aria-expanded={settings}
          onClick={() => setSettings(!settings)}
        >
          <Palette />
          {p.size} / {p.pattern}
          <ChevronUp />
        </button>
        {settings && (
          <section className="nd-section" aria-label="Paper settings">
            <div className="nd-row">
              <b>Paper</b>
              <button
                title="Close paper settings"
                onClick={() => setSettings(false)}
              >
                <ChevronDown />
              </button>
            </div>
            <div className="nd-row">
              <select
                aria-label="Page size"
                value={p.size}
                onChange={(e) => edit({ size: e.target.value as Page["size"] })}
              >
                {Object.keys(sizes).map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <select
                aria-label="Orientation"
                value={p.landscape ? "Landscape" : "Portrait"}
                onChange={(e) =>
                  edit({ landscape: e.target.value === "Landscape" })
                }
              >
                <option>Portrait</option>
                <option>Landscape</option>
              </select>
            </div>
            <div className="patterns">
              {patterns.map((pattern) => (
                <button
                  key={pattern}
                  aria-pressed={p.pattern === pattern}
                  onClick={() => edit({ pattern })}
                >
                  {pattern}
                </button>
              ))}
            </div>
            <div className="nd-row">
              {[
                "#ffffff",
                "#fff5d9",
                "#fce2de",
                "#e2f5ea",
                "#e4efff",
                "#eee7ff",
              ].map((color) => (
                <button
                  className="color"
                  key={color}
                  title={color}
                  style={{ background: color }}
                  aria-pressed={p.color === color}
                  onClick={() => edit({ color })}
                />
              ))}
              <input
                type="color"
                aria-label="Custom paper color"
                value={p.color}
                onChange={(e) => edit({ color: e.target.value })}
              />
            </div>
          </section>
        )}
      </footer>
    </>
  );
}
const root = createRoot(document.getElementById("root")!);
load()
  .then((initial) => root.render(<App initial={initial} />))
  .catch(() =>
    root.render("Local storage unavailable. Reopen the app to try again."),
  );
