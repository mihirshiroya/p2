import { defineConfig } from "vitest/config"
import react from "@vitejs/plugin-react"

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { "/api": process.env.EDGE_API_URL || "http://127.0.0.1:8090" },
    fs: { strict: true, allow: ["."] },
  },
  test: { include: ["src/**/*.test.ts"] },
})
