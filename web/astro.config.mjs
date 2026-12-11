// @ts-check
import { defineConfig } from "astro/config";
import vercel from "@astrojs/vercel";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  site: process.env.PUBLIC_BASE_URL || "https://egela-mcp.vercel.app",
  output: "server",
  adapter: vercel({ maxDuration: 60 }),
  security: { checkOrigin: false },
  build: { inlineStylesheets: "never" },
  vite: { plugins: [tailwindcss()], build: { assetsInlineLimit: 0 } },
});
