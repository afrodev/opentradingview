import { defineConfig } from "vite";

// Relative base so a static build can still be opened from a folder.
// Local development proxies /api to the localhost data server.
export default defineConfig({
  base: "./",
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": "http://127.0.0.1:8787",
    },
  },
  preview: {
    port: 4173,
    strictPort: true,
    proxy: {
      "/api": "http://127.0.0.1:8787",
    },
  },
});
