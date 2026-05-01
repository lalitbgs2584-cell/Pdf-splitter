// ── Element refs ─────────────────────────────────────────────────
const fileInput      = document.getElementById("file-input");
const uploadZone     = document.getElementById("upload-zone");
const fileChip       = document.getElementById("file-chip");
const fileChipName   = document.getElementById("file-chip-name");
const fileChipSize   = document.getElementById("file-chip-size");
const clearFileBtn   = document.getElementById("clear-file-btn");
const rangeInput     = document.getElementById("range");
const splitBtn       = document.getElementById("split-btn");
const resetBtn       = document.getElementById("reset-btn");
const downloadBtn    = document.getElementById("download-btn");
const statsRow       = document.getElementById("stats-row");
const statTotal      = document.getElementById("stat-total");
const statSelected   = document.getElementById("stat-selected");

const emptyState     = document.getElementById("empty-state");
const previewTopbar  = document.getElementById("preview-topbar");
const topbarBadge    = document.getElementById("topbar-badge");
const topbarFilename = document.getElementById("topbar-filename");
const pdfViewer      = document.getElementById("pdf-viewer");

// ── State ────────────────────────────────────────────────────────
let currentFile  = null;
let totalPages   = 0;
let splitBlob    = null;
let blobUrl      = null;  // current preview blob URL (must be revoked on reset)

// ── Parse range string → Set of 1-based page numbers ─────────────
function parseRange(str, total) {
    const pages = new Set();
    const parts = str.split(",").map(s => s.trim()).filter(Boolean);
    for (const part of parts) {
        if (part.includes("-")) {
            let [a, b] = part.split("-").map(Number);
            a = Math.max(1, isNaN(a) ? 1 : a);
            b = Math.min(total, isNaN(b) ? total : b);
            for (let i = a; i <= b; i++) pages.add(i);
        } else {
            const n = Number(part);
            if (n >= 1 && n <= total) pages.add(n);
        }
    }
    return pages;
}

// ── Update stat chips ─────────────────────────────────────────────
function updateStats() {
    const selected = parseRange(rangeInput.value, totalPages);
    statTotal.textContent    = totalPages;
    statSelected.textContent = selected.size;
    statsRow.style.display   = totalPages > 0 ? "flex" : "none";
}

rangeInput.addEventListener("input", updateStats);

// ── Load the PDF: get page count + show iframe ────────────────────
async function loadPreview(file) {
    // Revoke previous blob URL to avoid memory leak
    if (blobUrl) { URL.revokeObjectURL(blobUrl); blobUrl = null; }

    // Create a blob URL and point the iframe at it
    blobUrl = URL.createObjectURL(file);
    pdfViewer.src = blobUrl;
    pdfViewer.style.display = "block";
    emptyState.style.display = "none";
    previewTopbar.style.display = "flex";
    topbarFilename.textContent = file.name;
    topbarBadge.textContent = "Loading…";

    // Use pdf-lib (already loaded) to count pages — no extra library needed
    try {
        const { PDFDocument } = PDFLib;
        const arrayBuffer = await file.arrayBuffer();
        const doc = await PDFDocument.load(arrayBuffer, { ignoreEncryption: true });
        totalPages = doc.getPageCount();
        topbarBadge.textContent = `${totalPages} page${totalPages !== 1 ? "s" : ""}`;
        updateStats();
    } catch {
        topbarBadge.textContent = "PDF loaded";
    }
}

// ── File handling ─────────────────────────────────────────────────
async function handleFile(file) {
    if (!file || file.type !== "application/pdf") {
        alert("Please select a valid PDF file."); return;
    }
    if (file.size > 500 * 1024 * 1024) {
        alert("PDF size must be less than 500MB."); return;
    }

    currentFile = file;
    fileChip.style.display    = "flex";
    fileChipName.textContent  = file.name;
    fileChipSize.textContent  = (file.size / (1024 * 1024)).toFixed(2) + " MB";
    uploadZone.style.display  = "none";
    splitBlob = null;
    downloadBtn.style.display = "none";

    await loadPreview(file);
}

fileInput.addEventListener("change", () => {
    if (fileInput.files[0]) handleFile(fileInput.files[0]);
});

// Drag-and-drop on the upload zone
uploadZone.addEventListener("dragover", e => { e.preventDefault(); uploadZone.classList.add("drag-over"); });
uploadZone.addEventListener("dragleave", () => uploadZone.classList.remove("drag-over"));
uploadZone.addEventListener("drop", e => {
    e.preventDefault();
    uploadZone.classList.remove("drag-over");
    handleFile(e.dataTransfer.files[0]);
});

// Drag-and-drop anywhere on the preview area
document.getElementById("preview-main").addEventListener("dragover", e => e.preventDefault());
document.getElementById("preview-main").addEventListener("drop", e => {
    e.preventDefault();
    handleFile(e.dataTransfer.files[0]);
});

// ── Reset ────────────────────────────────────────────────────────
function resetAll() {
    fileInput.value          = "";
    currentFile              = null;
    totalPages               = 0;
    splitBlob                = null;

    if (blobUrl) { URL.revokeObjectURL(blobUrl); blobUrl = null; }
    pdfViewer.src            = "";
    pdfViewer.style.display  = "none";

    fileChip.style.display      = "none";
    uploadZone.style.display    = "block";
    emptyState.style.display    = "flex";
    previewTopbar.style.display = "none";
    rangeInput.value            = "";
    statsRow.style.display      = "none";
    downloadBtn.style.display   = "none";
}

clearFileBtn.addEventListener("click", resetAll);
resetBtn.addEventListener("click", resetAll);

// ── Split ────────────────────────────────────────────────────────
splitBtn.addEventListener("click", async () => {
    if (!currentFile) { alert("Please upload a PDF first."); return; }

    const rangeStr = rangeInput.value.trim();
    if (!rangeStr) { alert("Enter a page range first."); return; }

    const selected = [...parseRange(rangeStr, totalPages)].sort((a, b) => a - b);
    if (!selected.length) { alert("No valid pages in that range."); return; }

    splitBtn.textContent = "Processing…";
    splitBtn.disabled    = true;

    try {
        const { PDFDocument } = PDFLib;
        const arrayBuffer = await currentFile.arrayBuffer();
        const original    = await PDFDocument.load(arrayBuffer);
        const newPdf      = await PDFDocument.create();

        const indices = selected.map(p => p - 1); // 0-indexed
        const copied  = await newPdf.copyPages(original, indices);
        copied.forEach(pg => newPdf.addPage(pg));

        const pdfBytes = await newPdf.save();
        splitBlob = new Blob([pdfBytes], { type: "application/pdf" });

        downloadBtn.style.display = "flex";
    } catch (err) {
        alert("Split failed: " + err.message);
        console.error(err);
    } finally {
        splitBtn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg> Execute Split`;
        splitBtn.disabled = false;
    }
});

// ── Download ─────────────────────────────────────────────────────
downloadBtn.addEventListener("click", () => {
    if (!splitBlob) return;
    const url = URL.createObjectURL(splitBlob);
    const a   = document.createElement("a");
    a.href    = url;
    a.download = `split_${currentFile?.name || "output.pdf"}`;
    a.click();
    URL.revokeObjectURL(url);
});