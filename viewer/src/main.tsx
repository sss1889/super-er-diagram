import { createRoot } from "react-dom/client";
import { Viewer } from "./viewer";
import "./styles.css";

createRoot(document.getElementById("root")!).render(<Viewer />);
