import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { accountSite, migrationRoute } from "./account/migration";
import { hasProgress } from "./account/progress";
import { loadBest, loadPendingResult, loadScores } from "./game/storage";
import { loadMeta } from "./game/meta";

const route = migrationRoute(new URL(location.href), accountSite, () =>
  !!loadPendingResult() || hasProgress({ version: 1, meta: loadMeta(), scores: loadScores(), best: loadBest() }));
if (route && route !== 'transfer') {
  location.replace(route);
} else {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
