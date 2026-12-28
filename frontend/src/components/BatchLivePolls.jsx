import { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Lock,
  Plus,
  Radio,
  RotateCcw,
  Trash2,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { fmtTs } from "@/lib/firestoreDb";
import {
  createBatchPoll,
  deleteBatchPoll,
  submitPollVote,
  subscribeBatchPolls,
  subscribePollResponses,
  updateBatchPollState,
} from "@/lib/batchPollsDb";

const LETTERS = ["A", "B", "C", "D", "E", "F"];

function LivePollCard({
  batchId,
  poll,
  user,
  classTitleMap,
  canManage = false,
}) {
  const [responses, setResponses] = useState([]);
  const [votingIdx, setVotingIdx] = useState(null);
  const [voteErr, setVoteErr] = useState("");
  const [busyAction, setBusyAction] = useState(false);
  const [showVoters, setShowVoters] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    const unsub = subscribePollResponses(
      batchId,
      poll.id,
      (items) => setResponses(items),
      () => setResponses([])
    );
    return () => unsub();
  }, [batchId, poll.id]);

  const myVote = useMemo(
    () => (user?.uid ? responses.find((r) => r.uid === user.uid || r.id === user.uid) : null),
    [responses, user]
  );

  const counts = useMemo(() => {
    const arr = (poll.options || []).map(() => 0);
    for (const r of responses) {
      const idx = Number(r.optionIndex);
      if (idx >= 0 && idx < arr.length) arr[idx] += 1;
    }
    return arr;
  }, [responses, poll.options]);

  const totalVotes = responses.length;
  const isQuiz = poll.kind === "quiz";
  const isLive = poll.status === "live";
  const showResults = canManage || Boolean(myVote) || !isLive;
  const showCorrect = isQuiz && (canManage || Boolean(poll.revealAnswer));

  const correctVotes = useMemo(() => {
    if (!isQuiz || poll.correctIndex < 0) return 0;
    return counts[poll.correctIndex] || 0;
  }, [isQuiz, poll.correctIndex, counts]);

  const accuracyPct =
    isQuiz && totalVotes > 0 ? Math.round((correctVotes / totalVotes) * 100) : 0;

  const myCorrect =
    isQuiz && myVote && showCorrect && Number(myVote.optionIndex) === Number(poll.correctIndex);

  const handleVote = async (idx) => {
    if (!isLive || myVote || votingIdx !== null || canManage) return;
    setVoteErr("");
    setVotingIdx(idx);
    try {
      await submitPollVote(batchId, poll.id, user, idx);
    } catch (err) {
      setVoteErr(err?.message || "Could not submit your response. Please try again.");
    } finally {
      setVotingIdx(null);
    }
  };

  const handleToggleStatus = async () => {
    setBusyAction(true);
    try {
      await updateBatchPollState(batchId, poll.id, { status: isLive ? "closed" : "live" });
    } catch (err) {
      toast.error(err?.message || "Could not update status.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleReveal = async () => {
    setBusyAction(true);
    try {
      await updateBatchPollState(batchId, poll.id, { revealAnswer: !poll.revealAnswer });
    } catch (err) {
      toast.error(err?.message || "Could not toggle answer visibility.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleDelete = async () => {
    setBusyAction(true);
    try {
      await deleteBatchPoll(batchId, poll.id);
      toast.success("Poll removed.");
    } catch (err) {
      toast.error(err?.message || "Could not delete poll.");
      setBusyAction(false);
    }
  };

  const linkedClassTitle = poll.classId ? classTitleMap?.[poll.classId] : "";

  return (
    <div
      data-testid={`poll-card-${poll.id}`}
      className="bg-white rounded-[20px] border border-[#E7E5E4] overflow-hidden"
    >
      <div className="p-5 sm:p-6 space-y-4">
        {/* Top metadata row (unboxed clean typography) */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {isLive ? (
              <span className="inline-flex items-center gap-1 font-semibold text-[#B91C1C]">
                <Radio className="w-3.5 h-3.5" /> Live
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 font-semibold text-[#57534E]">
                <Lock className="w-3 h-3" /> Closed
              </span>
            )}
            <span className="text-[#D6D3D1]">·</span>
            <span className="font-semibold text-[#7B1E1E]">
              {isQuiz ? "Instant Quiz" : "Live Poll"}
            </span>
            {linkedClassTitle && (
              <>
                <span className="text-[#D6D3D1]">·</span>
                <span className="text-[#57534E] truncate max-w-[200px]">{linkedClassTitle}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2 text-[#78716C] tabular-nums">
            <Users className="w-3.5 h-3.5" />
            <span>
              {totalVotes} {totalVotes === 1 ? "response" : "responses"}
            </span>
          </div>
        </div>

        {/* Question */}
        <h3 className="font-display text-lg font-bold text-[#1C1917] leading-snug">
          {poll.question}
        </h3>

        {/* Options list */}
        <div className="space-y-2.5">
          {(poll.options || []).map((optText, idx) => {
            const count = counts[idx] || 0;
            const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
            const isMine = myVote && Number(myVote.optionIndex) === idx;
            const isRight = showCorrect && Number(poll.correctIndex) === idx;
            const isWrongMine = showCorrect && isMine && Number(poll.correctIndex) !== idx;
            const canClick = !canManage && isLive && !myVote && votingIdx === null;

            const borderCls = isRight
              ? "border-[#0F766E] bg-[#CCFBF1]/25"
              : isWrongMine
              ? "border-[#B91C1C]/60 bg-[#FEE2E2]/35"
              : isMine
              ? "border-[#7B1E1E] bg-[#7B1E1E]/5"
              : "border-[#E7E5E4] hover:border-[#7B1E1E]/60";

            const barCls = isRight
              ? "bg-[#0F766E]/20"
              : isWrongMine
              ? "bg-[#B91C1C]/15"
              : isMine
              ? "bg-[#7B1E1E]/15"
              : "bg-[#F5B400]/20";

            return (
              <button
                key={`${poll.id}_opt_${idx}`}
                type="button"
                disabled={!canClick}
                onClick={() => handleVote(idx)}
                className={`relative w-full text-left rounded-2xl border overflow-hidden transition-colors px-4 py-3 ${borderCls} ${
                  canClick ? "cursor-pointer" : "cursor-default"
                }`}
              >
                {showResults && (
                  <div
                    className={`absolute inset-y-0 left-0 transition-all duration-300 ${barCls}`}
                    style={{ width: `${pct}%` }}
                    aria-hidden="true"
                  />
                )}
                <div className="relative flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 tabular-nums ${
                        isRight
                          ? "bg-[#0F766E] text-white"
                          : isWrongMine
                          ? "bg-[#B91C1C] text-white"
                          : isMine
                          ? "bg-[#7B1E1E] text-white"
                          : "bg-[#FAF9F6] border border-[#E7E5E4] text-[#57534E]"
                      }`}
                    >
                      {LETTERS[idx] || idx + 1}
                    </span>
                    <span className="text-sm font-medium text-[#1C1917] break-words">
                      {optText}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 tabular-nums text-xs">
                    {isRight && (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#0F766E]">
                        <CheckCircle2 className="w-4 h-4" /> Correct
                      </span>
                    )}
                    {isWrongMine && (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#B91C1C]">
                        <XCircle className="w-4 h-4" /> Your pick
                      </span>
                    )}
                    {!isRight && !isWrongMine && isMine && (
                      <span className="font-semibold text-[#7B1E1E]">Your pick</span>
                    )}
                    {showResults && (
                      <span className="font-semibold text-[#1C1917] min-w-[3.2rem] text-right">
                        {pct}%{canManage ? ` (${count})` : ""}
                      </span>
                    )}
                    {votingIdx === idx && (
                      <span className="text-[#78716C]">Saving…</span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {voteErr && <p className="text-xs text-[#B91C1C]">{voteErr}</p>}

        {/* Feedback / status line for students */}
        {!canManage && myVote && isQuiz && !poll.revealAnswer && (
          <p className="text-xs text-[#78716C]">
            Answer submitted. Waiting for your teacher to reveal the correct answer.
          </p>
        )}
        {!canManage && myVote && isQuiz && poll.revealAnswer && (
          <div className="text-xs font-semibold flex items-center gap-1.5">
            {myCorrect ? (
              <span className="text-[#0F766E] inline-flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" /> Correct! Great job.
              </span>
            ) : (
              <span className="text-[#B91C1C] inline-flex items-center gap-1">
                <XCircle className="w-4 h-4" /> Not quite — check the highlighted correct option above.
              </span>
            )}
          </div>
        )}

        {/* Explanation (shown when teacher or revealed) */}
        {showCorrect && poll.explanation && (
          <div className="pt-3 border-t border-[#E7E5E4] text-xs text-[#57534E] leading-relaxed">
            <span className="font-semibold text-[#1C1917]">Explanation: </span>
            {poll.explanation}
          </div>
        )}

        {/* Teacher accuracy & controls */}
        {canManage && (
          <div className="pt-4 border-t border-[#E7E5E4] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#57534E] tabular-nums flex flex-wrap items-center gap-x-3 gap-y-1">
                {isQuiz && (
                  <span className="font-semibold text-[#0F766E]">
                    Accuracy: {accuracyPct}% ({correctVotes}/{totalVotes} correct)
                  </span>
                )}
                <span>Posted {fmtTs(poll.createdAt)}</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isQuiz && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={handleToggleReveal}
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold rounded-full px-3.5 py-1.5 border transition-colors whitespace-nowrap ${
                      poll.revealAnswer
                        ? "border-[#0F766E]/40 text-[#0F766E] bg-[#CCFBF1]/30"
                        : "border-[#E7E5E4] text-[#1C1917] hover:border-[#7B1E1E]"
                    }`}
                  >
                    {poll.revealAnswer ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" /> Hide Answer
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" /> Reveal Answer
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  disabled={busyAction}
                  onClick={handleToggleStatus}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold rounded-full px-3.5 py-1.5 border border-[#E7E5E4] text-[#1C1917] hover:border-[#7B1E1E] whitespace-nowrap transition-colors"
                >
                  {isLive ? (
                    <>
                      <Lock className="w-3.5 h-3.5" /> Close
                    </>
                  ) : (
                    <>
                      <RotateCcw className="w-3.5 h-3.5" /> Reopen
                    </>
                  )}
                </button>

                {confirmDelete ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={handleDelete}
                      className="text-xs font-semibold rounded-full px-3 py-1.5 bg-[#B91C1C] text-white whitespace-nowrap"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="text-xs font-semibold rounded-full px-2.5 py-1.5 border border-[#E7E5E4] text-[#57534E]"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1 text-xs font-semibold rounded-full px-3 py-1.5 border border-[#E7E5E4] text-[#78716C] hover:text-[#B91C1C] hover:border-[#B91C1C]/40 transition-colors"
                    aria-label="Delete poll"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {totalVotes > 0 && (
              <div>
                <button
                  type="button"
                  onClick={() => setShowVoters((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#7B1E1E] hover:underline"
                >
                  {showVoters ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  {showVoters ? "Hide student responses" : `View student responses (${totalVotes})`}
                </button>
                {showVoters && (
                  <div className="mt-2.5 divide-y divide-[#E7E5E4] border-t border-[#E7E5E4] max-h-56 overflow-y-auto">
                    {responses.map((r) => {
                      const optIdx = Number(r.optionIndex);
                      const ok = isQuiz && optIdx === Number(poll.correctIndex);
                      return (
                        <div
                          key={r.id}
                          className="py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-medium text-[#1C1917] truncate">
                            {r.studentName || "Student"}
                          </span>
                          <span className="flex items-center gap-2 shrink-0 tabular-nums">
                            <span className="text-[#57534E]">
                              Option {LETTERS[optIdx] || optIdx + 1}
                            </span>
                            {isQuiz && (
                              <span className={`font-semibold ${ok ? "text-[#0F766E]" : "text-[#B91C1C]"}`}>
                                {ok ? "Correct" : "Incorrect"}
                              </span>
                            )}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function StudentLivePollsPanel({
  batchId,
  user,
  classes = [],
  compact = false,
  onOpenAll,
}) {
  const [polls, setPolls] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!batchId) return undefined;
    setLoading(true);
    const unsub = subscribeBatchPolls(
      batchId,
      (items) => {
        setPolls(items);
        setLoading(false);
      },
      () => {
        setPolls([]);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [batchId]);

  const classTitleMap = useMemo(() => {
    const map = {};
    for (const c of classes) if (c.id) map[c.id] = c.title;
    return map;
  }, [classes]);

  const livePolls = useMemo(() => polls.filter((p) => p.status === "live"), [polls]);
  const closedPolls = useMemo(() => polls.filter((p) => p.status !== "live"), [polls]);

  if (compact) {
    if (loading || livePolls.length === 0) return null;
    return (
      <section className="space-y-3" data-testid="live-polls-banner">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-[#1C1917] flex items-center gap-2">
            <Radio className="w-4 h-4 text-[#B91C1C]" />
            Active Live {livePolls.length === 1 ? "Poll / Quiz" : `Polls & Quizzes (${livePolls.length})`}
          </h2>
          {onOpenAll && polls.length > 1 && (
            <button
              type="button"
              onClick={onOpenAll}
              className="text-xs font-semibold text-[#7B1E1E] hover:underline whitespace-nowrap"
            >
              View all ({polls.length})
            </button>
          )}
        </div>
        <LivePollCard
          batchId={batchId}
          poll={livePolls[0]}
          user={user}
          classTitleMap={classTitleMap}
          canManage={false}
        />
      </section>
    );
  }

  if (loading) {
    return (
      <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-8 text-center text-sm text-[#78716C]">
        Loading live polls &amp; quizzes…
      </div>
    );
  }

  if (polls.length === 0) {
    return (
      <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-10 text-center">
        <div className="w-11 h-11 rounded-2xl bg-[#FDE68A]/70 text-[#7B1E1E] flex items-center justify-center mx-auto">
          <BarChart3 className="w-5 h-5" />
        </div>
        <h3 className="font-display text-lg font-bold text-[#1C1917] mt-3">
          No live polls or quizzes right now
        </h3>
        <p className="text-sm text-[#57534E] mt-1">
          When your teacher launches a poll or instant quiz during class, it will appear here automatically in real time.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8" data-testid="student-live-polls-panel">
      {livePolls.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-lg font-bold text-[#1C1917] flex items-center gap-2">
            <Radio className="w-4 h-4 text-[#B91C1C]" /> Live Now ({livePolls.length})
          </h2>
          <div className="space-y-4">
            {livePolls.map((p) => (
              <LivePollCard
                key={p.id}
                batchId={batchId}
                poll={p}
                user={user}
                classTitleMap={classTitleMap}
                canManage={false}
              />
            ))}
          </div>
        </section>
      )}

      {closedPolls.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-lg font-bold text-[#1C1917]">
            Past Polls &amp; Quizzes ({closedPolls.length})
          </h2>
          <div className="space-y-4">
            {closedPolls.map((p) => (
              <LivePollCard
                key={p.id}
                batchId={batchId}
                poll={p}
                user={user}
                classTitleMap={classTitleMap}
                canManage={false}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function TeacherLivePollsPanel({ batchId, user, classes = [] }) {
  const [polls, setPolls] = useState([]);
  const [loading, setLoading] = useState(true);

  const [kind, setKind] = useState("quiz");
  const [classId, setClassId] = useState("");
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", "", "", ""]);
  const [correctIndex, setCorrectIndex] = useState(0);
  const [explanation, setExplanation] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!batchId) return undefined;
    setLoading(true);
    const unsub = subscribeBatchPolls(
      batchId,
      (items) => {
        setPolls(items);
        setLoading(false);
      },
      () => {
        setPolls([]);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [batchId]);

  const classTitleMap = useMemo(() => {
    const map = {};
    for (const c of classes) if (c.id) map[c.id] = c.title;
    return map;
  }, [classes]);

  const handleOptionChange = (idx, value) => {
    setOptions((prev) => prev.map((o, i) => (i === idx ? value : o)));
  };

  const addOption = () => {
    if (options.length >= 6) return;
    setOptions((prev) => [...prev, ""]);
  };

  const removeOption = (idx) => {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, i) => i !== idx));
    setCorrectIndex((prev) => {
      if (prev === idx) return 0;
      if (prev > idx) return prev - 1;
      return prev;
    });
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    const cleaned = options.map((o) => o.trim());
    const filledIndices = cleaned
      .map((text, idx) => (text ? idx : -1))
      .filter((i) => i !== -1);
    if (!question.trim()) {
      toast.error("Enter a question first.");
      return;
    }
    if (filledIndices.length < 2) {
      toast.error("Please fill at least 2 answer options.");
      return;
    }
    const finalOptions = filledIndices.map((i) => cleaned[i]);
    const mappedCorrect =
      kind === "quiz" ? Math.max(0, filledIndices.indexOf(correctIndex)) : -1;

    setSubmitting(true);
    try {
      await createBatchPoll(batchId, user, {
        classId,
        kind,
        question: question.trim(),
        options: finalOptions,
        correctIndex: mappedCorrect,
        explanation: explanation.trim(),
      });
      setQuestion("");
      setOptions(["", "", "", ""]);
      setCorrectIndex(0);
      setExplanation("");
      toast.success(
        kind === "quiz"
          ? "Instant quiz launched live to students!"
          : "Live poll launched to students!"
      );
    } catch (err) {
      toast.error(err?.message || "Could not launch poll.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6" data-testid="teacher-live-polls-panel">
      {/* Launch form */}
      <form
        onSubmit={handleCreate}
        className="bg-white rounded-[20px] border border-[#E7E5E4] p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-lg text-[#1C1917]">
              Launch Live Poll or Instant Quiz
            </h3>
            <p className="text-xs text-[#78716C] mt-0.5">
              Students in this batch receive it instantaneously without refreshing.
            </p>
          </div>
          <div className="inline-flex p-1 rounded-full bg-[#FAF9F6] border border-[#E7E5E4]">
            {[
              ["quiz", "Instant Quiz"],
              ["poll", "Live Poll"],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setKind(id)}
                className={`px-4 py-1.5 text-xs font-semibold rounded-full transition-colors whitespace-nowrap ${
                  kind === id ? "bg-[#7B1E1E] text-white" : "text-[#57534E] hover:text-[#1C1917]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="text-xs font-medium text-[#57534E] block mb-1">Question</label>
            <input
              required
              maxLength={300}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={
                kind === "quiz"
                  ? "e.g. Which article guarantees Right to Equality?"
                  : "e.g. Should we revise Chapter 3 before tomorrow's test?"
              }
              className="w-full border border-[#E7E5E4] rounded-xl px-4 py-2.5 text-sm outline-none focus:border-[#7B1E1E]"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[#57534E] block mb-1">
              Link to Class (optional)
            </label>
            <select
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              className="w-full border border-[#E7E5E4] rounded-xl px-3.5 py-2.5 text-sm bg-white outline-none focus:border-[#7B1E1E]"
            >
              <option value="">General batch session</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-[#57534E]">
              Options {kind === "quiz" ? "— select the correct answer" : ""}
            </label>
            {options.length < 6 && (
              <button
                type="button"
                onClick={addOption}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#7B1E1E] hover:underline"
              >
                <Plus className="w-3.5 h-3.5" /> Add option
              </button>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-2.5">
            {options.map((val, idx) => (
              <div key={idx} className="flex items-center gap-2">
                {kind === "quiz" ? (
                  <button
                    type="button"
                    onClick={() => setCorrectIndex(idx)}
                    title="Mark as correct answer"
                    className={`w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center shrink-0 transition-colors ${
                      correctIndex === idx
                        ? "bg-[#0F766E] text-white"
                        : "bg-[#FAF9F6] border border-[#E7E5E4] text-[#57534E] hover:border-[#0F766E]"
                    }`}
                  >
                    {LETTERS[idx]}
                  </button>
                ) : (
                  <span className="w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center shrink-0 bg-[#FAF9F6] border border-[#E7E5E4] text-[#57534E]">
                    {LETTERS[idx]}
                  </span>
                )}
                <input
                  value={val}
                  maxLength={120}
                  onChange={(e) => handleOptionChange(idx, e.target.value)}
                  placeholder={`Option ${LETTERS[idx]}`}
                  className="flex-1 min-w-0 border border-[#E7E5E4] rounded-xl px-3.5 py-2 text-sm outline-none focus:border-[#7B1E1E]"
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => removeOption(idx)}
                    className="p-1.5 text-[#78716C] hover:text-[#B91C1C]"
                    aria-label={`Remove option ${LETTERS[idx]}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {kind === "quiz" && (
          <div>
            <label className="text-xs font-medium text-[#57534E] block mb-1">
              Explanation (optional — shown after you reveal the answer)
            </label>
            <input
              maxLength={500}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="e.g. Articles 14–18 of the Indian Constitution cover Right to Equality."
              className="w-full border border-[#E7E5E4] rounded-xl px-4 py-2 text-sm outline-none focus:border-[#7B1E1E]"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 bg-[#7B1E1E] hover:bg-[#611717] disabled:opacity-60 text-white text-sm font-semibold rounded-full px-6 py-2.5 transition-colors whitespace-nowrap"
          >
            <Radio className="w-4 h-4" />
            {submitting ? "Launching…" : kind === "quiz" ? "Launch Instant Quiz" : "Launch Live Poll"}
          </button>
          <span className="text-xs text-[#78716C]">
            Tip: Click <b>Reveal Answer</b> once students finish answering.
          </span>
        </div>
      </form>

      {/* Active & Past Polls */}
      {loading ? (
        <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-8 text-center text-sm text-[#78716C]">
          Loading polls &amp; quizzes…
        </div>
      ) : polls.length === 0 ? (
        <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-8 text-center text-sm text-[#78716C]">
          No polls or quizzes launched for this batch yet. Use the form above to engage students live!
        </div>
      ) : (
        <div className="space-y-4">
          {polls.map((p) => (
            <LivePollCard
              key={p.id}
              batchId={batchId}
              poll={p}
              user={user}
              classTitleMap={classTitleMap}
              canManage={true}
            />
          ))}
        </div>
      )}
    </div>
  );
}
