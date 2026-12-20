import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { cpSync } from "node:fs";
cpSync("node_modules/@excalidraw/excalidraw/dist/prod/fonts", "public/fonts", {
  recursive: true,
});
export default defineConfig({
  server: { strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  optimizeDeps:{exclude:['@excalidraw/excalidraw']},
  plugins: [
    {
      name:'nona-editor-labels',
      enforce:'pre',
      transform(code,id){
        if(!id.includes('/@excalidraw/excalidraw/dist/')||!id.endsWith('.js'))return
        return code.replaceAll('Mermaid to Excalidraw','Mermaid diagram').replaceAll('as image in Excalidraw','as an image in Nona Draw').replaceAll('Excalidraw Library','Shape library')
      }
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
