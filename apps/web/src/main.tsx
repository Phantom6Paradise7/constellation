import "./without-eval.js";
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app.js";

const element = document.getElementById("root");
if (element === null) throw new Error("The page has no #root element.");
createRoot(element).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
