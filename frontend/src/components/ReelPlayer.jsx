import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle2, Sparkles, XCircle } from "lucide-react";

const THEMES = {
  terracotta: {
    bg: "from-[#5A1812] via-[#7B2D26] to-[#2B0C09]",
    accent: "#F5B400",
    pill: "bg-[#F5B400]/20 text-[#FDE68A] border-[#F5B400]/35",
    glow: "bg-[#F5B400]/20",
  },
  sandstone: {
    bg: "from-[#4A2E14] via-[#7C4D25] to-[#261608]",
    accent: "#FBBF24",
    pill: "bg-[#FBBF24]/20 text-[#FEF3C7] border-[#FBBF24]/35",
    glow: "bg-[#FBBF24]/20",
  },
  royal: {
    bg: "from-[#1E1B4B] via-[#312E81] to-[#0F172A]",
    accent: "#F5B400",
    pill: "bg-[#A5B4FC]/20 text-[#E0E7FF] border-[#A5B4FC]/35",
    glow: "bg-[#6366F1]/25",
  },
  carnelian: {
    bg: "from-[#7F1D1D] via-[#9A3412] to-[#2A0E0A]",
    accent: "#FDE047",
    pill: "bg-[#FDBA74]/20 text-[#FFEDD5] border-[#FDBA74]/35",
    glow: "bg-[#FB923C]/25",
  },
  emerald: {
    bg: "from-[#064E3B] via-[#0F766E] to-[#042F2E]",
    accent: "#FDE68A",
    pill: "bg-[#5EEAD4]/20 text-[#CCFBF1] border-[#5EEAD4]/35",
    glow: "bg-[#2DD4BF]/20",
  },
  maroon: {
    bg: "from-[#3B0F0F] via-[#7B1E1E] to-[#1C0707]",
    accent: "#F5B400",
    pill: "bg-[#FDE68A]/20 text-[#FEF3C7] border-[#FDE68A]/35",
    glow: "bg-[#F5B400]/20",
  },
};

const SLIDE_MS = 5500;

// Picks the softest, most natural Indian Hindi voice available on the user's device/browser
function pickSoftIndianHindiVoice(voices) {
  if (!Array.isArray(voices) || voices.length === 0) return null;

  const preferredNames = [
    "swara",          // Microsoft Natural soft Hindi female
    "google हिन्दी",   // Chrome soft Indian Hindi voice
    "google hindi",
    "lekha",          // Apple soft Indian Hindi female
    "aditi",          // Amazon/Android soft Indian Hindi female
    "kalpana",        // Microsoft Hindi female
    "kavya",
    "ananya",
    "kajal",
    "neerja",         // Soft Indian English female fallback
  ];

  const byScore = (v) => {
    const name = String(v.name || "").toLowerCase();
    const lang = String(v.lang || "").toLowerCase();
    let score = 0;

    if (lang === "hi-in" || lang.startsWith("hi-")) score += 100;
    else if (lang === "en-in") score += 45;
    else if (lang.includes("in")) score += 20;

    const idx = preferredNames.findIndex((p) => name.includes(p));
    if (idx !== -1) score += 80 - idx * 4;

    if (name.includes("natural") || name.includes("neural") || name.includes("online")) score += 25;
    if (name.includes("female")) score += 12;
    if (name.includes("male") && !name.includes("female")) score -= 8;
    if (v.localService === false && lang.startsWith("hi")) score += 10;

    return score;
  };

  const ranked = [...voices]
    .map((v) => ({ v, score: byScore(v) }))
    .filter((x) => x.score >= 20)
    .sort((a, b) => b.score - a.score);

  return ranked[0]?.v || null;
}

export function ReelPoster({ s }) {
  const theme = THEMES[s.theme] || THEMES.maroon;
  const first = s.slides?.[0] || {};
  return (
    <div className={`absolute inset-0 bg-gradient-to-br ${theme.bg} flex flex-col justify-center items-center text-center px-8 text-white`}>
      <span className={`text-[10px] font-mono-em uppercase tracking-[0.18em] px-3 py-1 rounded-full border ${theme.pill}`}>
        Animated Reel · {s.chapter || s.subject}
      </span>
      {first.big && (
        <div className="font-display text-4xl font-bold mt-5" style={{ color: theme.accent }}>
          {first.big}
        </div>
      )}
      <div className="font-display text-2xl font-bold mt-3 leading-tight">{s.title}</div>
    </div>
  );
}

export default function ReelPlayer({ s, active, muted, paused, onTogglePlay }) {
  const slides = useMemo(() => (Array.isArray(s.slides) ? s.slides : []), [s.slides]);
  const theme = THEMES[s.theme] || THEMES.maroon;

  const [idx, setIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [picked, setPicked] = useState(null);
  const [voices, setVoices] = useState([]);
  const [speaking, setSpeaking] = useState(false);

  const tickRef = useRef(null);
  const advanceTimeoutRef = useRef(null);
  const elapsedRef = useRef(0);

  const slide = slides[idx] || {};
  const isQuiz = slide.kind === "quiz";
  const isPaused = paused || (isQuiz && picked === null);
  const narrationActive = active && !muted && !paused && Boolean(slide.narration);

  // Load device voices asynchronously (required for Chrome & Safari)
  useEffect(() => {
    if (typeof window === "undefined" || !window.speechSynthesis) return undefined;
    const synth = window.speechSynthesis;
    const refresh = () => {
      try { setVoices(synth.getVoices() || []); } catch { /* ignore */ }
    };
    refresh();
    synth.addEventListener?.("voiceschanged", refresh);
    return () => synth.removeEventListener?.("voiceschanged", refresh);
  }, []);

  const hindiVoice = useMemo(() => pickSoftIndianHindiVoice(voices), [voices]);

  // Reset when reel becomes inactive
  useEffect(() => {
    if (!active) {
      setIdx(0);
      setProgress(0);
      setPicked(null);
      setSpeaking(false);
      elapsedRef.current = 0;
      window.clearTimeout(advanceTimeoutRef.current);
      if (typeof window !== "undefined" && window.speechSynthesis) {
        try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
      }
    }
  }, [active]);

  // Reset timer & quiz selection on slide change
  useEffect(() => {
    elapsedRef.current = 0;
    setProgress(0);
    setPicked(null);
    window.clearTimeout(advanceTimeoutRef.current);
  }, [idx, s.id]);

  // Soft Indian Hindi narration when unmuted; auto-advances gently when finished
  useEffect(() => {
    if (typeof window === "undefined" || !window.speechSynthesis) return undefined;
    const synth = window.speechSynthesis;
    try { synth.cancel(); } catch { /* ignore */ }
    window.clearTimeout(advanceTimeoutRef.current);
    setSpeaking(false);

    if (!narrationActive) return undefined;

    let cancelled = false;
    try {
      const utter = new SpeechSynthesisUtterance(slide.narration);
      utter.lang = hindiVoice?.lang || "hi-IN";
      if (hindiVoice) utter.voice = hindiVoice;
      // Soft, warm, unhurried Indian teacher tone
      utter.rate = 0.88;
      utter.pitch = 1.04;
      utter.volume = 0.86;

      utter.onstart = () => {
        if (!cancelled) setSpeaking(true);
      };
      utter.onend = () => {
        if (cancelled) return;
        setSpeaking(false);
        setProgress(100);
        if (!isQuiz) {
          advanceTimeoutRef.current = window.setTimeout(() => {
            if (!cancelled) {
              setIdx((prev) => (prev < slides.length - 1 ? prev + 1 : 0));
            }
          }, 850);
        }
      };
      utter.onerror = () => {
        if (!cancelled) setSpeaking(false);
      };

      synth.speak(utter);
    } catch {
      setSpeaking(false);
    }

    return () => {
      cancelled = true;
      window.clearTimeout(advanceTimeoutRef.current);
      try { synth.cancel(); } catch { /* ignore */ }
    };
  }, [narrationActive, slide.narration, hindiVoice, isQuiz, slides.length]);

  // Progress bar timer:
  // - When muted (or speech unavailable): smooth 5.5s auto-advance
  // - When unmuted & speaking: gently glides toward ~92% until narration finishes
  useEffect(() => {
    if (!active || slides.length === 0 || isPaused) return undefined;
    const stepMs = 80;
    const estimatedMs = narrationActive ? Math.max(6000, String(slide.narration || "").length * 85) : SLIDE_MS;

    tickRef.current = window.setInterval(() => {
      elapsedRef.current += stepMs;
      if (narrationActive && speaking) {
        setProgress(Math.min(92, (elapsedRef.current / estimatedMs) * 100));
        return;
      }
      const pct = Math.min(100, (elapsedRef.current / estimatedMs) * 100);
      setProgress(pct);
      if (elapsedRef.current >= estimatedMs && !speaking) {
        elapsedRef.current = 0;
        setProgress(0);
        setIdx((prev) => (prev < slides.length - 1 ? prev + 1 : 0));
      }
    }, stepMs);

    return () => window.clearInterval(tickRef.current);
  }, [active, isPaused, slides.length, narrationActive, speaking, slide.narration]);

  if (!active) {
    return <ReelPoster s={s} />;
  }

  const goPrevSlide = (e) => {
    e.stopPropagation();
    setIdx((prev) => Math.max(0, prev - 1));
  };

  const goNextSlide = (e) => {
    e.stopPropagation();
    setIdx((prev) => (prev < slides.length - 1 ? prev + 1 : 0));
  };

  return (
    <div className={`absolute inset-0 bg-gradient-to-br ${theme.bg} text-white overflow-hidden select-none`}>
      {/* Ambient animated background glow & grid */}
      <div
        className="absolute inset-0 opacity-[0.07] pointer-events-none"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, rgba(255,255,255,0.9) 1px, transparent 0)",
          backgroundSize: "26px 26px",
        }}
      />
      <motion.div
        animate={{ scale: [1, 1.18, 1], opacity: [0.35, 0.55, 0.35] }}
        transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
        className={`absolute -top-24 -right-24 w-72 h-72 rounded-full blur-3xl pointer-events-none ${theme.glow}`}
      />
      <motion.div
        animate={{ scale: [1.1, 0.95, 1.1], opacity: [0.25, 0.45, 0.25] }}
        transition={{ duration: 9, repeat: Infinity, ease: "easeInOut" }}
        className={`absolute -bottom-24 -left-24 w-72 h-72 rounded-full blur-3xl pointer-events-none ${theme.glow}`}
      />

      {/* Story-style segmented progress bar at the clean top edge */}
      <div
        className="absolute inset-x-3 z-30 flex gap-1.5"
        style={{ top: "calc(env(safe-area-inset-top) + 12px)" }}
      >
        {slides.map((_, i) => (
          <div key={i} className="h-1 flex-1 rounded-full bg-white/25 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-75"
              style={{
                backgroundColor: theme.accent,
                width: i < idx ? "100%" : i === idx ? `${progress}%` : "0%",
              }}
            />
          </div>
        ))}
      </div>

      {/* Tap zones: left = prev slide, center = pause/play, right = next slide */}
      <div className="absolute inset-0 z-10 grid grid-cols-12">
        <button
          type="button"
          onClick={goPrevSlide}
          aria-label="Previous slide"
          className="col-span-3 h-full bg-transparent"
        />
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onTogglePlay(); }}
          aria-label={paused ? "Play reel" : "Pause reel"}
          className="col-span-6 h-full bg-transparent"
        />
        <button
          type="button"
          onClick={goNextSlide}
          aria-label="Next slide"
          className="col-span-3 h-full bg-transparent"
        />
      </div>

      {/* Animated Slide Content */}
      <div className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-center px-6 sm:px-8 pt-20 pb-28">
        <AnimatePresence mode="wait">
          <motion.div
            key={`${s.id}-${idx}`}
            initial={{ opacity: 0, y: 22, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -18, scale: 0.98 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            className="w-full max-w-sm mx-auto"
          >
            {/* Slide badge & counter */}
            <div className="flex items-center justify-between gap-2 mb-4">
              <span className={`inline-flex items-center gap-1.5 text-[10px] font-mono-em uppercase tracking-[0.16em] px-3 py-1 rounded-full border ${theme.pill}`}>
                <Sparkles className="w-3 h-3" /> {slide.badge || "Revision"}
              </span>
              <span className="text-[11px] font-mono-em text-white/60">
                {idx + 1} / {slides.length}
              </span>
            </div>

            {/* Hook / Stat slide */}
            {(slide.kind === "hook" || slide.kind === "stat") && (
              <div className="text-left">
                {slide.big && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: 0.08, duration: 0.35 }}
                    className="font-display text-5xl sm:text-6xl font-bold tracking-tight leading-none mb-4"
                    style={{ color: theme.accent }}
                  >
                    {slide.big}
                  </motion.div>
                )}
                <h2 className="font-display text-2xl sm:text-3xl font-bold leading-tight text-white">
                  {slide.headline}
                </h2>
                {slide.sub && (
                  <motion.p
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.16, duration: 0.35 }}
                    className="text-sm sm:text-base text-white/80 leading-relaxed mt-3"
                  >
                    {slide.sub}
                  </motion.p>
                )}
              </div>
            )}

            {/* Bullet points slide */}
            {slide.kind === "points" && (
              <div className="text-left">
                <h2 className="font-display text-2xl sm:text-3xl font-bold leading-tight text-white mb-5">
                  {slide.headline}
                </h2>
                <div className="space-y-3">
                  {(slide.points || []).map((pt, i) => (
                    <motion.div
                      key={pt}
                      initial={{ opacity: 0, x: -16 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.1 + i * 0.18, duration: 0.35 }}
                      className="rounded-2xl bg-white/10 backdrop-blur-sm border border-white/15 px-4 py-3.5 flex items-start gap-3"
                    >
                      <span
                        className="w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 text-[#1C1917]"
                        style={{ backgroundColor: theme.accent }}
                      >
                        {i + 1}
                      </span>
                      <span className="text-sm leading-snug text-white/95 font-medium">{pt}</span>
                    </motion.div>
                  ))}
                </div>
              </div>
            )}

            {/* Interactive Quiz slide */}
            {slide.kind === "quiz" && (
              <div className="text-left pointer-events-auto">
                <h2 className="font-display text-xl sm:text-2xl font-bold leading-snug text-white mb-4">
                  {slide.question}
                </h2>
                <div className="space-y-2.5">
                  {(slide.options || []).map((opt, i) => {
                    const isPicked = picked === i;
                    const isCorrect = i === slide.answer;
                    let cls = "bg-white/10 border-white/20 hover:bg-white/15 text-white";
                    if (picked !== null) {
                      if (isCorrect) cls = "bg-emerald-500/30 border-emerald-300 text-white";
                      else if (isPicked) cls = "bg-red-500/30 border-red-300 text-white";
                      else cls = "bg-white/5 border-white/10 text-white/55";
                    }
                    return (
                      <motion.button
                        key={opt}
                        type="button"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.08 + i * 0.1 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setPicked(i);
                          elapsedRef.current = 0;
                        }}
                        className={`w-full text-left rounded-2xl border px-4 py-3 text-sm font-semibold flex items-center justify-between gap-2 transition-colors ${cls}`}
                      >
                        <span>{opt}</span>
                        {picked !== null && isCorrect && <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />}
                        {picked !== null && isPicked && !isCorrect && <XCircle className="w-4 h-4 text-red-300 shrink-0" />}
                      </motion.button>
                    );
                  })}
                </div>
                {picked !== null && slide.explain && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="mt-3 rounded-2xl bg-black/35 border border-white/15 px-4 py-3 text-xs text-white/90 leading-relaxed"
                  >
                    <b style={{ color: theme.accent }}>Explanation: </b>
                    {slide.explain}
                  </motion.div>
                )}
                {picked === null && (
                  <div className="mt-3 text-[11px] text-white/60 text-center">
                    Tap an option to check your answer
                  </div>
                )}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Subtle navigation hint */}
      <div
        className="absolute inset-x-0 z-20 pointer-events-none text-center text-[10px] font-mono-em uppercase tracking-[0.14em] text-white/40"
        style={{ bottom: "calc(env(safe-area-inset-bottom) + 84px)" }}
      >
        {muted ? "Tap sound for Hindi voice · Swipe ↑ for next" : "Hindi voice on · Tap sides for slides"}
      </div>
    </div>
  );
}
