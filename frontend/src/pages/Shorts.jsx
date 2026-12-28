import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clapperboard,
  Folder,
  Play,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import ReelPlayer from "@/components/ReelPlayer";

const CLASSES = ["8", "9", "10", "11", "12"];
const CARD = "bg-white rounded-[20px] border border-[#E7E5E4] bento-shadow";
const thumbUrl = (id) => `https://img.youtube.com/vi/${id}/hqdefault.jpg`;

const REEL_THUMB_BG = {
  terracotta: "from-[#5A1812] via-[#7B2D26] to-[#2B0C09]",
  sandstone: "from-[#4A2E14] via-[#7C4D25] to-[#261608]",
  royal: "from-[#1E1B4B] via-[#312E81] to-[#0F172A]",
  carnelian: "from-[#7F1D1D] via-[#9A3412] to-[#2A0E0A]",
  emerald: "from-[#064E3B] via-[#0F766E] to-[#042F2E]",
  maroon: "from-[#3B0F0F] via-[#7B1E1E] to-[#1C0707]",
};

function getChapterName(s) {
  return s.chapter || "Quick Revision";
}

function ShortPlayer({ s, active, muted, box, playerRef }) {
  const w = Math.max(box.cw, (box.ch * 9) / 16);
  const h = (w * 16) / 9;
  const centered = {
    position: "absolute",
    left: "50%",
    top: "50%",
    width: w,
    height: h,
    transform: "translate(-50%, -50%)",
  };

  if (!active) {
    return s.youtube_id ? (
      <img src={thumbUrl(s.youtube_id)} alt="" className="absolute inset-0 w-full h-full object-cover opacity-80" />
    ) : (
      <div className="absolute inset-0 bg-black" />
    );
  }

  if (s.video_url) {
    return (
      <video
        ref={playerRef}
        src={s.video_url}
        className="absolute inset-0 w-full h-full object-cover"
        autoPlay
        muted={muted}
        loop
        playsInline
      />
    );
  }

  const params = [
    "autoplay=1",
    `mute=${muted ? 1 : 0}`,
    "loop=1",
    `playlist=${s.youtube_id}`,
    "playsinline=1",
    "controls=0",
    "rel=0",
    "modestbranding=1",
    "iv_load_policy=3",
    "enablejsapi=1",
    `origin=${encodeURIComponent(window.location.origin)}`,
  ].join("&");

  return (
    <iframe
      ref={playerRef}
      key={s.id}
      style={centered}
      src={`https://www.youtube.com/embed/${s.youtube_id}?${params}`}
      title={s.title}
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
    />
  );
}

// Clean, distraction-free full-screen swipeable player overlay
function ShortsOverlay({ items, startIndex, onClose }) {
  const [active, setActive] = useState(startIndex);
  const [muted, setMuted] = useState(true);
  const [paused, setPaused] = useState(false);
  const [box, setBox] = useState({ cw: 360, ch: 640 });

  const feedRef = useRef(null);
  const slideRefs = useRef([]);
  const playerRef = useRef(null);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
      try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
    };
  }, []);

  useEffect(() => {
    const el = feedRef.current;
    if (!el) return undefined;
    const measure = () => setBox({ cw: el.clientWidth, ch: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Scroll immediately to the tapped short
  useEffect(() => {
    const el = feedRef.current;
    if (!el) return;
    el.scrollTo({ top: startIndex * el.clientHeight });
    setActive(startIndex);
  }, [startIndex]);

  useEffect(() => { setPaused(false); }, [active]);

  useEffect(() => {
    const root = feedRef.current;
    if (!root || items.length === 0) return undefined;
    slideRefs.current.length = items.length;
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) setActive(Number(e.target.dataset.index));
        });
      },
      { root, threshold: 0.6 }
    );
    slideRefs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [items]);

  const goTo = useCallback(
    (i) => {
      const el = feedRef.current;
      if (!el || items.length === 0) return;
      const target = Math.max(0, Math.min(i, items.length - 1));
      el.scrollTo({ top: target * el.clientHeight, behavior: "smooth" });
    },
    [items.length]
  );

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); goTo(active + 1); }
      if (e.key === "ArrowUp") { e.preventDefault(); goTo(active - 1); }
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, goTo, onClose]);

  const control = (action) => {
    const el = playerRef.current;
    if (!el) return;
    if (el.tagName === "IFRAME") {
      const func = { play: "playVideo", pause: "pauseVideo", mute: "mute", unmute: "unMute" }[action];
      if (el.contentWindow) {
        el.contentWindow.postMessage(JSON.stringify({ event: "command", func, args: [] }), "*");
      }
    } else {
      if (action === "play") el.play();
      if (action === "pause") el.pause();
      if (action === "mute") el.muted = true;
      if (action === "unmute") el.muted = false;
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    control(next ? "mute" : "unmute");
  };

  const togglePlay = () => {
    const next = !paused;
    setPaused(next);
    control(next ? "pause" : "play");
  };

  const current = items[active] || items[0];

  return (
    <div className="fixed inset-0 z-[200] bg-black flex justify-center" data-testid="shorts-player-overlay">
      <div className="relative h-full w-full md:w-[calc(100vh*9/16)] md:max-w-full">
        {/* Minimal top bar: just Back/Close + chapter counter */}
        <div
          className="absolute inset-x-0 z-30 px-3 flex items-center justify-between gap-3 pointer-events-none"
          style={{ top: "calc(env(safe-area-inset-top) + 26px)" }}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to chapter"
            className="pointer-events-auto w-9 h-9 rounded-full bg-black/45 backdrop-blur flex items-center justify-center text-white hover:bg-black/70"
          >
            <X className="w-5 h-5" />
          </button>
          {current && (
            <span className="text-[11px] font-mono-em bg-black/40 backdrop-blur px-3 py-1 rounded-full text-white/90">
              {active + 1} / {items.length}
            </span>
          )}
        </div>

        {/* Swipeable feed */}
        <div
          ref={feedRef}
          className="h-full w-full overflow-y-scroll [&::-webkit-scrollbar]:hidden"
          style={{ scrollSnapType: "y mandatory", overscrollBehavior: "contain", scrollbarWidth: "none" }}
        >
          {items.map((s, i) => {
            const isReel = s.type === "reel" && Array.isArray(s.slides) && s.slides.length > 0;
            return (
              <div
                key={s.id}
                data-index={i}
                ref={(el) => (slideRefs.current[i] = el)}
                className="relative w-full overflow-hidden bg-black"
                style={{ height: "100%", scrollSnapAlign: "start", scrollSnapStop: "always" }}
              >
                {isReel ? (
                  <ReelPlayer
                    s={s}
                    active={i === active}
                    muted={muted}
                    paused={paused}
                    onTogglePlay={togglePlay}
                  />
                ) : (
                  <ShortPlayer s={s} active={i === active} muted={muted} box={box} playerRef={playerRef} />
                )}

                {!isReel && i === active && <div className="absolute inset-0 z-10" onClick={togglePlay} />}
                {i === active && paused && (
                  <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
                    <div className="w-16 h-16 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center">
                      <Play className="w-8 h-8 text-white fill-white" />
                    </div>
                  </div>
                )}

                {/* Bottom title */}
                <div
                  className="absolute inset-x-0 bottom-0 z-20 pointer-events-none px-4 pt-16 pr-20 bg-gradient-to-t from-black/80 to-transparent"
                  style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 20px)" }}
                >
                  <div className="flex flex-wrap items-center gap-2 text-[10px] uppercase tracking-[0.14em] font-mono-em text-white/75">
                    <span>{getChapterName(s)}</span>
                    {isReel && (
                      <span className="px-2 py-0.5 rounded-full bg-[#F5B400]/25 text-[#FDE68A] border border-[#F5B400]/40">
                        Animated Reel
                      </span>
                    )}
                  </div>
                  <div className="text-base font-semibold text-white leading-snug line-clamp-2 mt-1">{s.title}</div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right-side controls */}
        <div
          className="absolute right-3 z-30 flex flex-col gap-3"
          style={{ bottom: "calc(env(safe-area-inset-bottom) + 28px)" }}
        >
          <button
            type="button"
            onClick={() => goTo(active - 1)}
            disabled={active === 0}
            aria-label="Previous short"
            className="hidden md:flex w-11 h-11 rounded-full bg-black/45 backdrop-blur items-center justify-center text-white disabled:opacity-30"
          >
            <ChevronUp className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => goTo(active + 1)}
            disabled={active === items.length - 1}
            aria-label="Next short"
            className="hidden md:flex w-11 h-11 rounded-full bg-black/45 backdrop-blur items-center justify-center text-white disabled:opacity-30"
          >
            <ChevronDown className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? "Turn sound on" : "Turn sound off"}
            className="w-11 h-11 rounded-full bg-black/45 backdrop-blur flex items-center justify-center text-white"
          >
            {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Shorts() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedClass = searchParams.get("class") || "";
  const selectedSubject = searchParams.get("subject") || "";
  const selectedChapter = searchParams.get("chapter") || "";

  const [shorts, setShorts] = useState([]);
  const [chapterFull, setChapterFull] = useState([]);
  const [loading, setLoading] = useState(true);
  const [chapterLoading, setChapterLoading] = useState(false);
  const [playerIndex, setPlayerIndex] = useState(null);

  useEffect(() => {
    api
      .get("/shorts/catalog")
      .then((r) => setShorts(r.data || []))
      .catch(() => setShorts([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedClass || !selectedSubject || !selectedChapter) {
      setChapterFull([]);
      return;
    }
    let cancelled = false;
    setChapterLoading(true);
    api
      .get("/shorts", {
        params: {
          class_level: selectedClass,
          subject: selectedSubject,
          chapter: selectedChapter,
        },
      })
      .then((r) => {
        if (!cancelled) setChapterFull(r.data || []);
      })
      .catch(() => {
        if (!cancelled) setChapterFull([]);
      })
      .finally(() => {
        if (!cancelled) setChapterLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedClass, selectedSubject, selectedChapter]);

  const updatePath = (next) => {
    const sp = new URLSearchParams();
    if (next.class) sp.set("class", next.class);
    if (next.subject) sp.set("subject", next.subject);
    if (next.chapter) sp.set("chapter", next.chapter);
    setSearchParams(sp);
  };

  // Counts per class
  const classCounts = useMemo(() => {
    const m = {};
    for (const s of shorts) {
      const k = String(s.class_level || "");
      m[k] = (m[k] || 0) + 1;
    }
    return m;
  }, [shorts]);

  // Subjects in selected class
  const subjects = useMemo(() => {
    if (!selectedClass) return [];
    const m = {};
    for (const s of shorts) {
      if (String(s.class_level) !== selectedClass) continue;
      const sub = s.subject || "General";
      if (!m[sub]) m[sub] = { name: sub, count: 0, chapters: new Set() };
      m[sub].count += 1;
      m[sub].chapters.add(getChapterName(s));
    }
    return Object.values(m).sort((a, b) => a.name.localeCompare(b.name));
  }, [shorts, selectedClass]);

  // Chapters in selected class + subject
  const chapters = useMemo(() => {
    if (!selectedClass || !selectedSubject) return [];
    const m = {};
    for (const s of shorts) {
      if (String(s.class_level) !== selectedClass || s.subject !== selectedSubject) continue;
      const ch = getChapterName(s);
      if (!m[ch]) m[ch] = { name: ch, count: 0, reels: 0 };
      m[ch].count += 1;
      if (s.type === "reel") m[ch].reels += 1;
    }
    return Object.values(m);
  }, [shorts, selectedClass, selectedSubject]);

  // Shorts inside selected class + subject + chapter (use full fetched objects with slides when ready)
  const chapterShorts = useMemo(() => {
    if (!selectedClass || !selectedSubject || !selectedChapter) return [];
    if (chapterFull.length > 0) return chapterFull;
    return shorts.filter(
      (s) =>
        String(s.class_level) === selectedClass &&
        s.subject === selectedSubject &&
        getChapterName(s) === selectedChapter
    );
  }, [shorts, chapterFull, selectedClass, selectedSubject, selectedChapter]);

  const step = !selectedClass
    ? "class"
    : !selectedSubject
    ? "subject"
    : !selectedChapter
    ? "chapter"
    : "shorts";

  const goBack = () => {
    if (step === "shorts") updatePath({ class: selectedClass, subject: selectedSubject });
    else if (step === "chapter") updatePath({ class: selectedClass });
    else if (step === "subject") updatePath({});
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 pb-24" data-testid="shorts-page">
      {/* Header + Breadcrumb */}
      <div className="mb-8">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#78716C] mb-3">
          {step === "class" ? (
            <Link to="/" className="inline-flex items-center gap-1 hover:text-[#7B1E1E]">
              <ArrowLeft className="w-3.5 h-3.5" /> Home
            </Link>
          ) : (
            <button onClick={goBack} className="inline-flex items-center gap-1 hover:text-[#7B1E1E] font-medium">
              <ArrowLeft className="w-3.5 h-3.5" /> Back
            </button>
          )}
          <ChevronRight className="w-3.5 h-3.5 text-[#A8A29E]" />
          <button onClick={() => updatePath({})} className={!selectedClass ? "font-semibold text-[#7B1E1E]" : "hover:text-[#7B1E1E]"}>
            Shorts
          </button>
          {selectedClass && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-[#A8A29E]" />
              <button
                onClick={() => updatePath({ class: selectedClass })}
                className={!selectedSubject ? "font-semibold text-[#7B1E1E]" : "hover:text-[#7B1E1E]"}
              >
                Class {selectedClass}
              </button>
            </>
          )}
          {selectedSubject && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-[#A8A29E]" />
              <button
                onClick={() => updatePath({ class: selectedClass, subject: selectedSubject })}
                className={!selectedChapter ? "font-semibold text-[#7B1E1E]" : "hover:text-[#7B1E1E]"}
              >
                {selectedSubject}
              </button>
            </>
          )}
          {selectedChapter && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-[#A8A29E]" />
              <span className="font-semibold text-[#7B1E1E] truncate max-w-[200px]">{selectedChapter}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#FEE2E2] text-[#7B1E1E] flex items-center justify-center shrink-0">
            <Clapperboard className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#292524]">
              {step === "class"
                ? "Quick Shorts & Reels"
                : step === "subject"
                ? `Class ${selectedClass} · Choose Subject`
                : step === "chapter"
                ? `${selectedSubject} · Choose Chapter`
                : selectedChapter}
            </h1>
            <p className="text-sm text-[#78716C] mt-0.5">
              {step === "class"
                ? "Step 1: Select your class to browse bite-sized revision reels"
                : step === "subject"
                ? "Step 2: Pick a subject"
                : step === "chapter"
                ? "Step 3: Pick a chapter to watch its shorts"
                : `${chapterShorts.length} short${chapterShorts.length === 1 ? "" : "s"} · Tap any card to watch full-screen`}
            </p>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="min-h-[30vh] flex items-center justify-center">
          <div className="w-8 h-8 rounded-full border-2 border-[#7B1E1E] border-t-transparent animate-spin" />
        </div>
      ) : step === "class" ? (
        /* Step 1: Class Folder Picker */
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4" data-testid="shorts-class-grid">
          {CLASSES.map((cls) => {
            const count = classCounts[cls] || 0;
            return (
              <button
                key={cls}
                onClick={() => updatePath({ class: cls })}
                className={`${CARD} p-6 text-left hover:-translate-y-1 hover:border-[#7B1E1E] transition-all group`}
              >
                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-4 ${count > 0 ? "bg-[#FDE68A]/70 text-[#7B1E1E]" : "bg-[#F5F5F4] text-[#A8A29E]"}`}>
                  <Folder className="w-6 h-6" />
                </div>
                <div className="font-display text-2xl font-bold text-[#292524] group-hover:text-[#7B1E1E]">
                  Class {cls}
                </div>
                <div className="text-xs text-[#78716C] mt-1">
                  {count > 0 ? `${count} short${count === 1 ? "" : "s"} available` : "Coming soon"}
                </div>
              </button>
            );
          })}
        </div>
      ) : step === "subject" ? (
        /* Step 2: Subject Folder Picker */
        subjects.length === 0 ? (
          <div className={`${CARD} p-10 text-center`}>
            <Clapperboard className="w-10 h-10 mx-auto text-[#A8A29E] mb-3" />
            <div className="font-display text-xl font-bold text-[#292524]">Class {selectedClass} Shorts Coming Soon</div>
            <p className="text-sm text-[#78716C] mt-1">Right now animated reels are ready for Class 12 History Ch 1.</p>
            <button onClick={() => updatePath({ class: "12" })} className="mt-5 bg-[#7B1E1E] text-white text-xs font-semibold rounded-full px-6 py-2.5">
              Go to Class 12 →
            </button>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-4" data-testid="shorts-subject-grid">
            {subjects.map((sub) => (
              <button
                key={sub.name}
                onClick={() => updatePath({ class: selectedClass, subject: sub.name })}
                className={`${CARD} p-6 text-left hover:-translate-y-1 hover:border-[#7B1E1E] transition-all group flex items-start justify-between gap-3`}
              >
                <div>
                  <div className="w-11 h-11 rounded-2xl bg-[#FDE68A]/60 text-[#7B1E1E] flex items-center justify-center mb-4">
                    <BookOpen className="w-5 h-5" />
                  </div>
                  <div className="font-display text-xl font-bold text-[#292524] group-hover:text-[#7B1E1E]">
                    {sub.name}
                  </div>
                  <div className="text-xs text-[#78716C] mt-1">
                    {sub.chapters.size} chapter{sub.chapters.size === 1 ? "" : "s"} · {sub.count} short{sub.count === 1 ? "" : "s"}
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-[#A8A29E] group-hover:text-[#7B1E1E] mt-1 shrink-0" />
              </button>
            ))}
          </div>
        )
      ) : step === "chapter" ? (
        /* Step 3: Chapter Folder Picker */
        chapters.length === 0 ? (
          <div className={`${CARD} p-10 text-center text-sm text-[#78716C]`}>
            No chapters found for {selectedSubject} yet.
          </div>
        ) : (
          <div className="space-y-3" data-testid="shorts-chapter-list">
            {chapters.map((ch) => (
              <button
                key={ch.name}
                onClick={() => updatePath({ class: selectedClass, subject: selectedSubject, chapter: ch.name })}
                className={`w-full ${CARD} p-5 text-left hover:border-[#7B1E1E] transition-all flex items-center justify-between gap-4 group`}
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-[#7B1E1E]/10 text-[#7B1E1E] flex items-center justify-center shrink-0">
                    <Clapperboard className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-display text-lg font-bold text-[#292524] group-hover:text-[#7B1E1E] truncate">
                      {ch.name}
                    </div>
                    <div className="text-xs text-[#78716C] mt-0.5">
                      {ch.count} short{ch.count === 1 ? "" : "s"}
                      {ch.reels > 0 ? ` · ${ch.reels} animated reel${ch.reels === 1 ? "" : "s"}` : ""}
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-[#A8A29E] group-hover:text-[#7B1E1E] shrink-0" />
              </button>
            ))}
          </div>
        )
      ) : (
        /* Step 4: Clean 9:16 cards grid inside chosen Chapter */
        <>
          <div className="flex justify-end mb-4">
            {chapterShorts.length > 0 && (
              <button
                disabled={chapterLoading || chapterFull.length === 0}
                onClick={() => setPlayerIndex(0)}
                className="inline-flex items-center gap-2 bg-[#7B1E1E] hover:bg-[#611717] disabled:opacity-60 text-white text-xs font-semibold rounded-full px-5 py-2.5"
              >
                <Play className="w-3.5 h-3.5 fill-white" />{" "}
                {chapterLoading ? "Loading…" : `Play All (${chapterShorts.length})`}
              </button>
            )}
          </div>
          {chapterShorts.length === 0 ? (
            <div className={`${CARD} p-10 text-center text-sm text-[#78716C]`}>
              No shorts in this chapter yet.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4" data-testid="shorts-cards-grid">
              {chapterShorts.map((s, i) => {
                const isReel = s.type === "reel";
                const bg = REEL_THUMB_BG[s.theme] || REEL_THUMB_BG.maroon;
                return (
                  <button
                    key={s.id}
                    disabled={chapterLoading || chapterFull.length === 0}
                    onClick={() => setPlayerIndex(i)}
                    className="group relative aspect-[9/16] rounded-[20px] overflow-hidden border border-[#E7E5E4] bento-shadow text-left hover:-translate-y-1 transition-transform disabled:opacity-75"
                  >
                    {isReel ? (
                      <div className={`absolute inset-0 bg-gradient-to-br ${bg} p-4 flex flex-col justify-between text-white`}>
                        <div className="flex items-center justify-between gap-1">
                          <span className="inline-flex items-center gap-1 text-[9px] font-mono-em uppercase tracking-[0.12em] bg-[#F5B400]/20 text-[#FDE68A] border border-[#F5B400]/35 px-2 py-0.5 rounded-full">
                            <Sparkles className="w-2.5 h-2.5" /> Reel
                          </span>
                          <span className="text-[10px] font-mono-em text-white/65">
                            {s.slideCount ?? s.slides?.length ?? 0} slides
                          </span>
                        </div>
                        <div>
                          {(s.hookBig || s.slides?.[0]?.big) && (
                            <div className="font-display text-2xl sm:text-3xl font-bold text-[#F5B400] leading-none mb-2">
                              {s.hookBig || s.slides?.[0]?.big}
                            </div>
                          )}
                          <div className="font-display font-bold text-sm sm:text-base leading-snug line-clamp-3">
                            {s.title}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <>
                        <img
                          src={thumbUrl(s.youtube_id)}
                          alt={s.title}
                          className="absolute inset-0 w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-black/20 p-4 flex flex-col justify-between text-white">
                          <span className="self-start text-[9px] font-mono-em uppercase tracking-[0.12em] bg-red-600/85 px-2 py-0.5 rounded-full">
                            Video
                          </span>
                          <div className="font-display font-bold text-sm sm:text-base leading-snug line-clamp-3">
                            {s.title}
                          </div>
                        </div>
                      </>
                    )}

                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 bg-black/25 transition-opacity">
                      <div className="w-12 h-12 rounded-full bg-white/90 text-[#7B1E1E] flex items-center justify-center shadow-lg">
                        <Play className="w-5 h-5 fill-[#7B1E1E] ml-0.5" />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Full-screen player overlay */}
      {playerIndex !== null && chapterShorts.length > 0 && (
        <ShortsOverlay
          items={chapterShorts}
          startIndex={playerIndex}
          onClose={() => setPlayerIndex(null)}
        />
      )}
    </div>
  );
}
