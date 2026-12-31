import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  Eye,
  FileText,
  Loader2,
  Pencil,
  Plus,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  OPTION_LETTERS,
  SECTION_META,
  SECTION_ORDER,
  computePaperTotals,
  deleteBatchTestAttempt,
  deleteBatchTestPaper,
  duplicateBatchTestPaper,
  emptySections,
  fetchAttemptsForTest,
  fetchBatchTestsForTeacher,
  fetchTestAnswerKey,
  formatShortDate,
  gradeBatchTestAttempt,
  makeQuestion,
  parseSections,
  safeJsonParse,
  saveBatchTestPaper,
  toggleBatchTestStatus,
} from "@/lib/batchTestsDb";
import { isValidDoubtImageId } from "@/lib/doubtThreadDb";
import { AuthDoubtImage } from "@/components/DoubtThread";
import { getPyqPapersForBatch } from "@/data/class12PyqPapers";

const CARD = "bg-white rounded-[20px] border border-[#E7E5E4]";
const INPUT =
  "w-full h-10 px-3.5 rounded-xl border border-[#E7E5E4] bg-white text-sm text-[#1C1917] outline-none focus:border-[#7B1E1E] transition-colors";
const TEXTAREA =
  "w-full px-3.5 py-2.5 rounded-xl border border-[#E7E5E4] bg-white text-sm text-[#1C1917] outline-none focus:border-[#7B1E1E] transition-colors resize-y";
const BTN_PRIMARY =
  "inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-full bg-[#7B1E1E] hover:bg-[#611717] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors";
const BTN_OUTLINE =
  "inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-full border border-[#E7E5E4] bg-white hover:border-[#7B1E1E] text-[#44403C] hover:text-[#7B1E1E] text-xs font-semibold whitespace-nowrap transition-colors";

const DEFAULT_INSTRUCTIONS =
  "1. All questions are compulsory unless an internal choice (OR) is provided.\n2. Section A consists of Multiple Choice Questions (MCQs).\n3. Section B contains Very Short Answer questions.\n4. Section C contains Short Answer questions.\n5. Section D contains Long Answer questions. You may type your answer or attach a clear photo of your handwritten sheet.";

export default function TeacherTestPapersPanel({
  batchId,
  batchName,
  user,
  teacherName = "Teacher",
  subjectChoices = [],
}) {
  const [view, setView] = useState("list"); // "list" | "editor" | "submissions"
  const [papers, setPapers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState("");
  const [importingPyq, setImportingPyq] = useState(false);

  // Editor state
  const [editingPaper, setEditingPaper] = useState(null);
  const [activeSec, setActiveSec] = useState("A");
  const [formMeta, setFormMeta] = useState({
    title: "",
    subject: subjectChoices[0] || "General",
    chapterName: "",
    durationMin: 60,
    dueDate: "",
    instructions: DEFAULT_INSTRUCTIONS,
  });
  const [sections, setSections] = useState(emptySections());
  const [mcqAnswers, setMcqAnswers] = useState({});
  const [modelAnswers, setModelAnswers] = useState({});
  const [saving, setSaving] = useState(false);

  // Submissions & Grading Desk state
  const [gradingPaper, setGradingPaper] = useState(null);
  const [gradingKey, setGradingKey] = useState({ mcqAnswers: {}, modelAnswers: {} });
  const [attempts, setAttempts] = useState([]);
  const [loadingAttempts, setLoadingAttempts] = useState(false);
  const [selectedAttempt, setSelectedAttempt] = useState(null);
  const [gradeMarks, setGradeMarks] = useState({});
  const [gradeRemarks, setGradeRemarks] = useState({});
  const [teacherNote, setTeacherNote] = useState("");
  const [savingGrade, setSavingGrade] = useState(false);
  const [confirmResetAttemptId, setConfirmResetAttemptId] = useState("");
  const [zoomImg, setZoomImg] = useState(null);

  const loadPapers = useCallback(async () => {
    if (!batchId) return;
    setLoading(true);
    try {
      const list = await fetchBatchTestsForTeacher(batchId);
      setPapers(list);
    } catch {
      toast.error("Could not load test papers for this batch.");
    } finally {
      setLoading(false);
    }
  }, [batchId]);

  useEffect(() => {
    setView("list");
    setEditingPaper(null);
    setGradingPaper(null);
    setSelectedAttempt(null);
    loadPapers();
  }, [batchId, loadPapers]);

  const totals = useMemo(() => computePaperTotals(sections), [sections]);

  const availablePyqPapers = useMemo(() => {
    const pyqList = getPyqPapersForBatch(batchId);
    if (pyqList.length === 0) return [];
    const existingTitles = new Set(
      papers.map((p) => String(p.title || "").trim().toLowerCase())
    );
    return pyqList.filter(
      (p) => !existingTitles.has(String(p.title || "").trim().toLowerCase())
    );
  }, [batchId, papers]);

  const handleImportPyqBank = async () => {
    if (!user || availablePyqPapers.length === 0 || importingPyq) return;
    setImportingPyq(true);
    let imported = 0;
    try {
      for (const p of availablePyqPapers) {
        await saveBatchTestPaper(user, {
          batchId,
          batchName: batchName || batchId,
          subject: p.subject,
          chapterName: p.chapterName || "",
          title: p.title,
          instructions: p.instructions || DEFAULT_INSTRUCTIONS,
          durationMin: p.durationMin || 90,
          dueDate: "",
          status: "published",
          sections: p.sections,
          mcqAnswers: p.answerKey?.mcqAnswers || {},
          modelAnswers: p.answerKey?.modelAnswers || {},
          createdByName: teacherName,
        });
        imported += 1;
      }
      toast.success(
        `Loaded ${imported} Class 12 PYQ paper${imported === 1 ? "" : "s"} into ${batchName || batchId}!`
      );
      await loadPapers();
    } catch (err) {
      toast.error(err?.message || "Could not load PYQ papers.");
      if (imported > 0) await loadPapers();
    } finally {
      setImportingPyq(false);
    }
  };

  // ---------- Open Create / Edit ----------
  const openNewPaper = () => {
    setEditingPaper(null);
    setFormMeta({
      title: "",
      subject: subjectChoices[0] || "General",
      chapterName: "",
      durationMin: 60,
      dueDate: "",
      instructions: DEFAULT_INSTRUCTIONS,
    });
    const init = emptySections();
    init.sectionA = [makeQuestion("A")];
    setSections(init);
    setMcqAnswers({});
    setModelAnswers({});
    setActiveSec("A");
    setView("editor");
  };

  const openEditPaper = async (paper) => {
    try {
      const key = await fetchTestAnswerKey(paper.id);
      setEditingPaper(paper);
      setFormMeta({
        title: paper.title || "",
        subject: paper.subject || subjectChoices[0] || "General",
        chapterName: paper.chapterName || "",
        durationMin: paper.durationMin ?? 60,
        dueDate: paper.dueDate || "",
        instructions: paper.instructions || DEFAULT_INSTRUCTIONS,
      });
      setSections(parseSections(paper));
      setMcqAnswers(key.mcqAnswers || {});
      setModelAnswers(key.modelAnswers || {});
      setActiveSec("A");
      setView("editor");
    } catch {
      toast.error("Could not open paper answer key.");
    }
  };

  // ---------- Question Editing Handlers ----------
  const addQuestion = (secLetter) => {
    const key = SECTION_META[secLetter].key;
    setSections((prev) => {
      if ((prev[key] || []).length >= 40) {
        toast.error("Maximum 40 questions per section.");
        return prev;
      }
      return { ...prev, [key]: [...(prev[key] || []), makeQuestion(secLetter)] };
    });
  };

  const updateQuestion = (secLetter, qId, patch) => {
    const key = SECTION_META[secLetter].key;
    setSections((prev) => ({
      ...prev,
      [key]: prev[key].map((q) => (q.id === qId ? { ...q, ...patch } : q)),
    }));
  };

  const updateOption = (qId, optIdx, value) => {
    setSections((prev) => ({
      ...prev,
      sectionA: prev.sectionA.map((q) => {
        if (q.id !== qId) return q;
        const nextOpts = [...(q.options || ["", "", "", ""])];
        nextOpts[optIdx] = value;
        return { ...q, options: nextOpts };
      }),
    }));
  };

  const moveQuestion = (secLetter, idx, dir) => {
    const key = SECTION_META[secLetter].key;
    setSections((prev) => {
      const list = [...prev[key]];
      const target = idx + dir;
      if (target < 0 || target >= list.length) return prev;
      [list[idx], list[target]] = [list[target], list[idx]];
      return { ...prev, [key]: list };
    });
  };

  const removeQuestion = (secLetter, qId) => {
    const key = SECTION_META[secLetter].key;
    setSections((prev) => ({
      ...prev,
      [key]: prev[key].filter((q) => q.id !== qId),
    }));
    setMcqAnswers((prev) => {
      const next = { ...prev };
      delete next[qId];
      return next;
    });
    setModelAnswers((prev) => {
      const next = { ...prev };
      delete next[qId];
      return next;
    });
  };

  const handleSavePaper = async (targetStatus) => {
    if (!formMeta.title.trim()) {
      toast.error("Please enter a paper title.");
      return;
    }
    if (totals.totalQuestions === 0) {
      toast.error("Add at least one question before saving.");
      return;
    }
    if (targetStatus === "published") {
      for (const letter of SECTION_ORDER) {
        const list = sections[SECTION_META[letter].key] || [];
        for (let i = 0; i < list.length; i += 1) {
          const q = list[i];
          if (!q.text.trim()) {
            setActiveSec(letter);
            toast.error(`Section ${letter}, Q${i + 1} is missing question text.`);
            return;
          }
          if (letter === "A") {
            const filled = (q.options || []).every((o) => String(o || "").trim().length > 0);
            if (!filled) {
              setActiveSec("A");
              toast.error(`Section A, Q${i + 1} needs all 4 options (A–D).`);
              return;
            }
            const ans = mcqAnswers[q.id];
            if (ans !== 0 && ans !== 1 && ans !== 2 && ans !== 3) {
              setActiveSec("A");
              toast.error(`Select the correct option for Section A, Q${i + 1}.`);
              return;
            }
          }
        }
      }
    }

    setSaving(true);
    try {
      await saveBatchTestPaper(user, {
        id: editingPaper?.id,
        batchId,
        batchName: batchName || batchId,
        subject: formMeta.subject.trim() || "General",
        chapterName: formMeta.chapterName.trim(),
        title: formMeta.title.trim(),
        instructions: formMeta.instructions,
        durationMin: formMeta.durationMin,
        dueDate: formMeta.dueDate,
        status: targetStatus,
        sections,
        mcqAnswers,
        modelAnswers,
        createdByName: teacherName,
        existingVersion: editingPaper?.questionVersion || 0,
        existingCreatedByUid: editingPaper?.createdByUid || "",
        existingCreatedByName: editingPaper?.createdByName || "",
      });
      toast.success(
        targetStatus === "published"
          ? "Test paper published to your batch!"
          : "Draft saved cleanly."
      );
      setView("list");
      setEditingPaper(null);
      await loadPapers();
    } catch (err) {
      toast.error(err?.message || "Could not save this test paper.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (paper) => {
    const next = paper.status === "published" ? "draft" : "published";
    try {
      await toggleBatchTestStatus(paper.id, next);
      toast.success(next === "published" ? "Paper published!" : "Moved back to Draft.");
      await loadPapers();
    } catch {
      toast.error("Could not update paper status.");
    }
  };

  const handleDuplicate = async (paper) => {
    try {
      const key = await fetchTestAnswerKey(paper.id);
      await duplicateBatchTestPaper(user, paper, key, teacherName);
      toast.success("Duplicated as a new draft paper.");
      await loadPapers();
    } catch {
      toast.error("Could not duplicate paper.");
    }
  };

  const handleDelete = async (testId) => {
    try {
      await deleteBatchTestPaper(testId);
      setConfirmDeleteId("");
      toast.success("Test paper deleted.");
      await loadPapers();
    } catch {
      toast.error("Could not delete test paper.");
    }
  };

  // ---------- Submissions & Grading Desk ----------
  const openSubmissions = async (paper) => {
    setGradingPaper(paper);
    setSelectedAttempt(null);
    setLoadingAttempts(true);
    setView("submissions");
    try {
      const [key, list] = await Promise.all([
        fetchTestAnswerKey(paper.id),
        fetchAttemptsForTest(paper.id, batchId),
      ]);
      setGradingKey(key);
      setAttempts(list);
    } catch {
      toast.error("Could not load student submissions.");
    } finally {
      setLoadingAttempts(false);
    }
  };

  const selectAttemptForGrading = (att) => {
    setSelectedAttempt(att);
    setGradeMarks(safeJsonParse(att.questionMarksJson, {}));
    setGradeRemarks(safeJsonParse(att.questionRemarksJson, {}));
    setTeacherNote(att.teacherNote || "");
  };

  const gradingSections = useMemo(
    () => (gradingPaper ? parseSections(gradingPaper) : emptySections()),
    [gradingPaper]
  );

  const gradingTotals = useMemo(
    () => computePaperTotals(gradingSections),
    [gradingSections]
  );

  const autoCheckSectionA = () => {
    if (!selectedAttempt || !gradingPaper) return;
    const answers = safeJsonParse(selectedAttempt.answersJson, {});
    const nextMarks = { ...gradeMarks };
    let secAScore = 0;
    let checkedCount = 0;
    for (const q of gradingSections.sectionA) {
      const correctIdx = gradingKey.mcqAnswers?.[q.id];
      if (correctIdx === 0 || correctIdx === 1 || correctIdx === 2 || correctIdx === 3) {
        const picked = answers[q.id];
        const pts = picked === correctIdx ? Number(q.marks) || 1 : 0;
        nextMarks[q.id] = pts;
        secAScore += pts;
        checkedCount += 1;
      }
    }
    setGradeMarks(nextMarks);
    toast.success(`Auto-checked ${checkedCount} MCQ${checkedCount === 1 ? "" : "s"} (${secAScore} marks).`);
  };

  const liveSectionScores = useMemo(() => {
    const scores = { A: 0, B: 0, C: 0, D: 0 };
    let total = 0;
    for (const letter of SECTION_ORDER) {
      const list = gradingSections[SECTION_META[letter].key] || [];
      let sum = 0;
      for (const q of list) {
        const raw = Number(gradeMarks[q.id]);
        if (Number.isFinite(raw)) {
          sum += Math.max(0, Math.min(Number(q.marks) || 0, raw));
        }
      }
      scores[letter] = Math.round(sum * 100) / 100;
      total += sum;
    }
    return { scores, total: Math.round(total * 100) / 100 };
  }, [gradingSections, gradeMarks]);

  const handleSaveGrade = async () => {
    if (!selectedAttempt || !gradingPaper) return;
    setSavingGrade(true);
    try {
      const cleanMarks = {};
      for (const letter of SECTION_ORDER) {
        for (const q of gradingSections[SECTION_META[letter].key] || []) {
          const val = Number(gradeMarks[q.id]);
          cleanMarks[q.id] = Number.isFinite(val)
            ? Math.max(0, Math.min(Number(q.marks) || 0, Math.round(val * 100) / 100))
            : 0;
        }
      }
      await gradeBatchTestAttempt(selectedAttempt.id, {
        sectionScores: liveSectionScores.scores,
        questionMarks: cleanMarks,
        questionRemarks: gradeRemarks,
        revealedMcqAnswers: gradingKey.mcqAnswers || {},
        totalScore: liveSectionScores.total,
        maxMarks: gradingTotals.totalMarks || gradingPaper.totalMarks || 0,
        teacherNote,
        gradedBy: teacherName,
      });
      toast.success(`Result released (${liveSectionScores.total} / ${gradingTotals.totalMarks} Marks).`);
      const refreshed = await fetchAttemptsForTest(gradingPaper.id, batchId);
      setAttempts(refreshed);
      const updated = refreshed.find((a) => a.id === selectedAttempt.id);
      if (updated) setSelectedAttempt(updated);
    } catch {
      toast.error("Could not save grade.");
    } finally {
      setSavingGrade(false);
    }
  };

  const handleResetAttempt = async (attemptId) => {
    try {
      await deleteBatchTestAttempt(attemptId);
      setConfirmResetAttemptId("");
      setSelectedAttempt(null);
      toast.success("Submission reset — student can re-attempt.");
      const refreshed = await fetchAttemptsForTest(gradingPaper.id, batchId);
      setAttempts(refreshed);
    } catch {
      toast.error("Could not reset submission.");
    }
  };

  // ==================== VIEW: EDITOR ====================
  if (view === "editor") {
    const activeMeta = SECTION_META[activeSec];
    const activeQuestions = sections[activeMeta.key] || [];

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setView("list")}
            className={BTN_OUTLINE}
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Papers
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSavePaper("draft")}
              className={BTN_OUTLINE}
            >
              {saving ? "Saving…" : "Save Draft"}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSavePaper("published")}
              className={BTN_PRIMARY}
            >
              <Send className="w-3.5 h-3.5" />
              {editingPaper?.status === "published" ? "Update Live Paper" : "Publish Paper"}
            </button>
          </div>
        </div>

        {editingPaper?.status === "published" && (
          <div className="rounded-xl border border-[#F5D08A] bg-[#FEF9EC] px-4 py-3 text-xs text-[#92400E]">
            This paper is currently live for enrolled students. Editing questions updates the paper safely while keeping existing submitted answers matched by question ID.
          </div>
        )}

        {/* Paper Metadata */}
        <div className={`${CARD} p-5 sm:p-6 space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display font-bold text-lg text-[#1C1917]">
              {editingPaper ? "Edit Test Paper" : "Create Board-Style Test Paper"}
            </h3>
            <div className="font-mono-em text-xs text-[#78716C] tabular-nums">
              Sec A: {totals.marksBySection.A} · B: {totals.marksBySection.B} · C: {totals.marksBySection.C} · D: {totals.marksBySection.D} ·{" "}
              <b className="text-[#7B1E1E]">Total: {totals.totalMarks} Marks</b>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="sm:col-span-2">
              <label className="text-xs font-medium text-[#57534E] block mb-1">Paper Title</label>
              <input
                className={INPUT}
                maxLength={180}
                placeholder="e.g. Unit Test 1 — Bricks, Beads and Bones"
                value={formMeta.title}
                onChange={(e) => setFormMeta((p) => ({ ...p, title: e.target.value }))}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-[#57534E] block mb-1">Subject</label>
              <input
                className={INPUT}
                list="tp-subject-list"
                maxLength={80}
                value={formMeta.subject}
                onChange={(e) => setFormMeta((p) => ({ ...p, subject: e.target.value }))}
              />
              <datalist id="tp-subject-list">
                {(subjectChoices.length > 0 ? subjectChoices : ["General"]).map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="text-xs font-medium text-[#57534E] block mb-1">Duration (minutes, 0 = untimed)</label>
              <input
                type="number"
                min={0}
                max={300}
                className={`${INPUT} tabular-nums`}
                value={formMeta.durationMin}
                onChange={(e) => setFormMeta((p) => ({ ...p, durationMin: e.target.value }))}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-medium text-[#57534E] block mb-1">Chapter / Topic (optional)</label>
              <input
                className={INPUT}
                maxLength={160}
                placeholder="e.g. Chapter 1 & Chapter 2"
                value={formMeta.chapterName}
                onChange={(e) => setFormMeta((p) => ({ ...p, chapterName: e.target.value }))}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-[#57534E] block mb-1">Due Date (optional)</label>
              <input
                type="date"
                className={INPUT}
                value={formMeta.dueDate}
                onChange={(e) => setFormMeta((p) => ({ ...p, dueDate: e.target.value }))}
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-[#57534E] block mb-1">General Instructions</label>
            <textarea
              rows={3}
              maxLength={2500}
              className={TEXTAREA}
              value={formMeta.instructions}
              onChange={(e) => setFormMeta((p) => ({ ...p, instructions: e.target.value }))}
            />
          </div>
        </div>

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-1.5 bg-[#F5F5F4] p-1 rounded-xl border border-[#E7E5E4]">
          {SECTION_ORDER.map((letter) => {
            const meta = SECTION_META[letter];
            const active = activeSec === letter;
            return (
              <button
                key={letter}
                type="button"
                onClick={() => setActiveSec(letter)}
                className={`flex-1 min-w-[130px] px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? "bg-[#7B1E1E] text-white shadow-xs"
                    : "text-[#44403C] hover:bg-white"
                }`}
              >
                {meta.label}: {meta.shortTitle} ({totals.counts[letter]})
              </button>
            );
          })}
        </div>

        {/* Active Section Questions */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-display font-bold text-base text-[#1C1917]">
                {activeMeta.label} — {activeMeta.title}
              </h4>
              <p className="text-xs text-[#78716C] tabular-nums">
                {activeQuestions.length} question{activeQuestions.length === 1 ? "" : "s"} · {totals.marksBySection[activeSec]} marks total
              </p>
            </div>
            <button
              type="button"
              onClick={() => addQuestion(activeSec)}
              className={BTN_PRIMARY}
            >
              <Plus className="w-4 h-4" /> Add {activeMeta.shortTitle} Question
            </button>
          </div>

          {activeQuestions.length === 0 ? (
            <div className={`${CARD} p-10 text-center space-y-2`}>
              <p className="text-sm text-[#78716C]">No questions in {activeMeta.label} yet.</p>
              <button type="button" onClick={() => addQuestion(activeSec)} className={BTN_OUTLINE}>
                <Plus className="w-3.5 h-3.5" /> Add first question
              </button>
            </div>
          ) : (
            activeQuestions.map((q, idx) => (
              <div key={q.id} className={`${CARD} p-5 space-y-3.5`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-display font-bold text-sm text-[#7B1E1E] tabular-nums">
                    {activeMeta.label} · Q{idx + 1}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="text-xs text-[#57534E] inline-flex items-center gap-1.5">
                      Marks
                      <input
                        type="number"
                        step="0.5"
                        min="0.5"
                        max="20"
                        value={q.marks}
                        onChange={(e) => updateQuestion(activeSec, q.id, { marks: e.target.value })}
                        className="w-16 h-8 px-2 rounded-lg border border-[#E7E5E4] text-xs font-mono-em tabular-nums text-center outline-none focus:border-[#7B1E1E]"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveQuestion(activeSec, idx, -1)}
                      title="Move up"
                      className="w-8 h-8 rounded-lg border border-[#E7E5E4] bg-[#FAF9F6] disabled:opacity-35 flex items-center justify-center text-[#57534E]"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === activeQuestions.length - 1}
                      onClick={() => moveQuestion(activeSec, idx, 1)}
                      title="Move down"
                      className="w-8 h-8 rounded-lg border border-[#E7E5E4] bg-[#FAF9F6] disabled:opacity-35 flex items-center justify-center text-[#57534E]"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeQuestion(activeSec, q.id)}
                      title="Delete question"
                      className="w-8 h-8 rounded-lg border border-[#E7E5E4] bg-[#FAF9F6] hover:border-[#B91C1C] hover:text-[#B91C1C] flex items-center justify-center text-[#57534E]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <textarea
                  rows={2}
                  maxLength={2000}
                  placeholder={`Type question ${idx + 1} here…`}
                  className={TEXTAREA}
                  value={q.text}
                  onChange={(e) => updateQuestion(activeSec, q.id, { text: e.target.value })}
                />

                {activeMeta.isMcq ? (
                  <div className="space-y-2">
                    <div className="text-xs text-[#78716C]">
                      Options (click letter button to mark the <b>correct answer</b> — kept private from students until graded)
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2.5">
                      {OPTION_LETTERS.map((optLetter, optIdx) => {
                        const isCorrect = mcqAnswers[q.id] === optIdx;
                        return (
                          <div key={optLetter} className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setMcqAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                              title={`Mark ${optLetter} as correct`}
                              className={`w-9 h-9 rounded-lg border text-xs font-bold shrink-0 transition-colors flex items-center justify-center ${
                                isCorrect
                                  ? "bg-[#0F766E] border-[#0F766E] text-white"
                                  : "bg-[#FAF9F6] border-[#E7E5E4] text-[#44403C] hover:border-[#7B1E1E]"
                              }`}
                            >
                              {isCorrect ? <Check className="w-4 h-4" /> : optLetter}
                            </button>
                            <input
                              className={INPUT}
                              maxLength={400}
                              placeholder={`Option ${optLetter}`}
                              value={q.options?.[optIdx] || ""}
                              onChange={(e) => updateOption(q.id, optIdx, e.target.value)}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-[#78716C] block mb-1">Word limit hint (optional)</label>
                      <input
                        className={INPUT}
                        maxLength={80}
                        placeholder={activeMeta.defaultWordHint}
                        value={q.wordHint}
                        onChange={(e) => updateQuestion(activeSec, q.id, { wordHint: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="text-xs text-[#78716C] block mb-1">OR internal choice (optional alternate question)</label>
                      <input
                        className={INPUT}
                        maxLength={2000}
                        placeholder="Leave blank if no OR choice"
                        value={q.orText}
                        onChange={(e) => updateQuestion(activeSec, q.id, { orText: e.target.value })}
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="text-xs text-[#78716C] block mb-1">
                    Private marking hint / model answer (teacher-only)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={2500}
                    placeholder="Key points or brief explanation for checking submissions…"
                    className={TEXTAREA}
                    value={modelAnswers[q.id] || ""}
                    onChange={(e) => setModelAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  // ==================== VIEW: SUBMISSIONS & GRADING ====================
  if (view === "submissions" && gradingPaper) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setSelectedAttempt(null);
              setView("list");
            }}
            className={BTN_OUTLINE}
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Papers
          </button>
          <div className="text-right">
            <div className="font-display font-bold text-base text-[#1C1917]">{gradingPaper.title}</div>
            <div className="text-xs text-[#78716C] tabular-nums">
              {attempts.length} submission{attempts.length === 1 ? "" : "s"} · {gradingTotals.totalMarks} max marks
            </div>
          </div>
        </div>

        <div className="grid lg:grid-cols-12 gap-5 items-start">
          {/* Student list */}
          <div className={`${CARD} lg:col-span-4 overflow-hidden`}>
            <div className="px-4 py-3 border-b border-[#E7E5E4] text-xs font-semibold text-[#57534E]">
              Submitted Students
            </div>
            {loadingAttempts ? (
              <div className="p-8 text-center text-sm text-[#78716C]">Loading submissions…</div>
            ) : attempts.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#78716C]">
                No students have submitted this paper yet.
              </div>
            ) : (
              <div className="divide-y divide-[#E7E5E4]">
                {attempts.map((att) => {
                  const active = selectedAttempt?.id === att.id;
                  return (
                    <button
                      key={att.id}
                      type="button"
                      onClick={() => selectAttemptForGrading(att)}
                      className={`w-full px-4 py-3.5 text-left transition-colors ${
                        active ? "bg-[#FDF2F2]" : "hover:bg-[#FAF9F6]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-[#1C1917] truncate">
                          {att.studentName}
                        </span>
                        <span
                          className={`text-xs font-semibold tabular-nums shrink-0 ${
                            att.status === "graded" ? "text-[#0F766E]" : "text-[#92400E]"
                          }`}
                        >
                          {att.status === "graded" ? `${att.totalScore}/${att.maxMarks}` : "Pending"}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#78716C] mt-0.5">
                        {att.studentId ? `${att.studentId} · ` : ""}
                        {formatShortDate(att.submittedAt)}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Selected student answer sheet */}
          <div className="lg:col-span-8 space-y-4">
            {!selectedAttempt ? (
              <div className={`${CARD} p-12 text-center text-sm text-[#78716C]`}>
                Select a student submission on the left to check answers and release marks.
              </div>
            ) : (
              <>
                <div className={`${CARD} p-5 flex flex-wrap items-center justify-between gap-3`}>
                  <div>
                    <div className="font-display font-bold text-lg text-[#1C1917]">
                      {selectedAttempt.studentName}
                    </div>
                    <div className="text-xs text-[#78716C] tabular-nums">
                      Sec A: {liveSectionScores.scores.A} · B: {liveSectionScores.scores.B} · C: {liveSectionScores.scores.C} · D: {liveSectionScores.scores.D} ·{" "}
                      <b className="text-[#7B1E1E]">Total: {liveSectionScores.total} / {gradingTotals.totalMarks}</b>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={autoCheckSectionA} className={BTN_OUTLINE}>
                      <ClipboardCheck className="w-3.5 h-3.5" /> Auto-Check Sec A
                    </button>
                    <button
                      type="button"
                      disabled={savingGrade}
                      onClick={handleSaveGrade}
                      className={BTN_PRIMARY}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {savingGrade ? "Saving…" : selectedAttempt.status === "graded" ? "Update Result" : "Save & Release Result"}
                    </button>
                  </div>
                </div>

                {(() => {
                  const answers = safeJsonParse(selectedAttempt.answersJson, {});
                  const imgs = safeJsonParse(selectedAttempt.answerImagesJson, {});
                  return SECTION_ORDER.map((letter) => {
                    const meta = SECTION_META[letter];
                    const qs = gradingSections[meta.key] || [];
                    if (qs.length === 0) return null;
                    return (
                      <div key={letter} className={`${CARD} p-5 space-y-4`}>
                        <div className="font-display font-bold text-sm text-[#7B1E1E] border-b border-[#E7E5E4] pb-2">
                          {meta.label} — {meta.title}
                        </div>
                        {qs.map((q, idx) => {
                          const ansVal = answers[q.id];
                          const imgId = imgs[q.id];
                          const correctIdx = gradingKey.mcqAnswers?.[q.id];
                          const modelAns = gradingKey.modelAnswers?.[q.id];
                          return (
                            <div key={q.id} className="space-y-2 pb-4 border-b border-[#E7E5E4] last:border-b-0 last:pb-0">
                              <div className="flex items-start justify-between gap-3">
                                <p className="text-sm font-medium text-[#1C1917] leading-relaxed">
                                  <span className="font-bold mr-1.5">Q{idx + 1}.</span>
                                  {q.text}
                                </p>
                                <span className="text-xs font-mono-em text-[#78716C] shrink-0 tabular-nums">
                                  /{q.marks}
                                </span>
                              </div>

                              {meta.isMcq ? (
                                <div className="text-xs text-[#44403C] bg-[#FAF9F6] rounded-xl p-3 space-y-1">
                                  <div>
                                    Student selected:{" "}
                                    <b>
                                      {ansVal === 0 || ansVal === 1 || ansVal === 2 || ansVal === 3
                                        ? `${OPTION_LETTERS[ansVal]}. ${q.options?.[ansVal] || ""}`
                                        : "Not answered"}
                                    </b>
                                  </div>
                                  {(correctIdx === 0 || correctIdx === 1 || correctIdx === 2 || correctIdx === 3) && (
                                    <div className={ansVal === correctIdx ? "text-[#0F766E] font-semibold" : "text-[#B91C1C] font-semibold"}>
                                      Correct answer: {OPTION_LETTERS[correctIdx]}. {q.options?.[correctIdx] || ""}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <div className="space-y-2">
                                  <div className="text-sm text-[#1C1917] bg-[#FAF9F6] rounded-xl p-3.5 whitespace-pre-line leading-relaxed">
                                    {ansVal ? ansVal : <span className="text-[#78716C] italic">No typed answer.</span>}
                                  </div>
                                  {isValidDoubtImageId(imgId) && (
                                    <AuthDoubtImage
                                      imageId={imgId}
                                      user={user}
                                      alt={`Student answer for Q${idx + 1}`}
                                      onOpen={(url, alt) => setZoomImg({ url, alt })}
                                    />
                                  )}
                                </div>
                              )}

                              {modelAns && (
                                <div className="text-xs text-[#57534E] bg-[#FEF9EC] rounded-lg px-3 py-2">
                                  <b>Key hint:</b> {modelAns}
                                </div>
                              )}

                              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                                <label className="text-xs text-[#57534E] inline-flex items-center gap-1.5 shrink-0">
                                  Marks
                                  <input
                                    type="number"
                                    step="0.5"
                                    min="0"
                                    max={q.marks}
                                    value={gradeMarks[q.id] ?? ""}
                                    onChange={(e) =>
                                      setGradeMarks((prev) => ({ ...prev, [q.id]: e.target.value }))
                                    }
                                    className="w-20 h-9 px-2.5 rounded-lg border border-[#E7E5E4] text-sm font-mono-em tabular-nums text-center outline-none focus:border-[#7B1E1E]"
                                  />
                                </label>
                                <input
                                  type="text"
                                  maxLength={300}
                                  placeholder="Optional remark for student…"
                                  value={gradeRemarks[q.id] || ""}
                                  onChange={(e) =>
                                    setGradeRemarks((prev) => ({ ...prev, [q.id]: e.target.value }))
                                  }
                                  className="flex-1 h-9 px-3 rounded-lg border border-[#E7E5E4] text-xs outline-none focus:border-[#7B1E1E]"
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  });
                })()}

                <div className={`${CARD} p-5 space-y-3`}>
                  <label className="text-xs font-semibold text-[#57534E] block">Overall Feedback Note</label>
                  <textarea
                    rows={2}
                    maxLength={2000}
                    placeholder="Encouraging feedback or areas to revise…"
                    className={TEXTAREA}
                    value={teacherNote}
                    onChange={(e) => setTeacherNote(e.target.value)}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {confirmResetAttemptId === selectedAttempt.id ? (
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-[#B91C1C]">Reset this student&apos;s attempt?</span>
                        <button
                          type="button"
                          onClick={() => handleResetAttempt(selectedAttempt.id)}
                          className="font-semibold text-[#B91C1C] hover:underline"
                        >
                          Yes, reset
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmResetAttemptId("")}
                          className="text-[#78716C] hover:underline"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmResetAttemptId(selectedAttempt.id)}
                        className="text-xs font-medium text-[#78716C] hover:text-[#B91C1C]"
                      >
                        Reset submission (allow re-attempt)
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={savingGrade}
                      onClick={handleSaveGrade}
                      className={BTN_PRIMARY}
                    >
                      {savingGrade ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                      Save &amp; Release Result
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {zoomImg && (
          <div
            className="fixed inset-0 z-50 bg-[#1C1917]/85 flex items-center justify-center p-4"
            onClick={() => setZoomImg(null)}
          >
            <button
              type="button"
              onClick={() => setZoomImg(null)}
              className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white text-[#1C1917] flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={zoomImg.url}
              alt={zoomImg.alt}
              onClick={(e) => e.stopPropagation()}
              className="max-w-full max-h-[88vh] rounded-2xl bg-white object-contain"
            />
          </div>
        )}
      </div>
    );
  }

  // ==================== VIEW: PAPERS LIST ====================
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display font-bold text-lg text-[#1C1917]">Board-Style Test Papers</h3>
          <p className="text-xs text-[#78716C]">
            Create Section A (MCQs), B (VSA), C (SA), and D (LA) question papers exclusively for enrolled students.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {availablePyqPapers.length > 0 && (
            <button
              type="button"
              disabled={importingPyq}
              onClick={handleImportPyqBank}
              className={BTN_OUTLINE}
            >
              {importingPyq ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              {importingPyq
                ? "Loading PYQ Papers…"
                : `Load Class 12 PYQ Papers (${availablePyqPapers.length})`}
            </button>
          )}
          <button type="button" onClick={openNewPaper} className={BTN_PRIMARY}>
            <Plus className="w-4 h-4" /> New Test Paper
          </button>
        </div>
      </div>

      {loading ? (
        <div className={`${CARD} p-10 text-center text-sm text-[#78716C]`}>Loading test papers…</div>
      ) : papers.length === 0 ? (
        <div className={`${CARD} p-12 text-center space-y-3`}>
          <div className="w-12 h-12 rounded-2xl bg-[#FEF3C7] text-[#7B1E1E] flex items-center justify-center mx-auto">
            <FileText className="w-6 h-6" />
          </div>
          <div className="font-display font-bold text-base text-[#1C1917]">No test papers yet</div>
          <p className="text-xs text-[#78716C] max-w-sm mx-auto">
            Build your first section-wise question paper and publish it directly to students enrolled in this batch.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {availablePyqPapers.length > 0 && (
              <button
                type="button"
                disabled={importingPyq}
                onClick={handleImportPyqBank}
                className={BTN_OUTLINE}
              >
                {importingPyq ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                {importingPyq
                  ? "Loading PYQ Papers…"
                  : `Load Class 12 PYQ Papers (${availablePyqPapers.length})`}
              </button>
            )}
            <button type="button" onClick={openNewPaper} className={BTN_PRIMARY}>
              <Plus className="w-4 h-4" /> Create First Paper
            </button>
          </div>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {papers.map((p) => (
            <div key={p.id} className={`${CARD} p-5 flex flex-col justify-between gap-4`}>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-[#78716C]">
                  <span>{p.subject} · {p.durationMin > 0 ? `${p.durationMin} min` : "Untimed"}</span>
                  <span className={`font-semibold ${p.status === "published" ? "text-[#0F766E]" : "text-[#92400E]"}`}>
                    {p.status === "published" ? "Published" : "Draft"}
                  </span>
                </div>
                <div className="font-display font-bold text-base text-[#1C1917] leading-snug">
                  {p.title}
                </div>
                <div className="text-xs font-mono-em text-[#78716C] tabular-nums">
                  A:{p.sectionACount || 0} · B:{p.sectionBCount || 0} · C:{p.sectionCCount || 0} · D:{p.sectionDCount || 0} ·{" "}
                  <b className="text-[#1C1917]">{p.totalMarks} Marks</b>
                </div>
                {p.dueDate && (
                  <div className="text-xs text-[#78716C]">Due {p.dueDate}</div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E7E5E4]">
                <button type="button" onClick={() => openEditPaper(p)} className={BTN_OUTLINE}>
                  <Pencil className="w-3.5 h-3.5" /> Edit
                </button>
                <button type="button" onClick={() => openSubmissions(p)} className={BTN_OUTLINE}>
                  <ClipboardCheck className="w-3.5 h-3.5" /> Submissions
                </button>
                <Link to={`/tests/${p.id}`} className={BTN_OUTLINE}>
                  <Eye className="w-3.5 h-3.5" /> Preview
                </Link>
                <button type="button" onClick={() => handleToggleStatus(p)} className={BTN_OUTLINE}>
                  {p.status === "published" ? "Unpublish" : "Publish"}
                </button>
                <button
                  type="button"
                  onClick={() => handleDuplicate(p)}
                  title="Duplicate paper"
                  className="w-9 h-9 rounded-full border border-[#E7E5E4] hover:border-[#7B1E1E] flex items-center justify-center text-[#57534E]"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                {confirmDeleteId === p.id ? (
                  <div className="flex items-center gap-2 text-xs ml-auto">
                    <button
                      type="button"
                      onClick={() => handleDelete(p.id)}
                      className="font-semibold text-[#B91C1C] hover:underline"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId("")}
                      className="text-[#78716C]"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(p.id)}
                    title="Delete paper"
                    className="w-9 h-9 rounded-full border border-[#E7E5E4] hover:border-[#B91C1C] hover:text-[#B91C1C] flex items-center justify-center text-[#57534E] ml-auto"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
