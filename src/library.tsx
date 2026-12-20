import { openDB } from "idb";
import {
  CaptureUpdateAction,
  convertToExcalidrawElements,
  DefaultSidebar,
  Sidebar,
} from "@excalidraw/excalidraw";
import type {
  ExcalidrawImperativeAPI as API,
  BinaryFileData,
  LibraryItems,
} from "@excalidraw/excalidraw/types";
import { useEffect, useState } from "react";
import { Images, Plus, Trash2 } from "lucide-react";
import { dimensions, type Page } from "./book";

const library = openDB("nona-library", 1, {
  upgrade(db) {
    db.createObjectStore("images");
    db.createObjectStore("shapes");
  },
});
export async function shapes(): Promise<LibraryItems> {
  return (await (await library).get("shapes", 1)) ?? [];
}
export async function storeShapes(items: LibraryItems) {
  await (await library).put("shapes", items, 1);
}
type Picture = {
  name: string;
  file: BinaryFileData;
  width: number;
  height: number;
};
const types = "image/png,image/jpeg,image/webp,image/gif,image/svg+xml";
async function addImage(file: File) {
  if (!types.split(",").includes(file.type) || file.size > 32000000)
    throw Error("Choose a PNG, JPEG, GIF, WebP or SVG under 32 MB.");
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  const image = new Image();
  image.src = url;
  await image.decode();
  const id = crypto.randomUUID();
  const pic = {
    name: file.name,
    width: image.naturalWidth,
    height: image.naturalHeight,
    file: { id, dataURL: url, mimeType: file.type, created: Date.now() },
  };
  if (!pic.width || !pic.height) throw Error("Missing image dimensions");
  await (await library).put("images", pic, id);
  window.dispatchEvent(new Event("nona-images"));
}
// The stock library picker accepts only shape archives.
Object.assign(window, {
  nonaLibraryFile: () =>
    new Promise<Blob | LibraryItems>((resolve, reject) => {
      const picker = document.createElement("input");
      picker.type = "file";
      picker.accept = types + ",.excalidrawlib,.json";
      picker.oncancel = () => resolve([]);
      picker.onchange = async () => {
        const file = picker.files?.[0];
        if (!file) return resolve([]);
        if (!file.type.startsWith("image/")) return resolve(file);
        try {
          await addImage(file);
          resolve([]);
          setTimeout(
            () => window.dispatchEvent(new Event("nona-open-images")),
            100,
          );
        } catch (e) {
          reject(e);
        }
      };
      picker.click();
    }),
});

export function ImageShelf({
  api,
  page,
}: {
  api: React.RefObject<API | null>;
  page: Page;
}) {
  const [pics, setPics] = useState<Picture[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    const refresh = () =>
      library
        .then((db) => db.getAll("images"))
        .then(setPics)
        .catch(() => setError("Image library unavailable."));
    refresh();
    window.addEventListener("nona-images", refresh);
    return () => window.removeEventListener("nona-images", refresh);
  }, []);
  async function upload(files: File[]) {
    setError("");
    try {
      for (const file of files) await addImage(file);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add image.");
    }
  }
  function insert(pic: Picture) {
    const a = api.current!;
    const [w, h] = dimensions(page);
    const ratio = Math.min(1, (w * 0.75) / pic.width, (h * 0.75) / pic.height);
    const width = ratio * pic.width,
      height = ratio * pic.height;
    const [image] = convertToExcalidrawElements([
      {
        type: "image",
        fileId: pic.file.id,
        x: (w - width) / 2,
        y: (h - height) / 2,
        width,
        height,
        status: "saved",
      },
    ]);
    a.addFiles([pic.file]);
    a.updateScene({
      elements: [...a.getSceneElements(), image],
      appState: { selectedElementIds: { [image.id]: true } },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    if (innerWidth < 740) a.toggleSidebar({ name: "default", force: false });
  }
  return (
    <div
      className="nd-shelf"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        upload([...e.dataTransfer.files]);
      }}
    >
      <h3>Images</h3>
      <label>
        <Plus size={16} /> Add images
        <input
          type="file"
          multiple
          accept={types}
          onChange={(e) => {
            upload([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
      </label>
      <p>Drop images here. Select one to place it on the page.</p>
      {error && <p role="alert">{error}</p>}
      {pics.map((pic) => (
        <div className="nd-row" key={pic.file.id}>
          <button title={"Insert " + pic.name} onClick={() => insert(pic)}>
            <img src={pic.file.dataURL} alt={pic.name} />
            {pic.name}
          </button>
          <button
            title={"Remove " + pic.name}
            onClick={async () => {
              try {
                await (await library).delete("images", pic.file.id);
                setPics((items) => items.filter((i) => i !== pic));
              } catch {
                setError("Could not remove image.");
              }
            }}
          >
            <Trash2 size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}
export function Library({
  api,
  page,
}: {
  api: React.RefObject<API | null>;
  page: Page;
}) {
  useEffect(() => {
    const open = () =>
      api.current?.toggleSidebar({
        name: "default",
        tab: "images",
        force: true,
      });
    window.addEventListener("nona-open-images", open);
    return () => window.removeEventListener("nona-open-images", open);
  }, []);
  return (
    <DefaultSidebar>
      <DefaultSidebar.TabTriggers>
        <Sidebar.TabTrigger tab="images" title="Images">
          <Images size={18} />
        </Sidebar.TabTrigger>
      </DefaultSidebar.TabTriggers>
      <Sidebar.Tab tab="images">
        <ImageShelf api={api} page={page} />
      </Sidebar.Tab>
    </DefaultSidebar>
  );
}
