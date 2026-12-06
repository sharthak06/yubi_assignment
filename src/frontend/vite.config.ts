import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Run as `vite build src/frontend`, so paths are relative to this folder.
export default defineConfig({
  plugins: [react()],
  build: { outDir: "../../dist/frontend", emptyOutDir: true },
  server: { proxy: { "/v1": "http://localhost:3000" } },
});
