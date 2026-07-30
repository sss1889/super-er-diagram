import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The viewer is a single static page. `base: "./"` keeps every asset path
// relative so the generated site works from any sub-path (GitHub Pages,
// S3 prefix, `python3 -m http.server` in a subdirectory, …).
export default defineConfig({
  plugins: [react()],
  base: "./",
  build: {
    outDir: "../dist/viewer",
    emptyOutDir: true,
  },
});
