import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { cpSync } from "node:fs";
cpSync("node_modules/@excalidraw/excalidraw/dist/prod/fonts", "public/fonts", {
  recursive: true,
});
export default defineConfig({
  server: { strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  optimizeDeps: { exclude: ["@excalidraw/excalidraw"] },
  plugins: [
    {
      name: "nona-editor-labels",
      enforce: "pre",
      transform(code, id) {
        if (!id.includes("/@excalidraw/excalidraw/dist/")) return;
        if (id.endsWith(".css")) {
          // Style editor controls without applying dark-mode inversion to the printed page.
          const palette = code.match(
            /\.excalidraw\.theme--dark\s*\{\s*--theme-filter:[^}]+\}/,
          )?.[0];
          return palette
            ? code +
                "\n" +
                palette.replace(".excalidraw.theme--dark", ".excalidraw")
            : code;
        }
        if (!id.endsWith(".js")) return;
        // Keep the same import limits in the readable and minified editor bundles.
        return code
          .replace(
            "DEFAULT_MAX_IMAGE_WIDTH_OR_HEIGHT = 1440",
            "DEFAULT_MAX_IMAGE_WIDTH_OR_HEIGHT = 4096",
          )
          .replace(
            "MAX_ALLOWED_FILE_BYTES = 4 * 1024 * 1024",
            "MAX_ALLOWED_FILE_BYTES = 16 * 1024 * 1024",
          )
          .replace(/=1440,(\w+)=4\*1024\*1024,/, "=4096,$1=16*1024*1024,")
          .replace(
            /libraryItems:\s*\w+\(\{\s*description:\s*"Excalidraw library files"\s*\}\)/g,
            "libraryItems:window.nonaLibraryFile()",
          )
          .replaceAll("Mermaid to Excalidraw", "Mermaid diagram")
          .replaceAll("as image in Excalidraw", "as an image in Nona Draw")
          .replaceAll("Excalidraw Library", "Shape library");
      },
    },
    VitePWA({
      injectRegister: false,
      manifest: {
        name: "Nona Draw",
        short_name: "Nona Draw",
        display: "standalone",
        theme_color: "#101b33",
        background_color: "#080d19",
        icons: [192, 512].map((s) => ({
          src: "/icon-" + s + ".png",
          sizes: s + "x" + s,
          type: "image/png",
        })),
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 8000000,
        globPatterns: ["**/*.{js,css,html,woff2,png,svg}"],
      },
    }),
  ],
});
