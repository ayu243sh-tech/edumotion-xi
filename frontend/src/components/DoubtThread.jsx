import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Image as ImageIcon,
  MessageSquare,
  PenTool,
  Send,
  X,
  ZoomIn,
} from "lucide-react";
import { answerDoubtRecord, fmtTs } from "@/lib/firestoreDb";
import {
  compressImageForUpload,
  fetchDoubtImageBlobUrl,
  isValidDoubtImageId,
  sendDoubtMessage,
  subscribeDoubtMessages,
  uploadDoubtImage,
} from "@/lib/doubtThreadDb";
import DoubtSnippetAnnotator from "./DoubtSnippetAnnotator";

/**
 * Displays an authenticated doubt image (notebook photo or annotated snippet)
 * via cached blob URL, with click-to-zoom lightbox support.
 */
export function AuthDoubtImage({ imageId, user, alt = "Attached image", className = "", onOpen }) {
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState("loading");

  useEffect(() => {
    if (!imageId || !isValidDoubtImageId(imageId) || !user) {
      setStatus("error");
      return;
    }
    let alive = true;
    setStatus("loading");
    fetchDoubtImageBlobUrl(user, imageId)
      .then((blobUrl) => {
        if (!alive) return;
        setUrl(blobUrl);
        setStatus("ready");
      })
      .catch(() => {
        if (!alive) return;
        setStatus("error");
      });
    return () => {
      alive = false;
    };
  }, [imageId, user]);

  if (!imageId || !isValidDoubtImageId(imageId)) return null;

  if (status === "loading") {
    return (
      <div className={`rounded-xl bg-[#F5F5F4] border border-[#E7E5E4] h-32 w-48 flex items-center justify-center text-xs text-[#78716C] ${className}`}>
        Loading image…
      </div>
    );
  }
  if (status === "error" || !url) {
    return (
      <div className={`rounded-xl bg-[#F5F5F4] border border-[#E7E5E4] px-3 py-2 inline-flex items-center gap-1.5 text-xs text-[#78716C] ${className}`}>
        <ImageIcon className="w-3.5 h-3.5" /> Image unavailable
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onOpen?.(url, alt)}
      className={`group relative rounded-xl overflow-hidden border border-[#E7E5E4] bg-white block text-left ${className}`}
      title="Click to zoom"
    >
      <img src={url} alt={alt} className="max-h-56 w-auto object-contain block" />
      <span className="absolute bottom-2 right-2 w-7 h-7 rounded-full bg-[#1C1917]/70 text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
        <ZoomIn className="w-3.5 h-3.5" />
      </span>
    </button>
  );
}

/**
 * Real-time threaded doubt card shared between Student Classroom (PortalBatch)
 * and Teacher Panel (My Batches -> Doubts).
 */
export default function DoubtThread({
  doubt,
  user,
  mode = "student", // "student" | "teacher"
  senderName = "",
  defaultExpanded = false,
  onStatusChange,
}) {
  const fileInputRef = useRef(null);
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [messages, setMessages] = useState([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);

  const [replyText, setReplyText] = useState("");
  const [pendingFile, setPendingFile] = useState(null);
  const [pendingPreview, setPendingPreview] = useState("");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState("");

  const [annotatorOpen, setAnnotatorOpen] = useState(false);
  const [zoomImg, setZoomImg] = useState(null); // { url, alt }

  const isTeacher = mode === "teacher";

  useEffect(() => {
    if (!expanded || !doubt?.id) return;
    setLoadingMsgs(true);
    const unsub = subscribeDoubtMessages(
      doubt.id,
      (items) => {
        setMessages(items);
        setLoadingMsgs(false);
      },
      () => {
        setLoadingMsgs(false);
      }
    );
    return () => unsub();
  }, [expanded, doubt?.id]);

  useEffect(() => {
    return () => {
      if (pendingPreview) URL.revokeObjectURL(pendingPreview);
    };
  }, [pendingPreview]);

  // Pick the most recent student-uploaded photo to preload into the teacher annotator
  const latestStudentImageId =
    [...messages].reverse().find((m) => m.senderRole === "student" && isValidDoubtImageId(m.imageId))?.imageId ||
    (isValidDoubtImageId(doubt?.questionImageId) ? doubt.questionImageId : "");

  const clearPendingImage = () => {
    if (pendingPreview) URL.revokeObjectURL(pendingPreview);
    setPendingFile(null);
    setPendingPreview("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr("");
    try {
      const processed = await compressImageForUpload(file);
      if (pendingPreview) URL.revokeObjectURL(pendingPreview);
      setPendingFile(processed);
      setPendingPreview(URL.createObjectURL(processed));
    } catch (error) {
      setErr(error?.message || "Invalid image file.");
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSendReply = async (e) => {
    e?.preventDefault();
    const cleanText = replyText.trim();
    if (!cleanText && !pendingFile) return;
    setSending(true);
    setErr("");
    try {
      let imageId = "";
      if (pendingFile) {
        imageId = await uploadDoubtImage(user, pendingFile);
      }
      await sendDoubtMessage(user, doubt.id, {
        senderRole: isTeacher ? "teacher" : "student",
        senderName: senderName || user?.displayName || user?.email?.split("@")[0] || (isTeacher ? "Teacher" : "Student"),
        text: cleanText,
        imageId,
      });

      // Keep parent doubt record status in sync when teacher answers an open doubt
      if (isTeacher && (doubt.status !== "answered" || !doubt.answer)) {
        await answerDoubtRecord(doubt.id, {
          answer: cleanText || doubt.answer || "Replied with an annotated snippet.",
          answeredBy: senderName || user?.displayName || "Teacher",
          answerImageId: imageId || doubt.answerImageId || "",
        });
        onStatusChange?.();
      }

      setReplyText("");
      clearPendingImage();
    } catch (error) {
      setErr(error?.message || "Could not send reply. Please try again.");
    } finally {
      setSending(false);
    }
  };

  const handleAnnotatedSnippet = async ({ imageId, caption }) => {
    setErr("");
    await sendDoubtMessage(user, doubt.id, {
      senderRole: "teacher",
      senderName: senderName || user?.displayName || "Teacher",
      text: caption || "Annotated solution snippet",
      imageId,
    });
    await answerDoubtRecord(doubt.id, {
      answer: caption || doubt.answer || "Replied with an annotated smartboard snippet.",
      answeredBy: senderName || user?.displayName || "Teacher",
      answerImageId: imageId,
    });
    setExpanded(true);
    onStatusChange?.();
  };

  const hasLegacyAnswer =
    Boolean(doubt.answer || doubt.answerImageId) &&
    messages.length === 0;

  return (
    <>
      <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-5 space-y-3">
        {/* Meta header */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#78716C]">
          <span>
            {isTeacher && (
              <>
                <b className="text-[#1C1917]">{doubt.studentName}</b>
                {doubt.studentId ? ` (${doubt.studentId})` : ""} ·{" "}
              </>
            )}
            {doubt.subject || "General"} · {fmtTs(doubt.createdAt)}
          </span>
          <span
            className={`font-semibold ${
              doubt.status === "answered" ? "text-[#0F766E]" : "text-[#92400E]"
            }`}
          >
            {doubt.status === "answered" ? "Answered" : "Awaiting reply"}
          </span>
        </div>

        {/* Original question + notebook photo */}
        <p className="text-sm font-medium text-[#1C1917] whitespace-pre-line leading-relaxed">
          {doubt.question}
        </p>

        {isValidDoubtImageId(doubt.questionImageId) && (
          <AuthDoubtImage
            imageId={doubt.questionImageId}
            user={user}
            alt="Student notebook question"
            onOpen={(url, alt) => setZoomImg({ url, alt })}
          />
        )}

        {/* Legacy single-turn answer preview when collapsed or before threaded replies exist */}
        {!expanded && (doubt.answer || isValidDoubtImageId(doubt.answerImageId)) && (
          <div className="border-t border-[#E7E5E4] pt-3 space-y-2">
            <div className="text-xs font-semibold text-[#7B1E1E]">
              Reply{doubt.answeredBy ? ` from ${doubt.answeredBy}` : ""}
            </div>
            {doubt.answer && (
              <p className="text-sm text-[#57534E] whitespace-pre-line leading-relaxed line-clamp-3">
                {doubt.answer}
              </p>
            )}
            {isValidDoubtImageId(doubt.answerImageId) && (
              <AuthDoubtImage
                imageId={doubt.answerImageId}
                user={user}
                alt="Teacher solution snippet"
                onOpen={(url, alt) => setZoomImg({ url, alt })}
              />
            )}
          </div>
        )}

        {/* Toggle thread / teacher annotator shortcut */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7B1E1E] hover:underline"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            {expanded
              ? "Hide thread"
              : isTeacher
              ? "Open thread & reply"
              : "View thread & follow up"}
          </button>

          {isTeacher && (
            <button
              type="button"
              onClick={() => {
                setExpanded(true);
                setAnnotatorOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#7B1E1E] text-xs font-semibold transition-colors"
            >
              <PenTool className="w-3 h-3" />
              {latestStudentImageId ? "Annotate Photo" : "Mini-Board Reply"}
            </button>
          )}
        </div>

        {/* Expanded Real-Time Thread */}
        {expanded && (
          <div className="border-t border-[#E7E5E4] pt-4 space-y-3">
            {loadingMsgs ? (
              <div className="text-xs text-[#78716C] py-2">Loading conversation…</div>
            ) : (
              <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                {hasLegacyAnswer && (
                  <div className="bg-[#FDF2F2] rounded-2xl p-3.5 space-y-2 mr-4 sm:mr-10">
                    <div className="text-[11px] font-semibold text-[#7B1E1E]">
                      {doubt.answeredBy || "Teacher"} · Teacher
                    </div>
                    {doubt.answer && (
                      <p className="text-sm text-[#292524] whitespace-pre-line">{doubt.answer}</p>
                    )}
                    {isValidDoubtImageId(doubt.answerImageId) && (
                      <AuthDoubtImage
                        imageId={doubt.answerImageId}
                        user={user}
                        alt="Teacher solution snippet"
                        onOpen={(url, alt) => setZoomImg({ url, alt })}
                      />
                    )}
                  </div>
                )}

                {messages.length === 0 && !hasLegacyAnswer && (
                  <div className="text-xs text-[#78716C] py-1">
                    {isTeacher
                      ? "No replies yet. Type an explanation or annotate the photo above."
                      : "Waiting for your teacher to reply. You can add a follow-up note or photo below."}
                  </div>
                )}

                {messages.map((m) => {
                  const isStaff = m.senderRole === "teacher" || m.senderRole === "admin";
                  return (
                    <div
                      key={m.id}
                      className={`rounded-2xl p-3.5 space-y-2 ${
                        isStaff
                          ? "bg-[#FDF2F2] border border-[#F5D0D0] mr-4 sm:mr-10"
                          : "bg-[#FAF9F6] border border-[#E7E5E4] ml-4 sm:ml-10"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className={`font-semibold ${isStaff ? "text-[#7B1E1E]" : "text-[#44403C]"}`}>
                          {m.senderName || (isStaff ? "Teacher" : "Student")}
                          {isStaff ? " · Teacher" : ""}
                        </span>
                        <span className="text-[#78716C]">{fmtTs(m.createdAt)}</span>
                      </div>
                      {m.text && (
                        <p className="text-sm text-[#1C1917] whitespace-pre-line leading-relaxed">
                          {m.text}
                        </p>
                      )}
                      {isValidDoubtImageId(m.imageId) && (
                        <AuthDoubtImage
                          imageId={m.imageId}
                          user={user}
                          alt={isStaff ? "Annotated smartboard snippet" : "Notebook photo"}
                          onOpen={(url, alt) => setZoomImg({ url, alt })}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Pending photo preview */}
            {pendingPreview && (
              <div className="relative inline-block">
                <img
                  src={pendingPreview}
                  alt="Preview"
                  className="h-20 rounded-xl border border-[#E7E5E4] object-cover"
                />
                <button
                  type="button"
                  onClick={clearPendingImage}
                  className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-[#1C1917] text-white flex items-center justify-center shadow"
                  aria-label="Remove attached image"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Composer */}
            <form onSubmit={handleSendReply} className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                capture="environment"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Attach photo"
                className="h-10 w-10 rounded-full border border-[#E7E5E4] bg-[#FAF9F6] hover:border-[#7B1E1E] text-[#57534E] flex items-center justify-center shrink-0"
              >
                <Camera className="w-4 h-4" />
              </button>
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                maxLength={2000}
                placeholder={isTeacher ? "Write a reply…" : "Add a follow-up or clarification…"}
                className="flex-1 h-10 px-4 rounded-full border border-[#E7E5E4] bg-[#FAF9F6] text-sm outline-none focus:border-[#7B1E1E]"
              />
              <button
                type="submit"
                disabled={sending || (!replyText.trim() && !pendingFile)}
                className="h-10 px-4 rounded-full bg-[#7B1E1E] hover:bg-[#611717] disabled:opacity-45 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{sending ? "Sending…" : "Send"}</span>
              </button>
            </form>
            {err && <p className="text-xs text-[#B91C1C]">{err}</p>}
          </div>
        )}
      </div>

      {/* Teacher Mini Smartboard Modal */}
      {isTeacher && (
        <DoubtSnippetAnnotator
          open={annotatorOpen}
          user={user}
          sourceImageId={latestStudentImageId}
          studentName={doubt.studentName}
          onClose={() => setAnnotatorOpen(false)}
          onUploaded={handleAnnotatedSnippet}
        />
      )}

      {/* Full-screen image zoom lightbox */}
      {zoomImg && (
        <div
          className="fixed inset-0 z-50 bg-[#1C1917]/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setZoomImg(null)}
        >
          <button
            type="button"
            onClick={() => setZoomImg(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white text-[#1C1917] flex items-center justify-center shadow-lg"
            aria-label="Close zoom"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={zoomImg.url}
            alt={zoomImg.alt}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[88vh] rounded-2xl bg-white object-contain shadow-2xl"
          />
        </div>
      )}
    </>
  );
}
