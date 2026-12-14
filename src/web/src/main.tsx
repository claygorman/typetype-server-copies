import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "./index.css";

const App = () => (
  <main className="min-h-screen bg-neutral-950 p-8 text-neutral-100">
    <h1 className="text-xl font-semibold">Server copies</h1>
  </main>
);

const root = document.getElementById("root");

if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
