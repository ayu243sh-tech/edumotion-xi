import { PDFDocument } from "pdf-lib";
import { drawBlankBackground, renderPageObjects } from "@/lib/smartboardRender";

const A4_W = 595.28;
const A4_H = 841.89;

async function canvasToPngBytes(canvas) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) return null;
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Exports the complete annotated PDF — preserving original PDF pages and inserting
 * styled blank rough-work pages with crisp high-DPI vector annotations baked on top.
 */
export async function exportAnnotatedPdf({
  title = "Smartboard_Notes",
  originalPdfBytes = null,
  pageOrder = [],
  pagesMap = {},
  onProgress = null,
}) {
  const outDoc = await PDFDocument.create();
  let srcDoc = null;
  if (originalPdfBytes && originalPdfBytes.byteLength > 0) {
    srcDoc = await PDFDocument.load(originalPdfBytes, { ignoreEncryption: true });
  }

  const total = Math.max(1, pageOrder.length);
  for (let i = 0; i < pageOrder.length; i++) {
    const desc = pageOrder[i];
    if (onProgress) onProgress(Math.round(((i + 1) / total) * 90));

    const objects = Array.isArray(pagesMap[desc.key]) ? pagesMap[desc.key] : [];
    let page;
    let pw = A4_W;
    let ph = A4_H;

    if (desc.kind === "pdf" && srcDoc && desc.pdfPage >= 1 && desc.pdfPage <= srcDoc.getPageCount()) {
      const [copied] = await outDoc.copyPages(srcDoc, [desc.pdfPage - 1]);
      page = outDoc.addPage(copied);
      const sz = page.getSize();
      pw = sz.width;
      ph = sz.height;
    } else {
      page = outDoc.addPage([A4_W, A4_H]);
      // Draw rough-work page background onto raster layer at crisp 2x resolution
      const bgCanvas = document.createElement("canvas");
      const scale = 2;
      bgCanvas.width = Math.round(pw * scale);
      bgCanvas.height = Math.round(ph * scale);
      const bgCtx = bgCanvas.getContext("2d");
      drawBlankBackground(bgCtx, bgCanvas.width, bgCanvas.height, desc.bg || "white");
      renderPageObjects(bgCtx, objects, bgCanvas.width, bgCanvas.height, null);
      const pngBytes = await canvasToPngBytes(bgCanvas);
      if (pngBytes) {
        const pngImg = await outDoc.embedPng(pngBytes);
        page.drawImage(pngImg, { x: 0, y: 0, width: pw, height: ph });
      }
      continue;
    }

    if (objects.length > 0) {
      const overlay = document.createElement("canvas");
      const scale = 2;
      overlay.width = Math.round(pw * scale);
      overlay.height = Math.round(ph * scale);
      const ctx = overlay.getContext("2d");
      renderPageObjects(ctx, objects, overlay.width, overlay.height, null);
      const pngBytes = await canvasToPngBytes(overlay);
      if (pngBytes) {
        const pngImg = await outDoc.embedPng(pngBytes);
        page.drawImage(pngImg, { x: 0, y: 0, width: pw, height: ph });
      }
    }
  }

  if (onProgress) onProgress(100);
  const finalBytes = await outDoc.save();
  const blob = new Blob([finalBytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const cleanName = String(title || "Annotated_Notes")
    .replace(/[^a-zA-Z0-9_\- ]+/g, "")
    .trim()
    .replace(/\s+/g, "_") || "Annotated_Notes";

  const a = document.createElement("a");
  a.href = url;
  a.download = `${cleanName}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
