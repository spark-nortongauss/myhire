import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { fileURLToPath, URL } from "node:url";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: r("."),
  base: "/v2/",
  plugins: [vue()],
  envDir: r(".."),
  envPrefix: ["VITE_", "NEXT_PUBLIC_"],
  resolve: { alias: { "@web": r("./src"), "@shared": r("../lib") } },
  build: {
    outDir: r("../public/v2"),
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
    rollupOptions: { output: { manualChunks: { three: ["three"], vue: ["vue", "vue-router", "pinia"] } } },
  },
  server: { port: 5173, proxy: { "/api": "http://localhost:3000", "/auth": "http://localhost:3000" } },
});
