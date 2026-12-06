import { createRoot } from "react-dom/client";
import Blog from "./Blog";
import "../../app/globals.css";
import "./themes.css";
import "./article-reader.css";
import "./blog.css";
import "katex/dist/katex.min.css";

const apiBase = "https://tony-journal-heruo.prime-gleam-7947.chatgpt.site";
createRoot(document.getElementById("root")!).render(<Blog apiBase={apiBase}/>);
