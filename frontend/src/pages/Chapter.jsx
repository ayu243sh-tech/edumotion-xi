import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { api } from "@/lib/api";
import { markChapterProgress, markQuizDone, logVideoWatched } from "@/lib/progress";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Download, RotateCw, CheckCircle2, ArrowRight, FileText, Video, Clock, PenTool } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/useAuth";
import { fetchSharedSmartboardDocsForChapter } from "@/lib/smartboardDb";

function isPlaceholderUrl(url, kind) {
  const s = String(url || "").trim();
  if (!s) return true;
  if (s.includes("REPLACE")) return true;
  if (kind === "pdf") {
    return s.includes("YOUR_FILE_ID") || s.includes("file/file/preview");
  }
  if (kind === "video") {
    return s.includes("YOUR_VIDEO_ID");
  }
  return false;
}

function StructuredNoteView({ note }) {
  if (!note || !Array.isArray(note.blocks) || note.blocks.length === 0) return null;
  return (
    <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2 pb-4 border-b border-[#E7E5E4]">
        <div>
          <div className="text-xs uppercase tracking-[0.2em] font-mono-em text-[#7B1E1E]">Study Notes</div>
          <h2 className="font-display text-2xl font-bold mt-1 text-[#292524]">{note.title}</h2>
          {note.summary && <p className="text-sm text-[#78716C] mt-1">{note.summary}</p>}
        </div>
        {note.read_minutes && (
          <span className="inline-flex items-center gap-1 text-xs font-mono-em text-[#78716C] bg-[#FAF9F6] border border-[#E7E5E4] rounded-full px-3 py-1">
            <Clock className="w-3.5 h-3.5" /> {note.read_minutes} min read
          </span>
        )}
      </div>

      <div className="space-y-4 text-[#292524] leading-relaxed">
        {note.blocks.map((b, idx) => {
          const key = `blk-${idx}-${b.type}`;
          if (b.type === "heading") {
            return (
              <h3 key={key} className="font-display text-xl font-bold text-[#7B1E1E] pt-2">
                {b.text}
              </h3>
            );
          }
          if (b.type === "paragraph" || b.type === "text") {
            return <p key={key} className="text-[15px] text-[#44403C]">{b.text}</p>;
          }
          if (b.type === "list" && Array.isArray(b.items)) {
            return (
              <ul key={key} className="list-disc pl-5 space-y-1.5 text-[15px] text-[#44403C]">
                {b.items.map((it, i) => (
                  <li key={`${key}-${i}`}>{typeof it === "string" ? it : it?.text || ""}</li>
                ))}
              </ul>
            );
          }
          if (b.type === "callout" || b.type === "tip" || b.type === "key_point" || b.type === "definition") {
            return (
              <div key={key} className="rounded-2xl bg-[#FDE68A]/35 border border-[#F5B400]/40 p-4">
                {b.title && <div className="font-display font-semibold text-sm text-[#7B1E1E] mb-1">{b.title}</div>}
                <div className="text-sm text-[#292524]">{b.text || b.body}</div>
              </div>
            );
          }
          if (b.type === "table" && Array.isArray(b.headers) && Array.isArray(b.rows)) {
            return (
              <div key={key} className="overflow-x-auto rounded-2xl border border-[#E7E5E4]">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#FAF9F6] text-[#57534E]">
                    <tr>
                      {b.headers.map((h, i) => (
                        <th key={`${key}-h-${i}`} className="px-4 py-2.5 font-semibold border-b border-[#E7E5E4]">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((row, ri) => (
                      <tr key={`${key}-r-${ri}`} className="border-b last:border-b-0 border-[#E7E5E4]">
                        {(row || []).map((cell, ci) => (
                          <td key={`${key}-c-${ri}-${ci}`} className="px-4 py-2.5 text-[#44403C]">{cell}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }
          if (b.text) return <p key={key} className="text-[15px] text-[#44403C]">{b.text}</p>;
          return null;
        })}
      </div>
    </div>
  );
}

export default function Chapter() {
  const { chapterId } = useParams();
  const user = useAuth();
  const [chapter, setChapter] = useState(null);
  const [sharedBoards, setSharedBoards] = useState([]);
  const [flipIdx, setFlipIdx] = useState(null);
  const [quizAnswers, setQuizAnswers] = useState({});
  const [showQuizResult, setShowQuizResult] = useState(false);
  const [pdfMissing, setPdfMissing] = useState(false);
  const [timeLeft, setTimeLeft] = useState(20 * 60);
  const [chapterProgress, setChapterProgress] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    if (!user || !chapterId) {
      setSharedBoards([]);
      return;
    }
    fetchSharedSmartboardDocsForChapter(chapterId)
      .then((rows) => setSharedBoards(rows))
      .catch(() => setSharedBoards([]));
  }, [user, chapterId]);

  const refreshProgress = () => {
    try {
      const raw = localStorage.getItem("edumotion_progress_v1");
      const state = raw ? JSON.parse(raw) : {};
      setChapterProgress(state.chapters?.[chapterId]?.progress || 0);
    } catch {
      setChapterProgress(0);
    }
  };

  useEffect(() => {
    setLoading(true);
    setLoadError(false);
    api
      .get(`/catalog/chapters/${chapterId}`)
      .then((r) => setChapter(r.data))
      .catch(() => {
        setChapter(null);
        setLoadError(true);
      })
      .finally(() => setLoading(false));
    setPdfMissing(false);
    setQuizAnswers({});
    setShowQuizResult(false);
    setTimeLeft(20 * 60);
    refreshProgress();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterId]);

  useEffect(() => {
    if (showQuizResult || !chapter?.quiz?.length) return;
    if (timeLeft <= 0) { setShowQuizResult(true); return; }
    const t = setTimeout(() => setTimeLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [timeLeft, showQuizResult, chapter]);

  const mmss = `${String(Math.floor(timeLeft / 60)).padStart(2, "0")}:${String(timeLeft % 60).padStart(2, "0")}`;

  if (loading) {
    return (
      <div className="min-h-[55vh] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-[#7B1E1E] border-t-transparent animate-spin" />
      </div>
    );
  }
  if (loadError || !chapter) {
    return (
      <div className="max-w-xl mx-auto px-6 py-20 text-center">
        <h1 className="font-display text-2xl font-bold text-[#292524]">Chapter not found</h1>
        <p className="text-sm text-[#78716C] mt-2">This chapter may have been moved or is still being added.</p>
        <Link to="/" className="inline-block mt-6 bg-[#7B1E1E] text-white text-sm font-semibold rounded-full px-6 py-2.5">
          Back to Home
        </Link>
      </div>
    );
  }

  const hasValidPdf = !isPlaceholderUrl(chapter.notes_pdf, "pdf");
  const hasValidVideo = !isPlaceholderUrl(chapter.video_url, "video");
  const hasStructuredNote = Boolean(chapter.structured_note?.blocks?.length);
  const pdfUrl = hasValidPdf ? chapter.notes_pdf : "";
  const isDriveLink = pdfUrl.includes("drive.google.com");
  const backLink = `/class/${chapter.class_id}?subject=${encodeURIComponent(chapter.subject_id)}`;
  const backLabel = `${chapter.class_id.replace("-", " ").replace(/\b\w/g, (c) => c.toUpperCase())} · ${chapter.subject_id.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}`;

  const openOrDownloadPdf = () => {
    if (!pdfUrl) {
      toast.info(hasStructuredNote ? "Scroll down in the Notes tab to read the full chapter notes." : "PDF notes for this chapter are coming soon.");
      return;
    }
    if (isDriveLink) {
      window.open(pdfUrl.replace("/preview", "/view"), "_blank", "noopener");
      toast.success("Opening notes…");
      return;
    }
    const a = document.createElement("a");
    a.href = pdfUrl;
    a.download = `${chapter.name}.pdf`;
    a.target = "_blank";
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast.success("Downloading notes…");
  };

  const markComplete = () => {
    markChapterProgress(chapterId, 100, { name: chapter.name });
    refreshProgress();
    toast.success("Marked complete!");
  };

  const submitQuiz = () => {
    setShowQuizResult(true);
    markQuizDone(chapterId, score, { name: chapter.name });
    toast.success("Quiz submitted!");
  };

  const handleVideoOpen = () => {
    if (hasValidVideo) logVideoWatched(chapterId, { name: chapter.name });
  };

  const score = chapter.quiz?.reduce((acc, q, i) => acc + (quizAnswers[i] === q.answer ? 1 : 0), 0) || 0;

  return (
    <div className="max-w-7xl mx-auto px-6 py-10" data-testid="chapter-page">
      <Link to={backLink} className="inline-flex items-center gap-1.5 text-sm text-[#78716C] hover:text-[#7B1E1E]">
        ← Back to {backLabel}
      </Link>
      <div className="mt-4 grid md:grid-cols-12 gap-8">
        <div className="md:col-span-8">
          <div className="text-xs uppercase tracking-[0.2em] font-mono-em text-[#78716C]">{backLabel}</div>
          <h1 className="font-display text-3xl sm:text-4xl md:text-5xl font-bold mt-2">{chapter.name}</h1>
          <div className="flex flex-wrap items-center gap-3 mt-3">
            <Badge variant="outline" className="font-mono-em text-[10px]">{chapter.difficulty}</Badge>
            <span className="text-sm text-[#78716C]">{chapter.duration}</span>
          </div>

          <Tabs defaultValue="overview" className="mt-8" onValueChange={(v) => v === "video" && handleVideoOpen()} data-testid="chapter-tabs">
            <TabsList className="bg-[#F5F5F4] p-1 rounded-full overflow-x-auto max-w-full flex-nowrap h-auto" style={{ scrollbarWidth: "none" }}>
              <TabsTrigger value="overview" className="rounded-full shrink-0 data-[state=active]:bg-[#7B1E1E] data-[state=active]:text-white" data-testid="tab-overview">Overview</TabsTrigger>
              <TabsTrigger value="notes" className="rounded-full shrink-0 data-[state=active]:bg-[#7B1E1E] data-[state=active]:text-white" data-testid="tab-notes">Notes</TabsTrigger>
              <TabsTrigger value="video" className="rounded-full shrink-0 data-[state=active]:bg-[#7B1E1E] data-[state=active]:text-white" data-testid="tab-video">Video</TabsTrigger>
              <TabsTrigger value="flashcards" className="rounded-full shrink-0 data-[state=active]:bg-[#7B1E1E] data-[state=active]:text-white" data-testid="tab-flashcards">Flashcards</TabsTrigger>
              <TabsTrigger value="pyqs" className="rounded-full shrink-0 data-[state=active]:bg-[#7B1E1E] data-[state=active]:text-white" data-testid="tab-pyqs">PYQs</TabsTrigger>
              <TabsTrigger value="quiz" className="rounded-full shrink-0 data-[state=active]:bg-[#7B1E1E] data-[state=active]:text-white" data-testid="tab-quiz">Quiz</TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="mt-6">
              <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-6">
                <div className="text-xs uppercase tracking-[0.2em] font-mono-em text-[#78716C] mb-2">Chapter overview</div>
                <p className="text-lg leading-relaxed">{chapter.overview}</p>
                <div className="mt-6 flex flex-wrap gap-3">
                  {hasValidPdf && (
                    <Button onClick={openOrDownloadPdf} data-testid="download-pdf-button" className="bg-[#7B1E1E] hover:bg-[#631818] text-white rounded-full px-6">
                      <Download className="w-4 h-4 mr-2" /> {isDriveLink ? "Open PDF Notes" : "Download PDF"}
                    </Button>
                  )}
                  <Button onClick={markComplete} variant="outline" className="rounded-full px-6 border-[#E7E5E4]">
                    <CheckCircle2 className="w-4 h-4 mr-2" /> Mark complete
                  </Button>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="notes" className="mt-6 space-y-5">
              {sharedBoards.length > 0 && (
                <div className="bg-[#FDF2F2] rounded-[20px] border border-[#7B1E1E]/20 p-5 space-y-3" data-testid="chapter-shared-boards">
                  <div className="flex items-center gap-2 text-xs uppercase tracking-[0.18em] font-mono-em text-[#7B1E1E]">
                    <PenTool className="w-3.5 h-3.5" /> Teacher Annotated Board Notes
                  </div>
                  <div className="space-y-2.5">
                    {sharedBoards.map((b) => (
                      <Link
                        key={b.id}
                        to={`/board/${b.id}`}
                        className="flex items-center justify-between gap-3 bg-white rounded-xl border border-[#E7E5E4] hover:border-[#7B1E1E] px-4 py-3 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="font-display font-bold text-sm text-[#292524] truncate">{b.title}</div>
                          <div className="text-xs text-[#78716C] mt-0.5">
                            By {b.ownerTeacherName || "Teacher"} · {b.pageCount || 1} page{(b.pageCount || 1) === 1 ? "" : "s"} · Read-only PDF
                          </div>
                        </div>
                        <span className="shrink-0 text-xs font-semibold text-[#7B1E1E] inline-flex items-center gap-1">
                          View <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {hasStructuredNote && <StructuredNoteView note={chapter.structured_note} />}

              {hasValidPdf && !pdfMissing ? (
                <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs uppercase tracking-[0.2em] font-mono-em text-[#78716C]">PDF Notes</div>
                    <Button onClick={openOrDownloadPdf} className="bg-[#F5B400] hover:bg-[#D99E00] text-[#292524] rounded-full">
                      <Download className="w-4 h-4 mr-2" /> {isDriveLink ? "Open full PDF" : "Download PDF"}
                    </Button>
                  </div>
                  <iframe
                    src={pdfUrl}
                    title="Notes"
                    className="w-full aspect-[4/3] rounded-2xl border border-[#E7E5E4]"
                    data-testid="chapter-pdf-viewer"
                    onError={() => setPdfMissing(true)}
                  />
                </div>
              ) : !hasStructuredNote ? (
                <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-10 text-center">
                  <div className="w-12 h-12 rounded-2xl bg-[#FDE68A] text-[#7B1E1E] flex items-center justify-center mx-auto mb-3">
                    <FileText className="w-6 h-6" />
                  </div>
                  <div className="font-display font-bold text-lg text-[#292524]">Notes coming soon</div>
                  <p className="text-sm text-[#78716C] mt-1 max-w-sm mx-auto">
                    We are preparing clean PDF notes for this chapter. Try Flashcards, PYQs, or the Quiz in the meantime.
                  </p>
                </div>
              ) : null}
            </TabsContent>

            <TabsContent value="video" className="mt-6">
              {hasValidVideo ? (
                <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-3 overflow-hidden">
                  <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black">
                    <iframe
                      src={chapter.video_url}
                      title={chapter.name}
                      className="w-full h-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      data-testid="chapter-video-iframe"
                    />
                  </div>
                </div>
              ) : (
                <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-10 text-center">
                  <div className="w-12 h-12 rounded-2xl bg-[#FDE68A] text-[#7B1E1E] flex items-center justify-center mx-auto mb-3">
                    <Video className="w-6 h-6" />
                  </div>
                  <div className="font-display font-bold text-lg text-[#292524]">Video lecture coming soon</div>
                  <p className="text-sm text-[#78716C] mt-1 max-w-sm mx-auto">
                    Our teacher is recording this lecture. Check back soon or explore available lectures in Video Lectures.
                  </p>
                  <Link to="/videos" className="inline-block mt-4 text-sm font-semibold text-[#7B1E1E] hover:underline">
                    Browse Video Lectures →
                  </Link>
                </div>
              )}
            </TabsContent>

            <TabsContent value="flashcards" className="mt-6">
              {chapter.flashcards.length === 0 ? (
                <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-6 text-[#78716C]">Flashcards coming soon.</div>
              ) : (
                <div className="grid sm:grid-cols-2 gap-4">
                  {chapter.flashcards.map((f, i) => (
                    <button key={`fc-${f.front}`} onClick={() => setFlipIdx(flipIdx === i ? null : i)} data-testid={`flashcard-${i}`} className="text-left bg-white rounded-[20px] border border-[#E7E5E4] p-6 min-h-[160px] hover:border-[#7B1E1E] transition-colors">
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-xs font-mono-em uppercase tracking-[0.15em] text-[#78716C]">{flipIdx === i ? "Answer" : "Question"}</span>
                        <RotateCw className="w-4 h-4 text-[#78716C]" />
                      </div>
                      <div className="font-display text-lg">{flipIdx === i ? f.back : f.front}</div>
                    </button>
                  ))}
                </div>
              )}
            </TabsContent>

            <TabsContent value="pyqs" className="mt-6">
              <div className="bg-white rounded-[20px] border border-[#E7E5E4] divide-y">
                {chapter.pyqs.length === 0 && <div className="p-6 text-[#78716C]">PYQs coming soon.</div>}
                {chapter.pyqs.map((p) => (
                  <div key={`${p.year}-${p.q.slice(0,20)}`} className="p-5 flex gap-4">
                    <div className="w-12 h-12 rounded-xl bg-[#FDE68A] flex items-center justify-center font-mono-em text-sm text-[#7B1E1E] shrink-0">{p.year}</div>
                    <div className="flex-1 text-[#292524]">{p.q}</div>
                  </div>
                ))}
              </div>
            </TabsContent>

            <TabsContent value="quiz" className="mt-6">
              <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-6 space-y-6" data-testid="chapter-quiz">
                {chapter.quiz.length === 0 ? (
                  <div className="text-[#78716C]">Quiz coming soon.</div>
                ) : (
                  <>
                    <div className="flex items-center justify-between bg-[#7B1E1E] text-white rounded-2xl px-5 py-3">
                      <div className="text-xs uppercase font-mono-em tracking-[0.2em] text-[#F5B400]">MCQ · {chapter.quiz.length} questions</div>
                      <div className="font-display text-xl font-bold tabular-nums" data-testid="quiz-timer">⏱ {mmss}</div>
                    </div>
                    {chapter.quiz.map((q, i) => (
                      <div key={`q-${q.q}`}>
                        <div className="font-display font-semibold mb-3">{i + 1}. {q.q}</div>
                        <div className="grid sm:grid-cols-2 gap-2">
                          {q.options.map((opt, k) => {
                            const answered = quizAnswers[i] !== undefined;
                            const selected = quizAnswers[i] === k;
                            const correct = answered && q.answer === k;
                            const wrong = answered && selected && q.answer !== k;
                            return (
                              <button key={`${q.q}-opt-${opt}`} onClick={() => !answered && !showQuizResult && setQuizAnswers((p) => ({ ...p, [i]: k }))} data-testid={`quiz-${i}-opt-${k}`} className={`text-left px-4 py-3 rounded-xl border transition-colors ${correct ? "bg-emerald-100 border-emerald-500 text-emerald-900" : wrong ? "bg-red-100 border-red-500 text-red-900" : "border-[#E7E5E4] hover:border-[#7B1E1E]"}`}>
                                <span className="font-mono-em text-xs text-[#78716C] mr-2">{String.fromCharCode(65 + k)}.</span>
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                    {!showQuizResult ? (
                      <Button onClick={submitQuiz} data-testid="quiz-submit-button" className="bg-[#7B1E1E] hover:bg-[#631818] text-white rounded-full px-6">Submit quiz <ArrowRight className="w-4 h-4 ml-2" /></Button>
                    ) : (
                      <div className="bg-[#FDE68A]/40 rounded-2xl p-5">
                        <div className="text-xs uppercase font-mono-em tracking-[0.2em] text-[#78716C]">Result</div>
                        <div className="font-display text-3xl font-bold mt-1">You scored {score}/{chapter.quiz.length}</div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </TabsContent>
          </Tabs>
        </div>

        {/* Side panel */}
        <aside className="md:col-span-4 space-y-5">
          <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-6 bento-shadow">
            <div className="text-xs uppercase tracking-[0.2em] font-mono-em text-[#78716C]">Your progress</div>
            <Progress value={chapterProgress} className="h-1.5 mt-3" />
            <div className="text-sm text-[#78716C] mt-2">{chapterProgress}% complete</div>
          </div>
          <div className="bg-[#7B1E1E] rounded-[20px] p-6 text-white">
            <div className="text-xs uppercase tracking-[0.2em] font-mono-em text-[#F5B400]">AI Doubt</div>
            <div className="font-display text-xl font-bold mt-2 leading-tight">Stuck on something? Ask Edumotion AI.</div>
            <p className="text-white/80 text-sm mt-3">Get step-by-step explanations, instantly.</p>
            <p className="text-white/60 text-xs mt-3 font-mono-em">Tap the floating button below ↘</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
