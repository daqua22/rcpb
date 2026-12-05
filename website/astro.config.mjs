import { defineConfig } from "astro/config";
import { fileURLToPath } from "node:url";
export default defineConfig({
  site: "https://rcpb.kozar.dev",
  output: "static",
  trailingSlash: "always",
  devToolbar: { enabled: false },
  server: { port: 4321, host: "127.0.0.1" },
  vite: {
    build: { assetsInlineLimit: 0 },
    worker: { format: "es" },
    define: {
      __RCPB_REPO_ROOT__: JSON.stringify(
        fileURLToPath(new URL("../", import.meta.url)),
      ),
    },
  },
  markdown: { shikiConfig: { theme: "github-dark" } },
});
