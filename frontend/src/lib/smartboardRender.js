// Pure Canvas 2D rendering & hit-testing engine for EduMotion Smartboard.
// All coordinates are normalized to [0..1] against page width/height so drawings
// stay aligned across tablets, laptops, smartboards, student viewers, and PDF export.

export const INK_COLORS = [
  { id: "ink", value: "#1C1917", label: "Charcoal Ink" },
  { id: "maroon", value: "#7B1E1E", label: "Maroon" },
  { id: "blue", value: "#1D4ED8", label: "Royal Blue" },
  { id: "emerald", value: "#047857", label: "Green" },
  { id: "amber", value: "#B45309", label: "Amber" },
  { id: "purple", value: "#6D28D9", label: "Violet" },
];

export const HIGHLIGHTER_COLORS = [
  { id: "yellow", value: "#FDE047", label: "Yellow" },
  { id: "green", value: "#86EFAC", label: "Mint" },
  { id: "pink", value: "#F9A8D4", label: "Rose" },
  { id: "sky", value: "#7DD3FC", label: "Sky" },
];

export const STICKY_THEMES = {
  amber: { bg: "#FEF3C7", border: "#F59E0B", ink: "#78350F" },
  mint: { bg: "#DCFCE7", border: "#22C55E", ink: "#14532D" },
  sky: { bg: "#E0F2FE", border: "#0EA5E9", ink: "#0C4A6E" },
  rose: { bg: "#FFE4E6", border: "#FB7185", ink: "#881337" },
};

export const NODE_THEMES = {
  maroon: { bg: "#FEECEC", border: "#7B1E1E", ink: "#5C1616" },
  amber: { bg: "#FEF3C7", border: "#D97706", ink: "#78350F" },
  blue: { bg: "#DBEAFE", border: "#1D4ED8", ink: "#1E3A8A" },
  mint: { bg: "#DCFCE7", border: "#15803D", ink: "#14532D" },
  violet: { bg: "#EDE9FE", border: "#7C3AED", ink: "#4C1D95" },
  stone: { bg: "#F5F5F4", border: "#44403C", ink: "#1C1917" },
};

export function makeObjId(prefix = "o") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

// ---------- Blank / Rough-Work Page Backgrounds ----------
export function drawBlankBackground(ctx, w, h, bg = "white") {
  ctx.save();
  if (bg === "chalkboard") {
    ctx.fillStyle = "#14302A";
    ctx.fillRect(0, 0, w, h);
    // Subtle chalk dust grain line accents
    ctx.strokeStyle = "rgba(255,255,255,0.06)";
    ctx.lineWidth = Math.max(1, w * 0.0012);
    const step = Math.max(24, h / 26);
    for (let y = step; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(w * 0.04, y);
      ctx.lineTo(w * 0.96, y);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, w, h);

  if (bg === "ruled") {
    const step = Math.max(22, h / 28);
    // Margin rule
    ctx.strokeStyle = "rgba(220, 38, 38, 0.25)";
    ctx.lineWidth = Math.max(1, w * 0.0014);
    ctx.beginPath();
    ctx.moveTo(w * 0.09, 0);
    ctx.lineTo(w * 0.09, h);
    ctx.stroke();

    ctx.strokeStyle = "rgba(59, 130, 246, 0.18)";
    ctx.lineWidth = Math.max(0.8, w * 0.001);
    for (let y = step * 2; y < h - step * 0.5; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  } else if (bg === "grid") {
    const step = Math.max(20, Math.min(w, h) / 28);
    ctx.fillStyle = "rgba(100, 116, 139, 0.28)";
    const r = Math.max(1.1, w * 0.0016);
    for (let x = step; x < w; x += step) {
      for (let y = step; y < h; y += step) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

// ---------- Helpers ----------
function roundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapLines(ctx, text, maxWidth) {
  const rawParas = String(text || "").split("\n");
  const lines = [];
  for (const para of rawParas) {
    const words = para.split(" ");
    let cur = "";
    for (const word of words) {
      const test = cur ? `${cur} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && cur) {
        lines.push(cur);
        cur = word;
      } else {
        cur = test;
      }
    }
    lines.push(cur);
  }
  return lines;
}

function drawArrowhead(ctx, fromX, fromY, toX, toY, size, color) {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(
    toX - size * Math.cos(angle - Math.PI / 6),
    toY - size * Math.sin(angle - Math.PI / 6)
  );
  ctx.lineTo(
    toX - size * Math.cos(angle + Math.PI / 6),
    toY - size * Math.sin(angle + Math.PI / 6)
  );
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ---------- Individual Object Drawers ----------
export function drawStroke(ctx, obj, w, h) {
  const pts = obj.points;
  if (!Array.isArray(pts) || pts.length === 0) return;

  const isHi = obj.type === "highlighter";
  const baseWidth = Math.max(1.5, (obj.width || (isHi ? 0.022 : 0.0032)) * w);

  ctx.save();
  ctx.strokeStyle = obj.color || (isHi ? "#FDE047" : "#1C1917");
  ctx.lineWidth = baseWidth;
  ctx.lineCap = isHi ? "square" : "round";
  ctx.lineJoin = "round";
  if (isHi) {
    ctx.globalAlpha = 0.36;
    ctx.globalCompositeOperation = "multiply";
  } else {
    ctx.globalAlpha = obj.opacity ?? 1;
  }

  ctx.beginPath();
  if (pts.length === 1) {
    const px = pts[0][0] * w;
    const py = pts[0][1] * h;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.arc(px, py, baseWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.moveTo(pts[0][0] * w, pts[0][1] * h);
  for (let i = 1; i < pts.length - 1; i++) {
    const xc = ((pts[i][0] + pts[i + 1][0]) * 0.5) * w;
    const yc = ((pts[i][1] + pts[i + 1][1]) * 0.5) * h;
    ctx.quadraticCurveTo(pts[i][0] * w, pts[i][1] * h, xc, yc);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last[0] * w, last[1] * h);
  ctx.stroke();
  ctx.restore();
}

export function drawShape(ctx, obj, w, h) {
  const x1 = obj.x1 * w;
  const y1 = obj.y1 * h;
  const x2 = obj.x2 * w;
  const y2 = obj.y2 * h;
  const lw = Math.max(1.8, (obj.width || 0.0032) * w);
  const color = obj.color || "#1C1917";

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (obj.shape === "line") {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  } else if (obj.shape === "arrow") {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    drawArrowhead(ctx, x1, y1, x2, y2, Math.max(10, lw * 4.2), color);
  } else if (obj.shape === "rect") {
    const rx = Math.min(x1, x2);
    const ry = Math.min(y1, y2);
    const rw = Math.abs(x2 - x1);
    const rh = Math.abs(y2 - y1);
    roundedRectPath(ctx, rx, ry, rw, rh, Math.min(10, Math.min(rw, rh) * 0.12));
    if (obj.fill) {
      ctx.fillStyle = obj.fill;
      ctx.globalAlpha = 0.16;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.stroke();
  } else if (obj.shape === "circle") {
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    const rx = Math.max(1, Math.abs(x2 - x1) / 2);
    const ry = Math.max(1, Math.abs(y2 - y1) / 2);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    if (obj.fill) {
      ctx.fillStyle = obj.fill;
      ctx.globalAlpha = 0.16;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.stroke();
  }
  ctx.restore();
}

export function drawMindEdge(ctx, edge, nodesById, w, h) {
  const from = nodesById.get(edge.fromId);
  const to = nodesById.get(edge.toId);
  if (!from || !to) return;

  const fx = (from.x + from.w / 2) * w;
  const fy = (from.y + from.h / 2) * h;
  const tx = (to.x + to.w / 2) * w;
  const ty = (to.y + to.h / 2) * h;

  const dx = tx - fx;
  const dy = ty - fy;
  const angle = Math.atan2(dy, dx);

  // Stop edge neatly at target rectangle border
  const tw = (to.w * w) / 2 + 4;
  const th = (to.h * h) / 2 + 4;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const scaleToEdge = Math.min(
    Math.abs(cos) > 0.001 ? tw / Math.abs(cos) : 9999,
    Math.abs(sin) > 0.001 ? th / Math.abs(sin) : 9999
  );
  const endX = tx - cos * Math.min(scaleToEdge, Math.hypot(dx, dy) * 0.8);
  const endY = ty - sin * Math.min(scaleToEdge, Math.hypot(dx, dy) * 0.8);

  const cx = (fx + endX) / 2;
  const cy = (fy + endY) / 2 - Math.min(28, Math.abs(dx) * 0.08);
  const color = edge.color || "#7B1E1E";
  const lw = Math.max(2, w * 0.0026);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(fx, fy);
  ctx.quadraticCurveTo(cx, cy, endX, endY);
  ctx.stroke();

  drawArrowhead(ctx, cx, cy, endX, endY, Math.max(9, lw * 3.8), color);
  ctx.restore();
}

export function drawMindNode(ctx, node, w, h, selected = false) {
  const theme = NODE_THEMES[node.theme] || NODE_THEMES.maroon;
  const x = node.x * w;
  const y = node.y * h;
  const nw = node.w * w;
  const nh = node.h * h;
  const r = Math.min(14, nh * 0.25);

  ctx.save();
  ctx.shadowColor = "rgba(15, 23, 42, 0.12)";
  ctx.shadowBlur = Math.max(4, w * 0.008);
  ctx.shadowOffsetY = 2;
  roundedRectPath(ctx, x, y, nw, nh, r);
  ctx.fillStyle = theme.bg;
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundedRectPath(ctx, x, y, nw, nh, r);
  ctx.strokeStyle = selected ? "#7B1E1E" : theme.border;
  ctx.lineWidth = selected ? Math.max(2.5, w * 0.0032) : Math.max(1.8, w * 0.0022);
  ctx.stroke();

  const fontSize = Math.max(11, Math.min(22, (node.fontSize || 0.017) * w));
  ctx.font = `600 ${fontSize}px "DM Sans", sans-serif`;
  ctx.fillStyle = theme.ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lines = wrapLines(ctx, node.text || "Concept", nw - 16);
  const lh = fontSize * 1.25;
  const startY = y + nh / 2 - ((lines.length - 1) * lh) / 2;
  lines.forEach((line, i) => {
    ctx.fillText(line, x + nw / 2, startY + i * lh);
  });
  ctx.restore();
}

export function drawTextBox(ctx, obj, w, h, selected = false) {
  const x = obj.x * w;
  const y = obj.y * h;
  const bw = (obj.w || 0.26) * w;
  const fontSize = Math.max(12, Math.min(42, (obj.fontSize || 0.022) * w));

  ctx.save();
  ctx.font = `600 ${fontSize}px "DM Sans", sans-serif`;
  const lines = wrapLines(ctx, obj.text || "Type note…", bw - 12);
  const lh = fontSize * 1.28;
  const bh = Math.max(fontSize * 1.6, lines.length * lh + 10);

  if (selected) {
    ctx.strokeStyle = "#7B1E1E";
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.6;
    ctx.strokeRect(x - 4, y - 4, bw + 8, bh + 8);
    ctx.setLineDash([]);
  }

  ctx.fillStyle = obj.color || "#1C1917";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  lines.forEach((line, i) => {
    ctx.fillText(line, x + 4, y + 4 + i * lh);
  });
  ctx.restore();
}

export function drawStickyNote(ctx, obj, w, h, selected = false) {
  const theme = STICKY_THEMES[obj.theme] || STICKY_THEMES.amber;
  const x = obj.x * w;
  const y = obj.y * h;
  const bw = (obj.w || 0.22) * w;
  const bh = (obj.h || 0.16) * h;

  ctx.save();
  ctx.shadowColor = "rgba(15, 23, 42, 0.14)";
  ctx.shadowBlur = Math.max(6, w * 0.012);
  ctx.shadowOffsetY = 3;
  roundedRectPath(ctx, x, y, bw, bh, 8);
  ctx.fillStyle = theme.bg;
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundedRectPath(ctx, x, y, bw, bh, 8);
  ctx.strokeStyle = selected ? "#7B1E1E" : theme.border;
  ctx.lineWidth = selected ? 2.4 : 1.4;
  ctx.stroke();

  // Top tape accent strip
  ctx.fillStyle = theme.border;
  ctx.globalAlpha = 0.22;
  ctx.fillRect(x, y, bw, Math.max(8, bh * 0.12));
  ctx.globalAlpha = 1;

  const fontSize = Math.max(11, Math.min(20, (obj.fontSize || 0.0155) * w));
  ctx.font = `500 ${fontSize}px "DM Sans", sans-serif`;
  ctx.fillStyle = theme.ink;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const lines = wrapLines(ctx, obj.text || "Key note", bw - 20);
  const lh = fontSize * 1.28;
  lines.slice(0, 10).forEach((line, i) => {
    ctx.fillText(line, x + 10, y + Math.max(14, bh * 0.18) + i * lh);
  });
  ctx.restore();
}

export function renderPageObjects(ctx, objects, w, h, selectedId = null) {
  ctx.clearRect(0, 0, w, h);
  if (!Array.isArray(objects) || objects.length === 0) return;

  const nodesById = new Map();
  for (const obj of objects) {
    if (obj.type === "node") nodesById.set(obj.id, obj);
  }

  // Layer order: highlighters -> strokes -> shapes -> mind edges -> mind nodes -> sticky notes -> text
  for (const obj of objects) {
    if (obj.type === "highlighter") drawStroke(ctx, obj, w, h);
  }
  for (const obj of objects) {
    if (obj.type === "pen") drawStroke(ctx, obj, w, h);
  }
  for (const obj of objects) {
    if (obj.type === "shape") drawShape(ctx, obj, w, h);
  }
  for (const obj of objects) {
    if (obj.type === "edge") drawMindEdge(ctx, obj, nodesById, w, h);
  }
  for (const obj of objects) {
    if (obj.type === "node") drawMindNode(ctx, obj, w, h, obj.id === selectedId);
  }
  for (const obj of objects) {
    if (obj.type === "sticky") drawStickyNote(ctx, obj, w, h, obj.id === selectedId);
  }
  for (const obj of objects) {
    if (obj.type === "text") drawTextBox(ctx, obj, w, h, obj.id === selectedId);
  }
}

export function renderSelectionOutline(ctx, obj, w, h) {
  if (!obj) return;
  const b = getObjectBounds(obj);
  if (!b) return;
  if (obj.type === "node" || obj.type === "sticky" || obj.type === "text") return; // already drawn
  ctx.save();
  ctx.strokeStyle = "#7B1E1E";
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(b.x * w - 6, b.y * h - 6, b.w * w + 12, b.h * h + 12);
  ctx.restore();
}

export function getObjectBounds(obj) {
  if (!obj) return null;
  if (obj.type === "node" || obj.type === "sticky") {
    return { x: obj.x, y: obj.y, w: obj.w || 0.2, h: obj.h || 0.1 };
  }
  if (obj.type === "text") {
    return { x: obj.x, y: obj.y, w: obj.w || 0.26, h: 0.08 };
  }
  if (obj.type === "shape") {
    const x = Math.min(obj.x1, obj.x2);
    const y = Math.min(obj.y1, obj.y2);
    return {
      x,
      y,
      w: Math.max(0.02, Math.abs(obj.x2 - obj.x1)),
      h: Math.max(0.02, Math.abs(obj.y2 - obj.y1)),
    };
  }
  if ((obj.type === "pen" || obj.type === "highlighter") && obj.points?.length) {
    let minX = 1, minY = 1, maxX = 0, maxY = 0;
    for (const [px, py] of obj.points) {
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }
    return { x: minX, y: minY, w: Math.max(0.02, maxX - minX), h: Math.max(0.02, maxY - minY) };
  }
  return null;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-8) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function hitTestObject(objects, nx, ny, tolerance = 0.022) {
  if (!Array.isArray(objects)) return null;
  // Reverse priority: text/sticky/node -> shape -> pen/highlighter -> edge
  const priority = ["text", "sticky", "node", "shape", "pen", "highlighter", "edge"];
  for (const kind of priority) {
    for (let i = objects.length - 1; i >= 0; i--) {
      const obj = objects[i];
      if (obj.type !== kind) continue;
      if (kind === "node" || kind === "sticky" || kind === "text") {
        const b = getObjectBounds(obj);
        if (b && nx >= b.x - 0.01 && nx <= b.x + b.w + 0.01 && ny >= b.y - 0.01 && ny <= b.y + b.h + 0.01) {
          return obj;
        }
      } else if (kind === "shape") {
        if (obj.shape === "line" || obj.shape === "arrow") {
          if (distToSegment(nx, ny, obj.x1, obj.y1, obj.x2, obj.y2) <= tolerance) return obj;
        } else {
          const b = getObjectBounds(obj);
          if (b && nx >= b.x - tolerance && nx <= b.x + b.w + tolerance && ny >= b.y - tolerance && ny <= b.y + b.h + tolerance) {
            return obj;
          }
        }
      } else if ((kind === "pen" || kind === "highlighter") && obj.points?.length) {
        const tol = kind === "highlighter" ? tolerance * 1.4 : tolerance;
        for (let j = 0; j < obj.points.length; j++) {
          const p = obj.points[j];
          if (Math.hypot(nx - p[0], ny - p[1]) <= tol) return obj;
          if (j > 0) {
            const prev = obj.points[j - 1];
            if (distToSegment(nx, ny, prev[0], prev[1], p[0], p[1]) <= tol) return obj;
          }
        }
      }
    }
  }
  return null;
}

export function hitTestNode(objects, nx, ny) {
  for (let i = objects.length - 1; i >= 0; i--) {
    const obj = objects[i];
    if (obj.type !== "node") continue;
    if (nx >= obj.x && nx <= obj.x + obj.w && ny >= obj.y && ny <= obj.y + obj.h) {
      return obj;
    }
  }
  return null;
}

export function translateObject(obj, dx, dy) {
  if (obj.type === "node" || obj.type === "sticky" || obj.type === "text") {
    return {
      ...obj,
      x: Math.max(0.01, Math.min(0.95, obj.x + dx)),
      y: Math.max(0.01, Math.min(0.95, obj.y + dy)),
    };
  }
  if (obj.type === "shape") {
    return { ...obj, x1: obj.x1 + dx, y1: obj.y1 + dy, x2: obj.x2 + dx, y2: obj.y2 + dy };
  }
  if ((obj.type === "pen" || obj.type === "highlighter") && obj.points) {
    return { ...obj, points: obj.points.map(([px, py]) => [px + dx, py + dy]) };
  }
  return obj;
}

export function duplicateObject(obj) {
  if (!obj) return null;
  const copy = translateObject({ ...obj, id: makeObjId(obj.type?.slice(0, 3) || "o") }, 0.03, 0.03);
  return copy;
}
