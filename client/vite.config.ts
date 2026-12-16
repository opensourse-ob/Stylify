import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  build: mode === "demo" ? { rollupOptions: { input: "demo.html" } } : undefined,
  server: {
    host: true,
    proxy: { "/api": "http://localhost:3000" },
  },
}));
