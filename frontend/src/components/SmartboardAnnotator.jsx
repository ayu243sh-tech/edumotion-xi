import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Circle,
  CloudCheck,
  CloudOff,
  Copy,
  Download,
  Eraser,
  ExternalLink,
  GitBranch,
  Globe,
  Hand,
  Highlighter,
  Layers,
  Loader2,
  Lock,
  Maximize2,
  Minus,
  MousePointer2,
  PenTool,
  Plus,
  Redo2,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { toast } from "sonner";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf";
import {
  buildPdfPageOrder,
  clearDraftLocal,
  fetchAllSmartboardPages,
  fetchSmartboardPdfBytes,
  loadDraftLocal,
  makeBlankPageDescriptor,
  saveDraftLocal,
  saveSmartboardPage,
  updateSmartboardDoc,
  uploadSmartboardPdf,
} from "@/lib/smartboardDb";
import {
  drawBlankBackground,
  drawMindEdge,
  drawShape,
  drawStroke,
  duplicateObject,
  HIGHLIGHTER_COLORS,
  hitTestNode,
  hitTestObject,
  INK_COLORS,
  makeObjId,
  NODE_THEMES,
  renderPageObjects,
  renderSelectionOutline,
  STICKY_THEMES,
  translateObject,
} from "@/lib/smartboardRender";
import { exportAnnotatedPdf } from "@/lib/smartboardExport";

pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.js";

const A4_RATIO = 841.89 / 595.28;
const MAX_HISTORY = 40;
const AUTOSAVE_DEBOUNCE_MS = 1200;

const PEN_WIDTHS = [
  { id: "s", label: "Fine", val: 0.0021, dot: 5 },
  { id: "m", label: "Medium", val: 0.0036, dot: 8 },
  { id: "l", label: "Bold", val: 0.006, dot: 11 },
  { id: "xl", label: "Brush", val: 0.0105, dot: 15 },
];

const HI_WIDTHS = [
  { id: "thin", label: "Narrow", val: 0.016, bar: 7 },
  { id: "wide", label: "Wide", val: 0.026, bar: 12 },
];

const BLANK_STYLES = [
  { id: "white", label: "Plain White", desc: "Clean sheet", cls: "bg-white border-[#E7E5E4]" },
  { id: "ruled", label: "Notebook Ruled", desc: "Line-by-line notes", cls: "bg-[#FFFDF9] border-[#DBEAFE]" },
  { id: "grid", label: "Dot Grid", desc: "Mind maps & graphs", cls: "bg-[#FAF9F6] border-[#D6D3D1]" },
  { id: "chalkboard", label: "Green Board", desc: "Classic classroom", cls: "bg-[#14302A] border-[#14302A] text-white" },
];

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function simplifyPoints(pts, minDist = 0.0018) {
  if (pts.length <= 2) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = out[out.length - 1];
    const cur = pts[i];
    if (Math.hypot(cur[0] - prev[0], cur[1] - prev[1]) >= minDist) {
      out.push(cur);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export default function SmartboardAnnotator({
  docMeta,
  user,
  readOnly = false,
  onBack,
  onDocChange,
}) {
  const [meta, setMeta] = useState(docMeta);
  const [pageOrder, setPageOrder] = useState(
    Array.isArray(docMeta?.pageOrder) && docMeta.pageOrder.length > 0
      ? docMeta.pageOrder
      : [makeBlankPageDescriptor("white")]
  );
  const [activeIdx, setActiveIdx] = useState(0);
  const [zoom, setZoom] = useState(1);
  // Slide-over pages drawer starts closed so canvas gets full glorious width!
  const [pagesOpen, setPagesOpen] = useState(false);
  const [blankMenuOpen, setBlankMenuOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  // Title editing
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(docMeta?.title || "Untitled Board");

  // PDF loading state
  const [pdfDoc, setPdfDoc] = useState(null);
  const [pdfBytes, setPdfBytes] = useState(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfNotice, setPdfNotice] = useState("");
  const [uploadingReplacement, setUploadingReplacement] = useState(false);

  // Active tool & modern contextual properties
  const [tool, setTool] = useState(readOnly ? "pan" : "pen");
  const [shapeKind, setShapeKind] = useState("arrow");
  const [shapeFill, setShapeFill] = useState(false);
  const [mindSubTool, setMindSubTool] = useState("node"); // "node" | "connect"
  const [inkColor, setInkColor] = useState(INK_COLORS[0].value);
  const [hiColor, setHiColor] = useState(HIGHLIGHTER_COLORS[0].value);
  const [penWidth, setPenWidth] = useState(PEN_WIDTHS[1].val);
  const [hiWidth, setHiWidth] = useState(HI_WIDTHS[1].val);
  const [stickyTheme, setStickyTheme] = useState("amber");
  const [nodeTheme, setNodeTheme] = useState("maroon");
  const [stylusOnly, setStylusOnly] = useState(false);
  const [spacePan, setSpacePan] = useState(false);

  // Annotations & undo/redo
  const [pagesMap, setPagesMap] = useState({});
  const versionsRef = useRef({});
  const pagesMapRef = useRef({});
  const [selectedId, setSelectedId] = useState(null);
  const [historyTick, setHistoryTick] = useState(0);
  const undoStackRef = useRef({});
  const redoStackRef = useRef({});

  // Save & export status
  const [saveState, setSaveState] = useState("saved");
  const saveTimerRef = useRef(null);
  const dirtyKeysRef = useRef(new Set());
  const [exportPct, setExportPct] = useState(null);

  // Clean inline text/sticky/node editor
  const [editorObj, setEditorObj] = useState(null);

  // Canvas & layout refs
  const viewportRef = useRef(null);
  const baseCanvasRef = useRef(null);
  const committedCanvasRef = useRef(null);
  const liveCanvasRef = useRef(null);
  const [pageCssSize, setPageCssSize] = useState({ w: 800, h: Math.round(800 * A4_RATIO) });
  const [aspectTick, setAspectTick] = useState(0);
  const baseAspectRef = useRef(A4_RATIO);
  const pdfRenderTaskRef = useRef(null);

  // Mutable live-gesture refs (ZERO React re-renders during drawing!)
  const gestureRef = useRef(null);
  const rafRef = useRef(0);
  const panStateRef = useRef(null);
  const fileInputRef = useRef(null);

  const activePage = pageOrder[activeIdx] || pageOrder[0];
  const activeKey = activePage?.key;
  const activeObjects = useMemo(
    () => (activeKey ? pagesMap[activeKey] || [] : []),
    [pagesMap, activeKey]
  );

  useEffect(() => {
    pagesMapRef.current = pagesMap;
  }, [pagesMap]);

  // ---------- Load metadata, pages & PDF ----------
  useEffect(() => {
    let cancelled = false;
    setMeta(docMeta);
    setTitleDraft(docMeta?.title || "Untitled Board");
    setPageOrder(
      Array.isArray(docMeta?.pageOrder) && docMeta.pageOrder.length > 0
        ? docMeta.pageOrder
        : [makeBlankPageDescriptor("white")]
    );
    setActiveIdx(0);
    setSelectedId(null);

    fetchAllSmartboardPages(docMeta.id)
      .then((map) => {
        if (cancelled) return;
        const merged = { ...map };
        if (!readOnly && Array.isArray(docMeta.pageOrder)) {
          let recovered = 0;
          for (const desc of docMeta.pageOrder) {
            const local = loadDraftLocal(docMeta.id, desc.key);
            if (local && Array.isArray(local.objects)) {
              merged[desc.key] = local.objects;
              dirtyKeysRef.current.add(desc.key);
              recovered++;
            }
          }
          if (recovered > 0) {
            setSaveState("dirty");
            toast.info(`Recovered ${recovered} unsaved draft page(s). Syncing…`);
          }
        }
        setPagesMap(merged);
      })
      .catch(() => {
        if (!cancelled) setPagesMap({});
      });

    if (docMeta.sourceType === "upload" || docMeta.sourceType === "chapter_pdf") {
      setPdfLoading(true);
      setPdfNotice("");
      fetchSmartboardPdfBytes(user, docMeta)
        .then(async (bytes) => {
          if (cancelled || !bytes) return;
          setPdfBytes(bytes);
          const task = pdfjsLib.getDocument({ data: bytes.slice(0) });
          const pdf = await task.promise;
          if (cancelled) {
            pdf.destroy?.();
            return;
          }
          setPdfDoc(pdf);
          const hasPdfEntries = (docMeta.pageOrder || []).some((p) => p.kind === "pdf");
          if (!hasPdfEntries && pdf.numPages > 0 && !readOnly) {
            const nextOrder = buildPdfPageOrder(pdf.numPages);
            setPageOrder(nextOrder);
            updateSmartboardDoc(docMeta.id, { pageOrder: nextOrder }).catch(() => {});
          }
        })
        .catch((err) => {
          if (cancelled) return;
          setPdfDoc(null);
          setPdfBytes(null);
          setPdfNotice(
            err?.message ||
              "Could not load this external PDF directly. Upload the PDF from your device to annotate smoothly."
          );
        })
        .finally(() => {
          if (!cancelled) setPdfLoading(false);
        });
    } else {
      setPdfDoc(null);
      setPdfBytes(null);
      setPdfNotice("");
    }

    return () => {
      cancelled = true;
    };
  }, [docMeta, user, readOnly]);

  // ---------- Responsive Page Sizing ----------
  useEffect(() => {
    const updateSize = () => {
      const vp = viewportRef.current;
      const avail = vp ? vp.clientWidth - (window.innerWidth < 640 ? 24 : 72) : 840;
      const baseW = Math.max(300, Math.min(920, avail));
      const w = Math.round(baseW * zoom);
      const h = Math.round(w * baseAspectRef.current);
      setPageCssSize({ w, h });
    };
    updateSize();
    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, [zoom, aspectTick]);

  // ---------- Smooth Trackpad / Ctrl+Wheel Zoom ----------
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.1 : -0.1;
        setZoom((z) => Math.max(0.55, Math.min(2.4, +(z + delta).toFixed(2))));
      }
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, []);

  // ---------- Render Base Layer (PDF Page or Blank Surface) ----------
  useEffect(() => {
    const canvas = baseCanvasRef.current;
    if (!canvas || !activePage) return;
    let cancelled = false;
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    const drawBlank = () => {
      if (Math.abs(baseAspectRef.current - A4_RATIO) > 0.005) {
        baseAspectRef.current = A4_RATIO;
        setAspectTick((t) => t + 1);
      }
      const w = pageCssSize.w;
      const h = Math.round(w * A4_RATIO);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      const ctx = canvas.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawBlankBackground(ctx, w, h, activePage.bg || "white");
    };

    if (activePage.kind === "pdf" && pdfDoc && activePage.pdfPage <= pdfDoc.numPages) {
      pdfDoc
        .getPage(activePage.pdfPage)
        .then(async (page) => {
          if (cancelled) return;
          const vp1 = page.getViewport({ scale: 1 });
          const ratio = vp1.height / vp1.width;
          if (Math.abs(baseAspectRef.current - ratio) > 0.005) {
            baseAspectRef.current = ratio;
            setAspectTick((t) => t + 1);
          }
          const w = pageCssSize.w;
          const scaledVp = page.getViewport({ scale: (w * dpr) / vp1.width });
          canvas.width = Math.round(scaledVp.width);
          canvas.height = Math.round(scaledVp.height);
          canvas.style.width = `${w}px`;
          canvas.style.height = `${Math.round(w * ratio)}px`;
          const ctx = canvas.getContext("2d", { alpha: false });
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          if (pdfRenderTaskRef.current) {
            try {
              pdfRenderTaskRef.current.cancel();
            } catch {
              // ignore
            }
          }
          const renderTask = page.render({ canvasContext: ctx, viewport: scaledVp });
          pdfRenderTaskRef.current = renderTask;
          try {
            await renderTask.promise;
          } catch {
            // cancelled
          }
        })
        .catch(() => {
          if (!cancelled) drawBlank();
        });
    } else {
      drawBlank();
    }

    return () => {
      cancelled = true;
    };
  }, [activePage, pdfDoc, pageCssSize.w]);

  // ---------- Render Committed Vector Layer ----------
  useEffect(() => {
    const cCanvas = committedCanvasRef.current;
    const lCanvas = liveCanvasRef.current;
    if (!cCanvas || !lCanvas) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const { w, h } = pageCssSize;
    for (const c of [cCanvas, lCanvas]) {
      const targetW = Math.round(w * dpr);
      const targetH = Math.round(h * dpr);
      if (c.width !== targetW || c.height !== targetH) {
        c.width = targetW;
        c.height = targetH;
      }
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
    }

    const ctx = cCanvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderPageObjects(ctx, activeObjects, w, h, selectedId);
    if (selectedId) {
      const selObj = activeObjects.find((o) => o.id === selectedId);
      if (selObj) renderSelectionOutline(ctx, selObj, w, h);
    }
  }, [activeObjects, pageCssSize, selectedId]);

  // ---------- Auto-Save Engine ----------
  const flushSaves = useCallback(async () => {
    if (readOnly) return;
    const keys = Array.from(dirtyKeysRef.current);
    if (keys.length === 0) return;
    setSaveState("saving");
    let anyFailed = false;
    for (const key of keys) {
      const objs = pagesMapRef.current[key] || [];
      try {
        const nextVer = await saveSmartboardPage(meta.id, key, objs, versionsRef.current[key] || 0);
        versionsRef.current[key] = nextVer;
        dirtyKeysRef.current.delete(key);
        clearDraftLocal(meta.id, key);
      } catch {
        anyFailed = true;
      }
    }
    if (anyFailed) setSaveState("offline");
    else if (dirtyKeysRef.current.size === 0) setSaveState("saved");
  }, [meta.id, readOnly]);

  const scheduleAutoSave = useCallback(
    (pageKey, nextObjects) => {
      if (readOnly) return;
      saveDraftLocal(meta.id, pageKey, nextObjects);
      dirtyKeysRef.current.add(pageKey);
      setSaveState("dirty");
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => flushSaves(), AUTOSAVE_DEBOUNCE_MS);
    },
    [meta.id, readOnly, flushSaves]
  );

  useEffect(() => {
    const onOnline = () => {
      if (dirtyKeysRef.current.size > 0) flushSaves();
    };
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("online", onOnline);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [flushSaves]);

  // ---------- Commit & Undo/Redo ----------
  const commitPageObjects = useCallback(
    (pageKey, nextObjects, pushUndo = true) => {
      if (readOnly || !pageKey) return;
      if (pushUndo) {
        const prev = pagesMapRef.current[pageKey] || [];
        const stack = undoStackRef.current[pageKey] || [];
        undoStackRef.current[pageKey] = [...stack.slice(-(MAX_HISTORY - 1)), prev];
        redoStackRef.current[pageKey] = [];
        setHistoryTick((t) => t + 1);
      }
      pagesMapRef.current = { ...pagesMapRef.current, [pageKey]: nextObjects };
      setPagesMap((prev) => ({ ...prev, [pageKey]: nextObjects }));
      scheduleAutoSave(pageKey, nextObjects);
    },
    [readOnly, scheduleAutoSave]
  );

  const handleUndo = useCallback(() => {
    if (readOnly || !activeKey) return;
    const uStack = undoStackRef.current[activeKey] || [];
    if (uStack.length === 0) return;
    const previous = uStack[uStack.length - 1];
    undoStackRef.current[activeKey] = uStack.slice(0, -1);
    const cur = pagesMapRef.current[activeKey] || [];
    redoStackRef.current[activeKey] = [...(redoStackRef.current[activeKey] || []), cur];
    setHistoryTick((t) => t + 1);
    setSelectedId(null);
    commitPageObjects(activeKey, previous, false);
  }, [readOnly, activeKey, commitPageObjects]);

  const handleRedo = useCallback(() => {
    if (readOnly || !activeKey) return;
    const rStack = redoStackRef.current[activeKey] || [];
    if (rStack.length === 0) return;
    const next = rStack[rStack.length - 1];
    redoStackRef.current[activeKey] = rStack.slice(0, -1);
    const cur = pagesMapRef.current[activeKey] || [];
    undoStackRef.current[activeKey] = [...(undoStackRef.current[activeKey] || []), cur];
    setHistoryTick((t) => t + 1);
    setSelectedId(null);
    commitPageObjects(activeKey, next, false);
  }, [readOnly, activeKey, commitPageObjects]);

  const deleteSelected = useCallback(() => {
    if (readOnly || !selectedId || !activeKey) return;
    const cur = pagesMapRef.current[activeKey] || [];
    const next = cur.filter(
      (o) => o.id !== selectedId && o.fromId !== selectedId && o.toId !== selectedId
    );
    setSelectedId(null);
    commitPageObjects(activeKey, next);
  }, [readOnly, selectedId, activeKey, commitPageObjects]);

  const duplicateSelected = useCallback(() => {
    if (readOnly || !selectedId || !activeKey) return;
    const cur = pagesMapRef.current[activeKey] || [];
    const orig = cur.find((o) => o.id === selectedId);
    const copy = duplicateObject(orig);
    if (!copy) return;
    setSelectedId(copy.id);
    commitPageObjects(activeKey, [...cur, copy]);
  }, [readOnly, selectedId, activeKey, commitPageObjects]);

  const clearCurrentPage = () => {
    if (readOnly || !activeKey) return;
    setConfirmClear(false);
    setSelectedId(null);
    commitPageObjects(activeKey, []);
    toast.success("Page cleared (Undo anytime).");
  };

  // ---------- Keyboard Shortcuts ----------
  useEffect(() => {
    const onKeyDown = (e) => {
      if (editorObj || editingTitle) return;
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.code === "Space" && !spacePan) {
        e.preventDefault();
        setSpacePan(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selectedId && !readOnly) {
        e.preventDefault();
        deleteSelected();
        return;
      }
      if (readOnly) return;
      const k = e.key.toLowerCase();
      if (k === "v") setTool("select");
      else if (k === "h") setTool("pan");
      else if (k === "p") setTool("pen");
      else if (k === "m") setTool("highlighter");
      else if (k === "e") setTool("eraser");
      else if (k === "s") setTool("shape");
      else if (k === "t") setTool("text");
      else if (k === "n") setTool("sticky");
      else if (k === "b") setTool("mind");
    };
    const onKeyUp = (e) => {
      if (e.code === "Space") setSpacePan(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [editorObj, editingTitle, spacePan, handleUndo, handleRedo, selectedId, readOnly, deleteSelected]);

  // ---------- Zero-Lag rAF Pointer Engine ----------
  const getNormalizedCoords = (e) => {
    const rect = liveCanvasRef.current.getBoundingClientRect();
    return [
      clamp01((e.clientX - rect.left) / Math.max(1, rect.width)),
      clamp01((e.clientY - rect.top) / Math.max(1, rect.height)),
    ];
  };

  const clearLiveCanvas = () => {
    const c = liveCanvasRef.current;
    if (!c) return;
    c.getContext("2d").clearRect(0, 0, pageCssSize.w, pageCssSize.h);
  };

  const drawLiveFrame = () => {
    rafRef.current = 0;
    const g = gestureRef.current;
    const c = liveCanvasRef.current;
    if (!g || !c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const ctx = c.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, pageCssSize.w, pageCssSize.h);

    if (g.kind === "stroke") {
      drawStroke(ctx, g.obj, pageCssSize.w, pageCssSize.h);
    } else if (g.kind === "shape") {
      drawShape(ctx, g.obj, pageCssSize.w, pageCssSize.h);
    } else if (g.kind === "connect") {
      const nodesById = new Map();
      nodesById.set(g.fromNode.id, g.fromNode);
      nodesById.set("__cursor__", { id: "__cursor__", x: g.cx, y: g.cy, w: 0.01, h: 0.01 });
      drawMindEdge(
        ctx,
        { fromId: g.fromNode.id, toId: "__cursor__", color: "#7B1E1E" },
        nodesById,
        pageCssSize.w,
        pageCssSize.h
      );
    }
  };

  const scheduleLiveFrame = () => {
    if (!rafRef.current) rafRef.current = requestAnimationFrame(drawLiveFrame);
  };

  const onPointerDown = (e) => {
    if (e.button === 2) return;
    setBlankMenuOpen(false);
    setConfirmClear(false);

    const effectiveTool = readOnly || spacePan ? "pan" : tool;

    if (effectiveTool === "pan") {
      const vp = viewportRef.current;
      if (!vp) return;
      panStateRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        scrollLeft: vp.scrollLeft,
        scrollTop: vp.scrollTop,
      };
      e.currentTarget.setPointerCapture?.(e.pointerId);
      return;
    }

    if (stylusOnly && e.pointerType === "touch") return;
    if (!activeKey) return;

    const [nx, ny] = getNormalizedCoords(e);
    e.currentTarget.setPointerCapture?.(e.pointerId);

    if (effectiveTool === "pen" || effectiveTool === "highlighter") {
      const isHi = effectiveTool === "highlighter";
      gestureRef.current = {
        kind: "stroke",
        obj: {
          id: makeObjId(isHi ? "hi" : "pen"),
          type: isHi ? "highlighter" : "pen",
          color: isHi ? hiColor : inkColor,
          width: isHi ? hiWidth : penWidth,
          points: [[nx, ny]],
        },
      };
      scheduleLiveFrame();
      return;
    }

    if (effectiveTool === "eraser") {
      const cur = pagesMapRef.current[activeKey] || [];
      const hit = hitTestObject(cur, nx, ny, 0.025);
      if (hit) {
        const next = cur.filter(
          (o) => o.id !== hit.id && o.fromId !== hit.id && o.toId !== hit.id
        );
        commitPageObjects(activeKey, next);
      }
      gestureRef.current = { kind: "eraser", erasedAny: Boolean(hit) };
      return;
    }

    if (effectiveTool === "shape") {
      gestureRef.current = {
        kind: "shape",
        obj: {
          id: makeObjId("sh"),
          type: "shape",
          shape: shapeKind,
          x1: nx,
          y1: ny,
          x2: nx,
          y2: ny,
          color: inkColor,
          width: penWidth,
          fill: shapeFill && (shapeKind === "rect" || shapeKind === "circle") ? inkColor : "",
        },
      };
      scheduleLiveFrame();
      return;
    }

    if (effectiveTool === "mind") {
      if (mindSubTool === "connect") {
        const cur = pagesMapRef.current[activeKey] || [];
        const fromNode = hitTestNode(cur, nx, ny);
        if (!fromNode) {
          toast.info("Drag from one mind map node to another node to connect.");
          return;
        }
        gestureRef.current = { kind: "connect", fromNode, cx: nx, cy: ny };
        scheduleLiveFrame();
      } else {
        const nw = 0.22;
        const nh = 0.088;
        const node = {
          id: makeObjId("node"),
          type: "node",
          x: clamp01(nx - nw / 2),
          y: clamp01(ny - nh / 2),
          w: nw,
          h: nh,
          text: "",
          theme: nodeTheme,
          fontSize: 0.017,
        };
        const cur = pagesMapRef.current[activeKey] || [];
        commitPageObjects(activeKey, [...cur, node]);
        setSelectedId(node.id);
        setEditorObj({ id: node.id, type: "node", text: "", theme: node.theme, isNew: true });
      }
      return;
    }

    if (effectiveTool === "text") {
      const tObj = {
        id: makeObjId("txt"),
        type: "text",
        x: Math.min(0.75, nx),
        y: Math.min(0.9, ny),
        w: 0.28,
        text: "",
        color: inkColor,
        fontSize: 0.022,
      };
      const cur = pagesMapRef.current[activeKey] || [];
      commitPageObjects(activeKey, [...cur, tObj]);
      setSelectedId(tObj.id);
      setEditorObj({ id: tObj.id, type: "text", text: "", color: tObj.color, isNew: true });
      return;
    }

    if (effectiveTool === "sticky") {
      const sw = 0.23;
      const sh = 0.16;
      const sObj = {
        id: makeObjId("stk"),
        type: "sticky",
        x: clamp01(nx - sw / 2),
        y: clamp01(ny - sh / 2),
        w: sw,
        h: sh,
        text: "",
        theme: stickyTheme,
        fontSize: 0.0155,
      };
      const cur = pagesMapRef.current[activeKey] || [];
      commitPageObjects(activeKey, [...cur, sObj]);
      setSelectedId(sObj.id);
      setEditorObj({ id: sObj.id, type: "sticky", text: "", theme: sObj.theme, isNew: true });
      return;
    }

    if (effectiveTool === "select") {
      const cur = pagesMapRef.current[activeKey] || [];
      const hit = hitTestObject(cur, nx, ny, 0.024);
      setSelectedId(hit ? hit.id : null);
      if (hit) {
        gestureRef.current = {
          kind: "drag",
          objId: hit.id,
          startX: nx,
          startY: ny,
          lastX: nx,
          lastY: ny,
          moved: false,
          snapshot: cur,
        };
      }
    }
  };

  const onPointerMove = (e) => {
    if (panStateRef.current) {
      const vp = viewportRef.current;
      if (vp) {
        vp.scrollLeft = panStateRef.current.scrollLeft - (e.clientX - panStateRef.current.startX);
        vp.scrollTop = panStateRef.current.scrollTop - (e.clientY - panStateRef.current.startY);
      }
      return;
    }

    const g = gestureRef.current;
    if (!g || !activeKey) return;

    if (g.kind === "stroke") {
      const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [e];
      for (const ev of events) {
        const [nx, ny] = getNormalizedCoords(ev);
        const pts = g.obj.points;
        const last = pts[pts.length - 1];
        if (!last || Math.hypot(nx - last[0], ny - last[1]) >= 0.001) {
          pts.push([nx, ny]);
        }
      }
      scheduleLiveFrame();
      return;
    }

    const [nx, ny] = getNormalizedCoords(e);

    if (g.kind === "shape") {
      g.obj.x2 = nx;
      g.obj.y2 = ny;
      scheduleLiveFrame();
      return;
    }

    if (g.kind === "connect") {
      g.cx = nx;
      g.cy = ny;
      scheduleLiveFrame();
      return;
    }

    if (g.kind === "eraser") {
      const cur = pagesMapRef.current[activeKey] || [];
      const hit = hitTestObject(cur, nx, ny, 0.025);
      if (hit) {
        const next = cur.filter(
          (o) => o.id !== hit.id && o.fromId !== hit.id && o.toId !== hit.id
        );
        pagesMapRef.current = { ...pagesMapRef.current, [activeKey]: next };
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const ctx = committedCanvasRef.current?.getContext("2d");
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          renderPageObjects(ctx, next, pageCssSize.w, pageCssSize.h, null);
        }
        g.erasedAny = true;
      }
      return;
    }

    if (g.kind === "drag") {
      const dx = nx - g.lastX;
      const dy = ny - g.lastY;
      if (Math.hypot(nx - g.startX, ny - g.startY) > 0.004) g.moved = true;
      g.lastX = nx;
      g.lastY = ny;
      const cur = pagesMapRef.current[activeKey] || [];
      const next = cur.map((o) => (o.id === g.objId ? translateObject(o, dx, dy) : o));
      pagesMapRef.current = { ...pagesMapRef.current, [activeKey]: next };

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const ctx = committedCanvasRef.current?.getContext("2d");
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderPageObjects(ctx, next, pageCssSize.w, pageCssSize.h, g.objId);
      }
    }
  };

  const onPointerUp = (e) => {
    panStateRef.current = null;
    const g = gestureRef.current;
    gestureRef.current = null;
    if (!g || !activeKey) return;

    if (g.kind === "stroke") {
      clearLiveCanvas();
      const simplified = { ...g.obj, points: simplifyPoints(g.obj.points) };
      const cur = pagesMapRef.current[activeKey] || [];
      commitPageObjects(activeKey, [...cur, simplified]);
    } else if (g.kind === "shape") {
      clearLiveCanvas();
      if (Math.hypot(g.obj.x2 - g.obj.x1, g.obj.y2 - g.obj.y1) > 0.008) {
        const cur = pagesMapRef.current[activeKey] || [];
        commitPageObjects(activeKey, [...cur, g.obj]);
      }
    } else if (g.kind === "connect") {
      clearLiveCanvas();
      const [nx, ny] = getNormalizedCoords(e);
      const cur = pagesMapRef.current[activeKey] || [];
      const toNode = hitTestNode(cur, nx, ny);
      if (toNode && toNode.id !== g.fromNode.id) {
        const exists = cur.some(
          (o) =>
            o.type === "edge" &&
            ((o.fromId === g.fromNode.id && o.toId === toNode.id) ||
              (o.fromId === toNode.id && o.toId === g.fromNode.id))
        );
        if (!exists) {
          const edge = {
            id: makeObjId("edge"),
            type: "edge",
            fromId: g.fromNode.id,
            toId: toNode.id,
            color: inkColor === "#1C1917" ? "#7B1E1E" : inkColor,
          };
          commitPageObjects(activeKey, [...cur, edge]);
        }
      }
    } else if (g.kind === "eraser") {
      if (g.erasedAny) commitPageObjects(activeKey, pagesMapRef.current[activeKey] || []);
    } else if (g.kind === "drag" && g.moved) {
      const finalObjs = pagesMapRef.current[activeKey] || [];
      const stack = undoStackRef.current[activeKey] || [];
      undoStackRef.current[activeKey] = [...stack.slice(-(MAX_HISTORY - 1)), g.snapshot];
      redoStackRef.current[activeKey] = [];
      setHistoryTick((t) => t + 1);
      setPagesMap((p) => ({ ...p, [activeKey]: finalObjs }));
      scheduleAutoSave(activeKey, finalObjs);
    }
  };

  const onCanvasDoubleClick = (e) => {
    if (readOnly || !activeKey) return;
    const [nx, ny] = getNormalizedCoords(e);
    const cur = pagesMapRef.current[activeKey] || [];
    const hit = hitTestObject(cur, nx, ny, 0.025);
    if (hit && (hit.type === "text" || hit.type === "sticky" || hit.type === "node")) {
      setSelectedId(hit.id);
      setEditorObj({
        id: hit.id,
        type: hit.type,
        text: hit.text || "",
        color: hit.color,
        theme: hit.theme,
      });
    }
  };

  const saveEditorObj = () => {
    if (!editorObj || !activeKey) return;
    const cur = pagesMapRef.current[activeKey] || [];
    const trimmed = editorObj.text.trim();
    if (!trimmed && editorObj.isNew) {
      commitPageObjects(activeKey, cur.filter((o) => o.id !== editorObj.id), false);
    } else {
      const next = cur.map((o) => {
        if (o.id !== editorObj.id) return o;
        return {
          ...o,
          text: trimmed || o.text || "Note",
          ...(editorObj.color ? { color: editorObj.color } : {}),
          ...(editorObj.theme ? { theme: editorObj.theme } : {}),
        };
      });
      commitPageObjects(activeKey, next);
    }
    setEditorObj(null);
  };

  // ---------- Page Management ----------
  const persistPageOrder = async (nextOrder, nextIdx = null) => {
    setPageOrder(nextOrder);
    if (nextIdx !== null) setActiveIdx(nextIdx);
    try {
      await updateSmartboardDoc(meta.id, { pageOrder: nextOrder });
      const updated = { ...meta, pageOrder: nextOrder, pageCount: nextOrder.length };
      setMeta(updated);
      if (onDocChange) onDocChange(updated);
    } catch {
      toast.error("Could not update page order.");
    }
  };

  const insertBlankPage = (bgStyle = "white") => {
    const desc = makeBlankPageDescriptor(bgStyle);
    const nextOrder = [
      ...pageOrder.slice(0, activeIdx + 1),
      desc,
      ...pageOrder.slice(activeIdx + 1),
    ];
    setBlankMenuOpen(false);
    persistPageOrder(nextOrder, activeIdx + 1);
    toast.success("Blank page added!");
  };

  const movePage = (idx, delta) => {
    const target = idx + delta;
    if (target < 0 || target >= pageOrder.length) return;
    const next = [...pageOrder];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    persistPageOrder(next, target);
  };

  const removeBlankPage = (idx) => {
    if (pageOrder.length <= 1) return;
    if (pageOrder[idx].kind !== "blank") return;
    const next = pageOrder.filter((_, i) => i !== idx);
    persistPageOrder(next, Math.max(0, Math.min(idx, next.length - 1)));
  };

  const saveTitle = async () => {
    setEditingTitle(false);
    const clean = titleDraft.trim();
    if (!clean || clean === meta.title) {
      setTitleDraft(meta.title);
      return;
    }
    try {
      await updateSmartboardDoc(meta.id, { title: clean });
      const updated = { ...meta, title: clean };
      setMeta(updated);
      if (onDocChange) onDocChange(updated);
    } catch {
      toast.error("Could not rename board.");
    }
  };

  const toggleShare = async () => {
    if (readOnly) return;
    const next = !meta.sharedWithStudents;
    try {
      await updateSmartboardDoc(meta.id, { sharedWithStudents: next });
      const updated = { ...meta, sharedWithStudents: next };
      setMeta(updated);
      if (onDocChange) onDocChange(updated);
      toast.success(next ? "Shared with students (read-only)!" : "Set to Private.");
    } catch {
      toast.error("Could not update sharing.");
    }
  };

  const handleAttachPdfFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingReplacement(true);
    try {
      const { fileId } = await uploadSmartboardPdf(user, file);
      const arr = new Uint8Array(await file.arrayBuffer());
      const pdf = await pdfjsLib.getDocument({ data: arr.slice(0) }).promise;
      const newPdfPages = buildPdfPageOrder(pdf.numPages);
      const existingBlanks = pageOrder.filter(
        (p) => p.kind === "blank" && (pagesMapRef.current[p.key] || []).length > 0
      );
      const nextOrder = [...newPdfPages, ...existingBlanks];
      await updateSmartboardDoc(meta.id, {
        sourceUrl: "",
        serverFileId: fileId,
        pageOrder: nextOrder,
      });
      setMeta((m) => ({
        ...m,
        sourceType: "upload",
        serverFileId: fileId,
        pageOrder: nextOrder,
        pageCount: nextOrder.length,
      }));
      setPdfBytes(arr);
      setPdfDoc(pdf);
      setPdfNotice("");
      setPageOrder(nextOrder);
      setActiveIdx(0);
      toast.success(`PDF attached (${pdf.numPages} pages)!`);
    } catch (err) {
      toast.error(err?.message || "Could not upload PDF.");
    } finally {
      setUploadingReplacement(false);
    }
  };

  const handleExport = async () => {
    if (exportPct !== null) return;
    try {
      if (!readOnly && dirtyKeysRef.current.size > 0) await flushSaves();
      setExportPct(5);
      await exportAnnotatedPdf({
        title: meta.title,
        originalPdfBytes: pdfBytes,
        pageOrder,
        pagesMap: pagesMapRef.current,
        onProgress: (p) => setExportPct(p),
      });
      toast.success("Annotated PDF downloaded!");
    } catch (err) {
      toast.error(err?.message || "Could not export PDF.");
    } finally {
      setTimeout(() => setExportPct(null), 500);
    }
  };

  const canUndo = activeKey && (undoStackRef.current[activeKey]?.length || 0) > 0;
  const canRedo = activeKey && (redoStackRef.current[activeKey]?.length || 0) > 0;
  const selectedObj = selectedId ? activeObjects.find((o) => o.id === selectedId) : null;
  const canvasCursor =
    readOnly || spacePan || tool === "pan"
      ? "grab"
      : tool === "eraser"
      ? "cell"
      : tool === "select"
      ? "default"
      : "crosshair";

  void historyTick;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#F1ECE6] text-[#292524] select-none"
      data-testid="smartboard-annotator"
    >
      {/* Glassmorphic Top Studio Bar — Warm Edumotion Theme */}
      <header className="h-[60px] shrink-0 bg-[#FAF9F6]/92 backdrop-blur-md border-b border-[#E7E5E4] px-3 sm:px-5 flex items-center justify-between gap-2 z-30">
        {/* Left: Back + Title + Quiet Auto-Save */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="h-9 w-9 shrink-0 rounded-full bg-white border border-[#E7E5E4] flex items-center justify-center text-[#292524] hover:border-[#7B1E1E] hover:text-[#7B1E1E] transition-colors"
              title="Back to Teacher Workspace"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="min-w-0">
            {editingTitle && !readOnly ? (
              <input
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") saveTitle();
                  if (e.key === "Escape") {
                    setEditingTitle(false);
                    setTitleDraft(meta.title);
                  }
                }}
                onBlur={saveTitle}
                autoFocus
                className="h-8 px-3 text-sm font-semibold border border-[#7B1E1E] rounded-full outline-none bg-white w-44 sm:w-64"
              />
            ) : (
              <button
                type="button"
                onClick={() => !readOnly && setEditingTitle(true)}
                className="font-display font-bold text-sm sm:text-[15px] text-[#292524] hover:text-[#7B1E1E] truncate max-w-[140px] sm:max-w-[260px] block transition-colors"
                title={readOnly ? meta.title : "Click to rename"}
              >
                {meta.title}
              </button>
            )}
            {!readOnly ? (
              <div
                className="flex items-center gap-1 text-[11px] font-medium text-[#78716C]"
                data-testid="smartboard-save-status"
              >
                {saveState === "saving" ? (
                  <Loader2 className="w-3 h-3 animate-spin text-[#7B1E1E]" />
                ) : saveState === "offline" ? (
                  <CloudOff className="w-3 h-3 text-[#B45309]" />
                ) : (
                  <CloudCheck className="w-3 h-3 text-[#0F766E]" />
                )}
                <span>
                  {saveState === "saved"
                    ? "Auto-saved"
                    : saveState === "saving"
                    ? "Saving…"
                    : saveState === "offline"
                    ? "Saved offline"
                    : "Saving soon…"}
                </span>
              </div>
            ) : (
              <div className="text-[11px] text-[#78716C]">Read-only Class Notes</div>
            )}
          </div>
        </div>

        {/* Center: Clean Floating Page Pill */}
        <div className="hidden sm:flex items-center gap-1 bg-white border border-[#E7E5E4] rounded-full px-1.5 py-1 shadow-sm shrink-0">
          <button
            type="button"
            disabled={activeIdx === 0}
            onClick={() => {
              setActiveIdx((i) => Math.max(0, i - 1));
              setSelectedId(null);
            }}
            className="h-7 w-7 rounded-full flex items-center justify-center text-[#57534E] hover:bg-[#F5F5F4] disabled:opacity-30"
            title="Previous page"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setPagesOpen((v) => !v)}
            className={`h-7 px-3 rounded-full text-xs font-mono-em font-semibold tabular-nums inline-flex items-center gap-1.5 transition-colors ${
              pagesOpen ? "bg-[#7B1E1E] text-white" : "text-[#292524] hover:bg-[#F5F5F4]"
            }`}
            title="Open pages drawer"
          >
            <Layers className="w-3.5 h-3.5" />
            {activeIdx + 1} / {pageOrder.length}
          </button>
          <button
            type="button"
            disabled={activeIdx >= pageOrder.length - 1}
            onClick={() => {
              setActiveIdx((i) => Math.min(pageOrder.length - 1, i + 1));
              setSelectedId(null);
            }}
            className="h-7 w-7 rounded-full flex items-center justify-center text-[#57534E] hover:bg-[#F5F5F4] disabled:opacity-30"
            title="Next page"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          {!readOnly && (
            <div className="relative pl-1 ml-0.5 border-l border-[#E7E5E4]">
              <button
                type="button"
                onClick={() => setBlankMenuOpen((v) => !v)}
                className="h-7 px-2.5 rounded-full bg-[#FDE68A]/70 hover:bg-[#F5B400] text-[#292524] text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                data-testid="insert-blank-page-btn"
              >
                <Plus className="w-3.5 h-3.5" /> Page
              </button>
              {blankMenuOpen && (
                <div className="absolute right-0 top-10 w-52 bg-white border border-[#E7E5E4] rounded-2xl shadow-xl p-2 z-50 space-y-1">
                  <div className="px-2 py-1 text-[10px] font-mono-em uppercase tracking-[0.14em] text-[#78716C]">
                    Insert Blank Page
                  </div>
                  {BLANK_STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => insertBlankPage(st.id)}
                      className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-[#FAF9F6] flex items-center gap-2.5 transition-colors"
                    >
                      <span className={`w-6 h-7 rounded-md border shrink-0 ${st.cls}`} />
                      <div>
                        <div className="text-xs font-semibold text-[#292524]">{st.label}</div>
                        <div className="text-[10px] text-[#78716C]">{st.desc}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Zoom · Share · Download PDF */}
        <div className="flex items-center justify-end gap-2 shrink-0 flex-1">
          <div className="hidden lg:flex items-center bg-white border border-[#E7E5E4] rounded-full p-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.55, +(z - 0.15).toFixed(2)))}
              className="h-8 w-8 rounded-full flex items-center justify-center hover:bg-[#F5F5F4] text-[#57534E]"
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="px-2 text-[11px] font-mono-em font-medium tabular-nums text-[#292524] hover:text-[#7B1E1E]"
              title="Reset zoom to fit"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.4, +(z + 0.15).toFixed(2)))}
              className="h-8 w-8 rounded-full flex items-center justify-center hover:bg-[#F5F5F4] text-[#57534E]"
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="h-8 w-8 rounded-full flex items-center justify-center hover:bg-[#F5F5F4] text-[#78716C]"
              title="Fit width"
            >
              <Maximize2 className="w-3 h-3" />
            </button>
          </div>

          {!readOnly && (
            <button
              type="button"
              onClick={toggleShare}
              className={`h-9 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                meta.sharedWithStudents
                  ? "bg-[#FDE68A]/70 border-[#F5B400] text-[#7B1E1E] hover:bg-[#F5B400]"
                  : "bg-white border-[#E7E5E4] text-[#57534E] hover:border-[#7B1E1E]"
              }`}
              data-testid="smartboard-share-toggle"
            >
              {meta.sharedWithStudents ? (
                <>
                  <Globe className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Shared</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Private</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleExport}
            disabled={exportPct !== null}
            className="h-9 px-4 rounded-full bg-[#7B1E1E] hover:bg-[#631818] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm disabled:opacity-60 transition-colors whitespace-nowrap"
            data-testid="smartboard-export-btn"
          >
            {exportPct !== null ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span className="font-mono-em tabular-nums">{exportPct}%</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Download PDF</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Canvas Stage */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {/* Slide-Over Pages Drawer (does NOT crush canvas width!) */}
        {pagesOpen && (
          <>
            <div
              className="fixed inset-0 top-[60px] bg-[#292524]/20 backdrop-blur-[1px] z-30"
              onClick={() => setPagesOpen(false)}
            />
            <aside className="fixed left-3 top-[72px] bottom-24 w-64 bg-white border border-[#E7E5E4] rounded-2xl shadow-2xl z-40 flex flex-col overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E7E5E4] flex items-center justify-between">
                <div className="font-display font-bold text-sm text-[#292524]">
                  Pages <span className="font-mono-em text-xs font-normal text-[#78716C]">({pageOrder.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPagesOpen(false)}
                  className="h-7 w-7 rounded-full hover:bg-[#F5F5F4] flex items-center justify-center text-[#78716C]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {pageOrder.map((p, idx) => {
                  const active = idx === activeIdx;
                  const count = (pagesMap[p.key] || []).length;
                  return (
                    <div
                      key={p.key}
                      onClick={() => {
                        setActiveIdx(idx);
                        setSelectedId(null);
                      }}
                      className={`group p-2.5 rounded-xl border cursor-pointer flex items-center justify-between gap-2 transition-all ${
                        active
                          ? "border-[#7B1E1E] bg-[#FDF2F2]"
                          : "border-[#E7E5E4] bg-white hover:border-[#7B1E1E]/40"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-9 h-11 rounded-md border flex items-center justify-center text-[10px] font-mono-em font-bold shrink-0 ${
                            p.bg === "chalkboard"
                              ? "bg-[#14302A] border-[#14302A] text-white"
                              : "bg-[#FAF9F6] border-[#E7E5E4] text-[#57534E]"
                          }`}
                        >
                          {idx + 1}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#292524] truncate">
                            {p.kind === "pdf" ? `PDF Page ${p.pdfPage}` : `Blank · ${p.bg}`}
                          </div>
                          <div className="text-[10px] text-[#78716C]">
                            {count > 0 ? `${count} annotation${count === 1 ? "" : "s"}` : "Clean sheet"}
                          </div>
                        </div>
                      </div>
                      {!readOnly && (
                        <div className="flex flex-col gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                          <button
                            type="button"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              movePage(idx, -1);
                            }}
                            disabled={idx === 0}
                            className="p-0.5 rounded hover:bg-[#E7E5E4] disabled:opacity-30"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              movePage(idx, 1);
                            }}
                            disabled={idx === pageOrder.length - 1}
                            className="p-0.5 rounded hover:bg-[#E7E5E4] disabled:opacity-30"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          {p.kind === "blank" && pageOrder.length > 1 && (
                            <button
                              type="button"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                removeBlankPage(idx);
                              }}
                              className="p-0.5 rounded hover:bg-[#FEE2E2] text-[#B91C1C]"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {!readOnly && (
                <div className="p-3 border-t border-[#E7E5E4] grid grid-cols-2 gap-1.5 bg-[#FAF9F6]">
                  {BLANK_STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => insertBlankPage(st.id)}
                      className="h-8 px-2 rounded-lg bg-white border border-[#E7E5E4] hover:border-[#7B1E1E] text-[10px] font-semibold text-[#292524] truncate"
                    >
                      + {st.label.split(" ")[0]}
                    </button>
                  ))}
                </div>
              )}
            </aside>
          </>
        )}

        {/* Scrollable Desk Area */}
        <div
          ref={viewportRef}
          className="flex-1 min-w-0 overflow-auto p-4 sm:p-8 flex flex-col items-center relative"
          style={{ WebkitOverflowScrolling: "touch" }}
        >
          {/* Mobile Page Switcher */}
          <div className="sm:hidden flex items-center gap-2 mb-3">
            <button
              type="button"
              onClick={() => setPagesOpen(true)}
              className="h-8 px-3 rounded-full bg-white border border-[#E7E5E4] text-xs font-mono-em font-semibold text-[#292524] inline-flex items-center gap-1.5"
            >
              <Layers className="w-3.5 h-3.5 text-[#7B1E1E]" /> {activeIdx + 1} / {pageOrder.length}
            </button>
            {!readOnly && (
              <button
                type="button"
                onClick={() => insertBlankPage("white")}
                className="h-8 px-3 rounded-full bg-[#FDE68A]/70 text-[#7B1E1E] text-xs font-semibold inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Blank
              </button>
            )}
          </div>

          {pdfNotice && (
            <div className="w-full max-w-[840px] mb-4 bg-[#FFFBEB] border border-[#F5B400]/50 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-[#78350F]">
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-[13px] text-[#7B1E1E]">
                  External PDF couldn&apos;t load directly
                </div>
                <div className="text-xs text-[#78350F] mt-0.5">{pdfNotice}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {meta.sourceUrl && (
                  <a
                    href={meta.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="h-8 px-3 rounded-full border border-[#F5B400] bg-white text-xs font-semibold text-[#7B1E1E] inline-flex items-center gap-1"
                  >
                    Open Original <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {!readOnly && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/pdf"
                      className="hidden"
                      onChange={handleAttachPdfFile}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingReplacement}
                      className="h-8 px-3.5 rounded-full bg-[#7B1E1E] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                    >
                      {uploadingReplacement ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      Upload PDF
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {pdfLoading && (
            <div className="mb-3 bg-white border border-[#E7E5E4] rounded-full px-4 py-1.5 flex items-center gap-2 text-xs text-[#57534E] shadow-sm">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7B1E1E]" />
              Loading PDF pages…
            </div>
          )}

          {/* Crisp Floating Paper Canvas Stack */}
          <div
            className="relative bg-white rounded-xl shrink-0 overflow-hidden"
            style={{
              width: pageCssSize.w,
              height: pageCssSize.h,
              boxShadow: "0 18px 50px -12px rgba(41, 37, 36, 0.22), 0 0 0 1px rgba(41, 37, 36, 0.06)",
              touchAction: readOnly || spacePan || tool === "pan" ? "auto" : "none",
            }}
          >
            <canvas ref={baseCanvasRef} className="absolute inset-0 block pointer-events-none" />
            <canvas ref={committedCanvasRef} className="absolute inset-0 block pointer-events-none" />
            <canvas
              ref={liveCanvasRef}
              className="absolute inset-0 block"
              style={{
                cursor: canvasCursor,
                touchAction: readOnly || spacePan || tool === "pan" ? "auto" : "none",
              }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onDoubleClick={onCanvasDoubleClick}
              data-testid="smartboard-canvas"
            />

            {/* Floating Action Pill on Selected Object */}
            {!readOnly && selectedObj && !editorObj && (
              <div className="absolute top-3 right-3 bg-white/95 backdrop-blur border border-[#E7E5E4] shadow-lg rounded-full px-1.5 py-1 flex items-center gap-1 z-20">
                {(selectedObj.type === "text" ||
                  selectedObj.type === "sticky" ||
                  selectedObj.type === "node") && (
                  <button
                    type="button"
                    onClick={() =>
                      setEditorObj({
                        id: selectedObj.id,
                        type: selectedObj.type,
                        text: selectedObj.text || "",
                        color: selectedObj.color,
                        theme: selectedObj.theme,
                      })
                    }
                    className="h-7 px-3 rounded-full text-xs font-semibold text-[#7B1E1E] hover:bg-[#FDF2F2]"
                  >
                    Edit
                  </button>
                )}
                <button
                  type="button"
                  onClick={duplicateSelected}
                  className="h-7 w-7 rounded-full text-[#57534E] hover:bg-[#F5F5F4] flex items-center justify-center"
                  title="Duplicate"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={deleteSelected}
                  className="h-7 w-7 rounded-full text-[#B91C1C] hover:bg-[#FEE2E2] flex items-center justify-center"
                  title="Delete"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="h-36 shrink-0" />
        </div>
      </div>

      {/* Modern Two-Tier Floating Dock (Contextual Sub-Bar + Main Tool Pill) */}
      {!readOnly && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-2 max-w-[96vw]">
          {/* Contextual Active Tool Properties Pill */}
          {(tool === "pen" ||
            tool === "highlighter" ||
            tool === "shape" ||
            tool === "mind" ||
            tool === "sticky" ||
            tool === "text" ||
            tool === "eraser") && (
            <div className="bg-white/95 backdrop-blur-md border border-[#E7E5E4] shadow-[0_8px_28px_rgba(41,37,36,0.12)] rounded-full px-3.5 py-1.5 flex items-center gap-2.5 overflow-x-auto max-w-[94vw]">
              {tool === "pen" && (
                <>
                  <div className="flex items-center gap-1.5">
                    {INK_COLORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setInkColor(c.value)}
                        className={`w-6 h-6 rounded-full transition-transform ${
                          inkColor === c.value
                            ? "scale-110 ring-2 ring-[#7B1E1E] ring-offset-2"
                            : "hover:scale-105"
                        }`}
                        style={{ backgroundColor: c.value }}
                        title={c.label}
                      />
                    ))}
                  </div>
                  <div className="w-px h-5 bg-[#E7E5E4]" />
                  <div className="flex items-center gap-1">
                    {PEN_WIDTHS.map((pw) => (
                      <button
                        key={pw.id}
                        type="button"
                        onClick={() => setPenWidth(pw.val)}
                        className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                          penWidth === pw.val ? "bg-[#FDF2F2] ring-1 ring-[#7B1E1E]" : "hover:bg-[#F5F5F4]"
                        }`}
                        title={pw.label}
                      >
                        <span
                          className="rounded-full block"
                          style={{ width: pw.dot, height: pw.dot, backgroundColor: inkColor }}
                        />
                      </button>
                    ))}
                  </div>
                  <div className="w-px h-5 bg-[#E7E5E4] hidden sm:block" />
                  <button
                    type="button"
                    onClick={() => {
                      setStylusOnly((v) => !v);
                      toast.info(!stylusOnly ? "Stylus-only ON (Palm rejection)" : "Touch + Stylus ON");
                    }}
                    className={`hidden sm:inline-flex h-7 px-2.5 rounded-full text-[11px] font-semibold items-center transition-colors ${
                      stylusOnly
                        ? "bg-[#7B1E1E] text-white"
                        : "bg-[#F5F5F4] text-[#57534E] hover:text-[#292524]"
                    }`}
                  >
                    {stylusOnly ? "Pen Only" : "Touch + Pen"}
                  </button>
                </>
              )}

              {tool === "highlighter" && (
                <>
                  <div className="flex items-center gap-1.5">
                    {HIGHLIGHTER_COLORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setHiColor(c.value)}
                        className={`w-7 h-6 rounded-md border transition-transform ${
                          hiColor === c.value
                            ? "scale-110 ring-2 ring-[#7B1E1E] ring-offset-1 border-[#7B1E1E]"
                            : "border-black/10"
                        }`}
                        style={{ backgroundColor: c.value }}
                        title={c.label}
                      />
                    ))}
                  </div>
                  <div className="w-px h-5 bg-[#E7E5E4]" />
                  <div className="flex items-center gap-1">
                    {HI_WIDTHS.map((hw) => (
                      <button
                        key={hw.id}
                        type="button"
                        onClick={() => setHiWidth(hw.val)}
                        className={`h-8 px-3 rounded-full flex items-center gap-1.5 text-[11px] font-semibold ${
                          hiWidth === hw.val ? "bg-[#FDF2F2] text-[#7B1E1E]" : "text-[#57534E] hover:bg-[#F5F5F4]"
                        }`}
                      >
                        <span
                          className="w-4 rounded-sm block"
                          style={{ height: hw.bar, backgroundColor: hiColor }}
                        />
                        {hw.label}
                      </button>
                    ))}
                  </div>
                </>
              )}

              {tool === "shape" && (
                <>
                  <div className="flex items-center gap-1">
                    {[
                      ["line", Minus, "Line"],
                      ["arrow", ArrowRight, "Arrow"],
                      ["rect", Square, "Box"],
                      ["circle", Circle, "Circle"],
                    ].map(([id, Icon, lbl]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setShapeKind(id)}
                        className={`h-8 px-2.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
                          shapeKind === id
                            ? "bg-[#7B1E1E] text-white"
                            : "text-[#57534E] hover:bg-[#F5F5F4]"
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">{lbl}</span>
                      </button>
                    ))}
                  </div>
                  <div className="w-px h-5 bg-[#E7E5E4]" />
                  <div className="flex items-center gap-1.5">
                    {INK_COLORS.slice(0, 5).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setInkColor(c.value)}
                        className={`w-5 h-5 rounded-full ${
                          inkColor === c.value ? "ring-2 ring-[#7B1E1E] ring-offset-1 scale-110" : ""
                        }`}
                        style={{ backgroundColor: c.value }}
                      />
                    ))}
                  </div>
                  {(shapeKind === "rect" || shapeKind === "circle") && (
                    <>
                      <div className="w-px h-5 bg-[#E7E5E4]" />
                      <button
                        type="button"
                        onClick={() => setShapeFill((v) => !v)}
                        className={`h-7 px-2.5 rounded-full text-[11px] font-semibold ${
                          shapeFill ? "bg-[#FDE68A] text-[#7B1E1E]" : "bg-[#F5F5F4] text-[#57534E]"
                        }`}
                      >
                        {shapeFill ? "Soft Fill" : "Outline"}
                      </button>
                    </>
                  )}
                </>
              )}

              {tool === "mind" && (
                <>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setMindSubTool("node")}
                      className={`h-8 px-3 rounded-full text-xs font-semibold transition-colors ${
                        mindSubTool === "node"
                          ? "bg-[#7B1E1E] text-white"
                          : "bg-[#F5F5F4] text-[#57534E]"
                      }`}
                    >
                      + Add Node
                    </button>
                    <button
                      type="button"
                      onClick={() => setMindSubTool("connect")}
                      className={`h-8 px-3 rounded-full text-xs font-semibold transition-colors ${
                        mindSubTool === "connect"
                          ? "bg-[#7B1E1E] text-white"
                          : "bg-[#F5F5F4] text-[#57534E]"
                      }`}
                    >
                      Link Arrow
                    </button>
                  </div>
                  <div className="w-px h-5 bg-[#E7E5E4]" />
                  <div className="flex items-center gap-1.5">
                    {Object.entries(NODE_THEMES).map(([tid, th]) => (
                      <button
                        key={tid}
                        type="button"
                        onClick={() => setNodeTheme(tid)}
                        className={`w-5 h-5 rounded-full border-2 ${
                          nodeTheme === tid ? "scale-115 ring-2 ring-[#7B1E1E] ring-offset-1" : ""
                        }`}
                        style={{ backgroundColor: th.bg, borderColor: th.border }}
                        title={tid}
                      />
                    ))}
                  </div>
                  <span className="hidden md:inline text-[11px] text-[#78716C] pl-1">
                    {mindSubTool === "node" ? "Tap anywhere to drop" : "Drag node → node"}
                  </span>
                </>
              )}

              {tool === "sticky" && (
                <>
                  <div className="flex items-center gap-1.5">
                    {Object.entries(STICKY_THEMES).map(([tid, th]) => (
                      <button
                        key={tid}
                        type="button"
                        onClick={() => setStickyTheme(tid)}
                        className={`w-6 h-6 rounded-md border-2 ${
                          stickyTheme === tid ? "scale-110 ring-2 ring-[#7B1E1E] ring-offset-1" : ""
                        }`}
                        style={{ backgroundColor: th.bg, borderColor: th.border }}
                        title={tid}
                      />
                    ))}
                  </div>
                  <span className="text-[11px] text-[#78716C]">Tap anywhere on page to pin a note</span>
                </>
              )}

              {tool === "text" && (
                <>
                  <div className="flex items-center gap-1.5">
                    {INK_COLORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setInkColor(c.value)}
                        className={`w-5 h-5 rounded-full ${
                          inkColor === c.value ? "ring-2 ring-[#7B1E1E] ring-offset-1 scale-110" : ""
                        }`}
                        style={{ backgroundColor: c.value }}
                      />
                    ))}
                  </div>
                  <span className="text-[11px] text-[#78716C]">Tap anywhere to type text</span>
                </>
              )}

              {tool === "eraser" && (
                <>
                  <span className="text-xs text-[#57534E]">Swipe over ink or tap objects to erase</span>
                  <div className="w-px h-5 bg-[#E7E5E4]" />
                  {confirmClear ? (
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-[#B91C1C]">Clear page?</span>
                      <button
                        type="button"
                        onClick={clearCurrentPage}
                        className="h-7 px-2.5 rounded-full bg-[#B91C1C] text-white text-[11px] font-semibold"
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="h-7 px-2.5 rounded-full bg-[#F5F5F4] text-[#57534E] text-[11px] font-semibold"
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClear(true)}
                      className="h-7 px-3 rounded-full bg-[#FEE2E2] text-[#B91C1C] text-xs font-semibold hover:bg-[#FECACA]"
                    >
                      Clear Page
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {/* Main Floating Tool Dock */}
          <div className="bg-white/96 backdrop-blur-lg border border-[#E7E5E4] shadow-[0_14px_40px_rgba(41,37,36,0.16)] rounded-full px-2 py-1.5 flex items-center gap-1 overflow-x-auto max-w-[96vw]">
            <DockBtn active={tool === "select" && !spacePan} onClick={() => setTool("select")} icon={MousePointer2} label="Select" testId="tool-select" />
            <DockBtn active={tool === "pan" || spacePan} onClick={() => setTool("pan")} icon={Hand} label="Pan" testId="tool-pan" />
            <div className="w-px h-7 bg-[#E7E5E4] mx-0.5 shrink-0" />
            <DockBtn active={tool === "pen"} onClick={() => setTool("pen")} icon={PenTool} label="Pen" testId="tool-pen" />
            <DockBtn active={tool === "highlighter"} onClick={() => setTool("highlighter")} icon={Highlighter} label="Highlight" testId="tool-highlighter" />
            <DockBtn active={tool === "eraser"} onClick={() => setTool("eraser")} icon={Eraser} label="Eraser" testId="tool-eraser" />
            <div className="w-px h-7 bg-[#E7E5E4] mx-0.5 shrink-0" />
            <DockBtn active={tool === "shape"} onClick={() => setTool("shape")} icon={shapeKind === "line" ? Minus : shapeKind === "rect" ? Square : shapeKind === "circle" ? Circle : ArrowRight} label="Shapes" testId="tool-shapes" />
            <DockBtn active={tool === "mind"} onClick={() => setTool("mind")} icon={GitBranch} label="Mind Map" testId="tool-mindmap" />
            <DockBtn active={tool === "text"} onClick={() => setTool("text")} icon={Type} label="Text" testId="tool-text" />
            <DockBtn active={tool === "sticky"} onClick={() => setTool("sticky")} icon={StickyNote} label="Sticky" testId="tool-sticky" />
            <div className="w-px h-7 bg-[#E7E5E4] mx-0.5 shrink-0" />
            <button
              type="button"
              onClick={handleUndo}
              disabled={!canUndo}
              className="h-10 w-10 rounded-full flex items-center justify-center text-[#57534E] hover:bg-[#F5F5F4] disabled:opacity-30 shrink-0"
              title="Undo (Ctrl+Z)"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={!canRedo}
              className="h-10 w-10 rounded-full flex items-center justify-center text-[#57534E] hover:bg-[#F5F5F4] disabled:opacity-30 shrink-0"
              title="Redo (Ctrl+Shift+Z)"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Clean In-Place Editor Modal */}
      {editorObj && (
        <div className="fixed inset-0 z-50 bg-[#292524]/35 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-[22px] border border-[#E7E5E4] shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="font-display font-bold text-lg text-[#292524]">
                {editorObj.type === "node"
                  ? "Mind Map Node"
                  : editorObj.type === "sticky"
                  ? "Sticky Note"
                  : "Text Box"}
              </div>
              <button
                type="button"
                onClick={() => {
                  if (editorObj.isNew && !editorObj.text.trim()) {
                    const cur = pagesMapRef.current[activeKey] || [];
                    commitPageObjects(activeKey, cur.filter((o) => o.id !== editorObj.id), false);
                  }
                  setEditorObj(null);
                }}
                className="h-8 w-8 rounded-full hover:bg-[#F5F5F4] flex items-center justify-center text-[#78716C]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              autoFocus
              rows={editorObj.type === "node" ? 2 : 4}
              value={editorObj.text}
              onChange={(e) => setEditorObj((prev) => ({ ...prev, text: e.target.value }))}
              placeholder={
                editorObj.type === "node"
                  ? "e.g., Main Topic or Concept"
                  : "Write your classroom note or key point…"
              }
              className="w-full border border-[#E7E5E4] rounded-2xl p-3.5 text-sm outline-none focus:border-[#7B1E1E] resize-none bg-[#FAF9F6]"
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") saveEditorObj();
              }}
            />
            <div className="flex items-center justify-between gap-3">
              {editorObj.type === "text" ? (
                <div className="flex items-center gap-1.5">
                  {INK_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setEditorObj((prev) => ({ ...prev, color: c.value }))}
                      className={`w-6 h-6 rounded-full ${
                        editorObj.color === c.value ? "ring-2 ring-[#7B1E1E] ring-offset-2 scale-110" : ""
                      }`}
                      style={{ backgroundColor: c.value }}
                    />
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  {Object.entries(editorObj.type === "node" ? NODE_THEMES : STICKY_THEMES).map(
                    ([tid, th]) => (
                      <button
                        key={tid}
                        type="button"
                        onClick={() => setEditorObj((prev) => ({ ...prev, theme: tid }))}
                        className={`w-6 h-6 rounded-full border-2 ${
                          editorObj.theme === tid ? "ring-2 ring-[#7B1E1E] ring-offset-1 scale-110" : ""
                        }`}
                        style={{ backgroundColor: th.bg, borderColor: th.border }}
                      />
                    )
                  )}
                </div>
              )}
              <button
                type="button"
                onClick={saveEditorObj}
                className="h-9 px-5 rounded-full bg-[#7B1E1E] hover:bg-[#631818] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" /> Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DockBtn({ active, onClick, icon: Icon, label, testId }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      className={`h-10 px-3 rounded-full flex items-center gap-1.5 shrink-0 transition-all ${
        active
          ? "bg-[#7B1E1E] text-white shadow-sm"
          : "text-[#57534E] hover:bg-[#F5F5F4] hover:text-[#292524]"
      }`}
      title={label}
    >
      <Icon className="w-4 h-4 shrink-0" />
      <span className={`text-xs font-semibold whitespace-nowrap ${active ? "inline" : "hidden lg:inline"}`}>
        {label}
      </span>
    </button>
  );
}
