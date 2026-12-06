import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { themeBootstrap } from "./github/blog/theme";

export default defineConfig({
  root: fileURLToPath(new URL("./github/blog", import.meta.url)),
  base: "./",
  publicDir: false,
  plugins: [
    react(),
    {
      name: "heruo-blog-theme",
      transformIndexHtml: () => [{ tag: "script", children: themeBootstrap, injectTo: "head-prepend" }],
    },
  ],
  build: { outDir: fileURLToPath(new URL("./docs/blog", import.meta.url)), emptyOutDir: true },
});
