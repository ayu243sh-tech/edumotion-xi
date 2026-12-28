import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Circle as CircleIcon,
  Eraser,
  Grid3X3,
  Highlighter,
  Image as ImageIcon,
  Pen,
  RotateCcw,
  Send,
  Square,
  Trash2,
  Type,
  X,
} from "lucide-react";
import { fetchDoubtImageBlobUrl, uploadDoubtImage } from "@/lib/doubtThreadDb";

const BOARD_W = 1200;
const BOARD_H = 780;

const COLORS = [
  { hex: "#7B1E1E", label: "Maroon" },
  { hex: "#1D4ED8", label: "Blue" },
  { hex: "#0F766E", label: "Teal" },
  { hex: "#D97706", label: "Amber" },
  { hex: "#1C1917", label: "Ink" },
];

const SIZES = [
  { px: 3, dot: 6, label: "Thin" },
  { px: 6, dot: 10, label: "Medium" },
  { px: 11, dot: 14, label: "Bold" },
];

const TOOLS = [
  { id: "pen", label: "Pen", icon: Pen },
  { id: "highlighter", label: "Highlight", icon: Highlighter },
  { id: "arrow", label: "Arrow", icon: ArrowUpRight },
  { id: "rect", label: "Box", icon: Square },
  { id: "circle", label: "Circle", icon: CircleIcon },
  { id: "text", label: "Text", icon: Type },
  { id: "eraser", label: "Eraser", icon: Eraser },
];

function drawBackground(ctx, bgMode, bgImg) {
  ctx.save();
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, BOARD_W, BOARD_H);

  if (bgMode === "photo" && bgImg) {
    // Letterbox-fit student notebook photo cleanly inside the board
    const scale = Math.min(BOARD_W / bgImg.width, BOARD_H / bgImg.height);
    const dw = bgImg.width * scale;
    const dh = bgImg.height * scale;
    const dx = (BOARD_W - dw) / 2;
    const dy = (BOARD_H - dh) / 2;
    ctx.fillStyle = "#F5F5F4";
    ctx.fillRect(0, 0, BOARD_W, BOARD_H);
    ctx.drawImage(bgImg, dx, dy, dw, dh);
  } else if (bgMode === "grid") {
    ctx.strokeStyle = "#E7E5E4";
    ctx.lineWidth = 1;
    for (let x = 40; x < BOARD_W; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, BOARD_H);
      ctx.stroke();
    }
    for (let y = 40; y < BOARD_H; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(BOARD_W, y);
      ctx.stroke();
    }
  } else if (bgMode === "ruled") {
    ctx.strokeStyle = "#E5E7EB";
    ctx.lineWidth = 1.2;
    for (let y = 52; y < BOARD_H; y += 44) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(BOARD_W, y);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(185, 28, 28, 0.28)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(88, 0);
    ctx.lineTo(88, BOARD_H);
    ctx.stroke();
  }
  ctx.restore();
}

function drawAction(ctx, act) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (act.tool === "pen" || act.tool === "highlighter") {
    if (!act.pts || act.pts.length === 0) {
      ctx.restore();
      return;
    }
    ctx.strokeStyle = act.color;
    ctx.lineWidth = act.tool === "highlighter" ? act.size * 4 : act.size;
    ctx.globalAlpha = act.tool === "highlighter" ? 0.34 : 1;
    ctx.beginPath();
    ctx.moveTo(act.pts[0].x, act.pts[0].y);
    if (act.pts.length === 1) {
      ctx.lineTo(act.pts[0].x + 0.1, act.pts[0].y + 0.1);
    } else {
      for (let i = 1; i < act.pts.length; i += 1) {
        ctx.lineTo(act.pts[i].x, act.pts[i].y);
      }
    }
    ctx.stroke();
  } else if (act.tool === "eraser") {
    ctx.strokeStyle = act.bgMode === "photo" ? "rgba(255,255,255,0.85)" : "#FFFFFF";
    ctx.lineWidth = act.size * 5;
    ctx.beginPath();
    ctx.moveTo(act.pts[0].x, act.pts[0].y);
    for (let i = 1; i < act.pts.length; i += 1) {
      ctx.lineTo(act.pts[i].x, act.pts[i].y);
    }
    ctx.stroke();
  } else if (act.tool === "rect") {
    ctx.strokeStyle = act.color;
    ctx.lineWidth = Math.max(2.5, act.size * 0.85);
    ctx.strokeRect(act.x1, act.y1, act.x2 - act.x1, act.y2 - act.y1);
  } else if (act.tool === "circle") {
    ctx.strokeStyle = act.color;
    ctx.lineWidth = Math.max(2.5, act.size * 0.85);
    const rx = Math.abs(act.x2 - act.x1) / 2;
    const ry = Math.abs(act.y2 - act.y1) / 2;
    const cx = (act.x1 + act.x2) / 2;
    const cy = (act.y1 + act.y2) / 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (act.tool === "arrow") {
    ctx.strokeStyle = act.color;
    ctx.fillStyle = act.color;
    ctx.lineWidth = Math.max(2.5, act.size * 0.85);
    ctx.beginPath();
    ctx.moveTo(act.x1, act.y1);
    ctx.lineTo(act.x2, act.y2);
    ctx.stroke();
    const angle = Math.atan2(act.y2 - act.y1, act.x2 - act.x1);
    const head = 16 + act.size;
    ctx.beginPath();
    ctx.moveTo(act.x2, act.y2);
    ctx.lineTo(act.x2 - head * Math.cos(angle - Math.PI / 6), act.y2 - head * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(act.x2 - head * Math.cos(angle + Math.PI / 6), act.y2 - head * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
  } else if (act.tool === "text" && act.text) {
    const fontSize = Math.max(22, 18 + act.size * 3);
    ctx.font = `600 ${fontSize}px "DM Sans", system-ui, sans-serif`;
    ctx.textBaseline = "top";
    const lines = act.text.split("\n");
    const padX = 8;
    const padY = 4;
    const maxW = Math.max(...lines.map((ln) => ctx.measureText(ln).width));
    const lineH = fontSize * 1.25;
    if (act.bgMode === "photo") {
      ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
      ctx.fillRect(act.x - padX, act.y - padY, maxW + padX * 2, lines.length * lineH + padY * 2);
    }
    ctx.fillStyle = act.color;
    lines.forEach((ln, idx) => {
      ctx.fillText(ln, act.x, act.y + idx * lineH);
    });
  }

  ctx.restore();
}

/**
 * Interactive mini-smartboard modal for teachers to annotate a student's notebook photo
 * OR sketch a quick step-by-step board snippet and send it straight into a doubt thread.
 */
export default function DoubtSnippetAnnotator({
  open,
  user,
  sourceImageId = "",
  studentName = "",
  onClose,
  onUploaded,
}) {
  const canvasRef = useRef(null);
  const bgImgRef = useRef(null);
  const drawingRef = useRef(false);
  const activeActRef = useRef(null);

  const [bgMode, setBgMode] = useState(sourceImageId ? "photo" : "grid");
  const [photoReady, setPhotoReady] = useState(false);
  const [tool, setTool] = useState("pen");
  const [color, setColor] = useState("#7B1E1E");
  const [size, setSize] = useState(6);
  const [actions, setActions] = useState([]);
  const [caption, setCaption] = useState("");
  const [textDraft, setTextDraft] = useState(null); // { x, y, value }
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!open) return;
    setActions([]);
    setCaption("");
    setTextDraft(null);
    setErr("");
    setBgMode(sourceImageId ? "photo" : "grid");
  }, [open, sourceImageId]);

  useEffect(() => {
    if (!open || !sourceImageId || !user) {
      bgImgRef.current = null;
      setPhotoReady(false);
      return;
    }
    let alive = true;
    fetchDoubtImageBlobUrl(user, sourceImageId)
      .then((url) => {
        if (!alive || !url) return;
        const img = new Image();
        img.onload = () => {
          if (!alive) return;
          bgImgRef.current = img;
          setPhotoReady(true);
        };
        img.onerror = () => {
          if (!alive) return;
          bgImgRef.current = null;
          setPhotoReady(false);
          setBgMode("grid");
        };
        img.src = url;
      })
      .catch(() => {
        if (!alive) return;
        setBgMode("grid");
      });
    return () => {
      alive = false;
    };
  }, [open, sourceImageId, user]);

  const redraw = useCallback(
    (extraAct = null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      drawBackground(ctx, bgMode, bgImgRef.current);
      for (const act of actions) {
        drawAction(ctx, act);
      }
      if (extraAct) {
        drawAction(ctx, extraAct);
      }
    },
    [bgMode, actions]
  );

  useEffect(() => {
    if (!open) return;
    redraw();
  }, [open, redraw, photoReady]);

  if (!open) return null;

  const getPoint = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * BOARD_W,
      y: ((e.clientY - rect.top) / rect.height) * BOARD_H,
    };
  };

  const commitText = () => {
    if (textDraft && textDraft.value.trim()) {
      setActions((prev) => [
        ...prev,
        {
          tool: "text",
          x: textDraft.x,
          y: textDraft.y,
          text: textDraft.value.trim(),
          color,
          size,
          bgMode,
        },
      ]);
    }
    setTextDraft(null);
  };

  const handlePointerDown = (e) => {
    if (e.button && e.button !== 0) return;
    const pt = getPoint(e);
    if (tool === "text") {
      if (textDraft) commitText();
      setTextDraft({ x: pt.x, y: pt.y, value: "" });
      return;
    }
    if (textDraft) commitText();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drawingRef.current = true;
    if (tool === "pen" || tool === "highlighter" || tool === "eraser") {
      activeActRef.current = { tool, color, size, bgMode, pts: [pt] };
    } else {
      activeActRef.current = { tool, color, size, bgMode, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
    }
    redraw(activeActRef.current);
  };

  const handlePointerMove = (e) => {
    if (!drawingRef.current || !activeActRef.current) return;
    const pt = getPoint(e);
    const act = activeActRef.current;
    if (act.pts) {
      act.pts.push(pt);
    } else {
      act.x2 = pt.x;
      act.y2 = pt.y;
    }
    redraw(act);
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (activeActRef.current) {
      const done = activeActRef.current;
      activeActRef.current = null;
      setActions((prev) => [...prev, done]);
    }
  };

  const handleSend = async () => {
    if (textDraft) commitText();
    setUploading(true);
    setErr("");
    try {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      drawBackground(ctx, bgMode, bgImgRef.current);
      for (const act of actions) drawAction(ctx, act);
      if (textDraft && textDraft.value.trim()) {
        drawAction(ctx, {
          tool: "text",
          x: textDraft.x,
          y: textDraft.y,
          text: textDraft.value.trim(),
          color,
          size,
          bgMode,
        });
      }

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("Could not export board snippet.");
      const imageId = await uploadDoubtImage(user, blob);
      await onUploaded?.({ imageId, caption: caption.trim() });
      onClose?.();
    } catch (error) {
      setErr(error?.message || "Could not send annotated snippet.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C1917]/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Annotate Doubt Smartboard"
    >
      <div className="bg-[#FAF9F6] w-full max-w-5xl max-h-[94vh] rounded-[24px] border border-[#E7E5E4] shadow-2xl flex flex-col overflow-hidden">
        {/* Top bar */}
        <div className="px-5 py-3.5 bg-white border-b border-[#E7E5E4] flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-base sm:text-lg text-[#1C1917]">
              Mini Smartboard Reply
            </h3>
            <p className="text-xs text-[#78716C]">
              {studentName ? `Replying to ${studentName} — ` : ""}
              {bgMode === "photo" ? "Mark up the student's notebook photo" : "Sketch a quick step-by-step solution"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full border border-[#E7E5E4] bg-white hover:border-[#7B1E1E] flex items-center justify-center text-[#57534E]"
            aria-label="Close annotator"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="px-4 py-2.5 bg-white border-b border-[#E7E5E4] flex flex-wrap items-center gap-2 justify-between">
          <div className="flex flex-wrap items-center gap-1">
            {TOOLS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTool(id)}
                title={label}
                className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition-colors ${
                  tool === id
                    ? "bg-[#7B1E1E] text-white"
                    : "bg-[#F5F5F4] text-[#44403C] hover:bg-[#E7E5E4]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden md:inline">{label}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Colors */}
            <div className="flex items-center gap-1.5">
              {COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  title={c.label}
                  onClick={() => setColor(c.hex)}
                  className={`w-6 h-6 rounded-full border-2 transition-transform ${
                    color === c.hex ? "border-[#1C1917] scale-110" : "border-white shadow-xs"
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>

            {/* Sizes */}
            <div className="flex items-center gap-1 border-l border-[#E7E5E4] pl-2.5">
              {SIZES.map((s) => (
                <button
                  key={s.px}
                  type="button"
                  title={s.label}
                  onClick={() => setSize(s.px)}
                  className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                    size === s.px ? "bg-[#FDE68A] ring-1 ring-[#7B1E1E]" : "bg-[#F5F5F4]"
                  }`}
                >
                  <span
                    className="rounded-full bg-[#1C1917] block"
                    style={{ width: s.dot, height: s.dot }}
                  />
                </button>
              ))}
            </div>

            {/* Background switcher */}
            <div className="flex items-center gap-1 border-l border-[#E7E5E4] pl-2.5">
              {sourceImageId && (
                <button
                  type="button"
                  onClick={() => setBgMode("photo")}
                  disabled={!photoReady}
                  className={`h-7 px-2 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 ${
                    bgMode === "photo" ? "bg-[#7B1E1E] text-white" : "bg-[#F5F5F4] text-[#44403C]"
                  }`}
                >
                  <ImageIcon className="w-3 h-3" /> Photo
                </button>
              )}
              <button
                type="button"
                onClick={() => setBgMode("grid")}
                className={`h-7 px-2 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 ${
                  bgMode === "grid" ? "bg-[#7B1E1E] text-white" : "bg-[#F5F5F4] text-[#44403C]"
                }`}
              >
                <Grid3X3 className="w-3 h-3" /> Grid
              </button>
              <button
                type="button"
                onClick={() => setBgMode("ruled")}
                className={`h-7 px-2 rounded-lg text-[11px] font-medium ${
                  bgMode === "ruled" ? "bg-[#7B1E1E] text-white" : "bg-[#F5F5F4] text-[#44403C]"
                }`}
              >
                Ruled
              </button>
              <button
                type="button"
                onClick={() => setBgMode("blank")}
                className={`h-7 px-2 rounded-lg text-[11px] font-medium ${
                  bgMode === "blank" ? "bg-[#7B1E1E] text-white" : "bg-[#F5F5F4] text-[#44403C]"
                }`}
              >
                Blank
              </button>
            </div>

            {/* Undo / Clear */}
            <div className="flex items-center gap-1 border-l border-[#E7E5E4] pl-2.5">
              <button
                type="button"
                onClick={() => setActions((prev) => prev.slice(0, -1))}
                disabled={actions.length === 0}
                title="Undo"
                className="w-7 h-7 rounded-lg bg-[#F5F5F4] hover:bg-[#E7E5E4] disabled:opacity-40 flex items-center justify-center text-[#44403C]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setActions([])}
                disabled={actions.length === 0}
                title="Clear ink"
                className="w-7 h-7 rounded-lg bg-[#F5F5F4] hover:bg-[#FEE2E2] disabled:opacity-40 flex items-center justify-center text-[#B91C1C]"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Canvas workspace */}
        <div className="flex-1 overflow-auto p-3 sm:p-4 bg-[#ECEAE4] flex items-center justify-center relative">
          <div className="relative w-full max-w-[920px] aspect-[1200/780] bg-white rounded-xl shadow-md overflow-hidden border border-[#D6D3D1]">
            <canvas
              ref={canvasRef}
              width={BOARD_W}
              height={BOARD_H}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="w-full h-full touch-none cursor-crosshair block"
            />
            {textDraft && (
              <div
                className="absolute z-10"
                style={{
                  left: `${(textDraft.x / BOARD_W) * 100}%`,
                  top: `${(textDraft.y / BOARD_H) * 100}%`,
                }}
              >
                <input
                  autoFocus
                  type="text"
                  value={textDraft.value}
                  onChange={(e) => setTextDraft((prev) => ({ ...prev, value: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitText();
                    if (e.key === "Escape") setTextDraft(null);
                  }}
                  onBlur={commitText}
                  placeholder="Type step & Enter…"
                  className="bg-white/95 border-2 border-[#7B1E1E] rounded-lg px-2.5 py-1 text-sm font-semibold outline-none shadow-md min-w-[160px]"
                  style={{ color }}
                />
              </div>
            )}
          </div>
        </div>

        {/* Footer send bar */}
        <div className="px-4 py-3 bg-white border-t border-[#E7E5E4] flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <input
            type="text"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            maxLength={400}
            placeholder="Optional explanation note with this board snippet…"
            className="flex-1 h-10 px-4 rounded-full border border-[#E7E5E4] bg-[#FAF9F6] text-sm outline-none focus:border-[#7B1E1E]"
          />
          <button
            type="button"
            onClick={handleSend}
            disabled={uploading}
            className="h-10 px-5 rounded-full bg-[#7B1E1E] hover:bg-[#611717] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
          >
            <Send className="w-4 h-4" />
            {uploading ? "Sending…" : "Send Annotated Snippet"}
          </button>
        </div>
        {err && <div className="px-5 pb-3 bg-white text-xs text-[#B91C1C]">{err}</div>}
      </div>
    </div>
  );
}
