import { defineConfig } from "vite";

// Relative base so the same build works on GitHub Pages project sites
// (https://<user>.github.io/opentradingview/) and at a domain root.
export default defineConfig({
  base: "./",
  server: {
    port: 5173,
    strictPort: true,
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
});
