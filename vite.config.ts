import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// A static copy can link to the HTTPS game without collecting credentials.
const accountSite = process.env.POLYGON_ACCOUNT_SITE?.trim().replace(/\/$/, "") || "https://polygon-siege-production.up.railway.app";
if (accountSite && (!accountSite.startsWith("https://") || new URL(accountSite).origin !== accountSite)) {
  throw new Error("POLYGON_ACCOUNT_SITE must be an HTTPS origin, for example https://game.example.org");
}

// https://vite.dev/config/
export default defineConfig({
  define: { __ACCOUNT_SITE__: JSON.stringify(accountSite) },
  plugins: [react(), tailwindcss(), viteSingleFile()],
  base: '/Polygon-Siege/',
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
