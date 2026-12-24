// DOM handles used across the app (status line, run button, progress bar…).
import "./compute-source.js"; // evaluation order — see ../app.js

// ------- Shared DOM handles -------
export const demFile = document.getElementById("dem-file");
export const demMeta = document.getElementById("dem-meta");
export const status = document.getElementById("status");
export const runBtn = document.getElementById("run");
export const progress = document.getElementById("progress");
export const progressBar = progress.querySelector(".bar");
export const resultMeta = document.getElementById("result-meta");

// The bottom-sheet layout (a phone held upright, or any narrow window). The
// stylesheet and the inline sheet controller in index.html state the same
// condition — change the three together.
export const PHONE_LAYOUT = window.matchMedia("(max-width: 860px) and (min-height: 501px), (max-width: 639px)");
