import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const backendTarget = process.env.OPENCREW_SERVER_TARGET ?? "http://127.0.0.1:4777";
const websocketTarget = backendTarget.replace(/^http:/, "ws:").replace(/^https:/, "wss:");

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: "0.0.0.0",
    port: 5173,
    allowedHosts: ["localhost", "127.0.0.1", "::1", ".e2b.app"],
    headers: {
      "Content-Security-Policy": "frame-ancestors 'self' https://arena.ai https://*.arena.ai",
    },
    proxy: {
      "/ws": { target: websocketTarget, ws: true },
      "/api": { target: backendTarget, ws: true },
    },
  },
  build: { outDir: "dist", sourcemap: false },
});