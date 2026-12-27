import { createRoot, hydrateRoot } from "react-dom/client";
import type { DehydratedState } from "@tanstack/react-query";
import { setBaseUrl } from "@workspace/api-client-react";
import emailjs from "@emailjs/browser";
import App, { createQueryClient } from "./App";
import "./index.css";

declare global {
  interface Window {
    __REACT_QUERY_STATE__?: DehydratedState;
  }
}

const emailjsKey = import.meta.env.VITE_EMAILJS_PUBLIC_KEY;
if (emailjsKey) {
  emailjs.init(emailjsKey);
}

setBaseUrl(import.meta.env.VITE_API_URL ?? "http://localhost:3000");

const rootElement = document.getElementById("root")!;
const dehydratedState = window.__REACT_QUERY_STATE__;
const queryClient = createQueryClient();

const hasSsrContent =
  rootElement.innerHTML.trim().length > 0 &&
  !rootElement.innerHTML.includes("<!--app-html-->");

const appTree = <App client={queryClient} dehydratedState={dehydratedState} />;

if (hasSsrContent) {
  hydrateRoot(rootElement, appTree);
} else {
  createRoot(rootElement).render(appTree);
}
