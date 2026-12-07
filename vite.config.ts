import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import path from "node:path";

export default defineConfig({
  plugins: [react(), tailwindcss(), viteSingleFile()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  base: "./",
  build: {
    target: "esnext",
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    sourcemap: false,
    modulePreload: false,
    rollupOptions: {
      output: {
        codeSplitting: false,
      },
    },
  },
  worker: {
    // Classic (IIFE) worker: module workers from blob: URLs are blocked under file://.
    format: "iife",
    rollupOptions: {
      output: {
        codeSplitting: false,
      },
    },
  },
});
