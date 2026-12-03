import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: "0.0.0.0",
    port: 5173,
    allowedHosts: true,
    proxy: {
      "/ws": { target: "ws://127.0.0.1:4777", ws: true },
      "/api": { target: "http://127.0.0.1:4777" },
    },
  },
  build: { outDir: "dist", sourcemap: false },
});