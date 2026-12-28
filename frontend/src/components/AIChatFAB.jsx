import { useState, useRef, useEffect } from "react";
import { Sparkles, X, Send, Loader2, Download } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";

export default function AIChatFAB() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: "welcome",
      role: "assistant",
      content: "Hi! I'm Edumotion AI. Ask me anything — concepts, sums, summaries — I'll explain step by step.",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [lastReplyId, setLastReplyId] = useState(null);
  const [pdfBusy, setPdfBusy] = useState(false);

  const scrollRef = useRef(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, open]);

  const send = async () => {
    const text = input.trim();
    if (!text || loading) return;
    setInput("");
    const userId = `u-${Date.now()}`;
    setMessages((m) => [...m, { id: userId, role: "user", content: text }]);
    setLoading(true);
    try {
      const res = await api.post("/ai/chat", { message: text });
      const reply = res.data.reply;
      const aId = `a-${Date.now()}`;
      setLastReplyId(aId);
      setMessages((m) => [...m, { id: aId, role: "assistant", content: reply }]);
    } catch (e) {
      const detail = e?.response?.data?.detail;
      setMessages((m) => [
        ...m,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: typeof detail === "string" ? detail : "Sorry, I couldn't reach the AI right now. Please try again.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const downloadPDF = async (content) => {
    setPdfBusy(true);
    try {
      const res = await api.post(
        "/generate-pdf",
        { title: "Edumotion AI Notes", content },
        { responseType: "blob" }
      );
      const url = window.URL.createObjectURL(new Blob([res.data], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "Edumotion_Notes.pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success("PDF downloaded");
    } catch {
      toast.error("Could not generate PDF right now.");
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        data-testid="ai-fab-button"
        aria-label="Ask Edumotion AI"
        className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-40 flex items-center gap-2 bg-[#7B1E1E] hover:bg-[#631818] text-white h-12 px-4 md:px-5 rounded-full shadow-[0_12px_28px_rgba(123,30,30,0.28)] transition-transform hover:-translate-y-0.5 active:scale-95"
      >
        <Sparkles className="w-5 h-5 text-[#F5B400] shrink-0" />
        <span className="text-sm font-semibold whitespace-nowrap">Ask AI</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end md:justify-end" data-testid="ai-chat-panel">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div
            className="relative bg-white w-full md:w-[420px] md:m-6 rounded-t-[24px] md:rounded-[24px] shadow-2xl flex flex-col"
            style={{ maxHeight: "88vh", height: "620px" }}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E7E5E4]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#7B1E1E] flex items-center justify-center">
                  <Sparkles className="w-4 h-4 text-[#F5B400]" />
                </div>
                <div>
                  <div className="font-display font-bold text-[#292524] leading-tight">Edumotion AI</div>
                  <div className="text-[11px] text-[#78716C]">Step-by-step study helper</div>
                </div>
              </div>
              <button
                onClick={() => setOpen(false)}
                aria-label="Close AI chat"
                data-testid="ai-close-button"
                className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-[#78716C] hover:bg-[#F5F5F4]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
              {messages.map((m) => (
                <div key={m.id}>
                  <div
                    className={`max-w-[85%] text-sm leading-relaxed whitespace-pre-wrap ${
                      m.role === "user"
                        ? "ml-auto bg-[#7B1E1E] text-white rounded-2xl rounded-br-md px-4 py-2.5"
                        : "bg-[#F5F5F4] text-[#292524] rounded-2xl rounded-bl-md px-4 py-2.5"
                    }`}
                  >
                    {m.content}
                  </div>
                  {m.role === "assistant" && m.id === lastReplyId && (
                    <button
                      disabled={pdfBusy}
                      onClick={() => downloadPDF(m.content)}
                      className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#7B1E1E] hover:underline disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" /> {pdfBusy ? "Preparing PDF..." : "Download as PDF"}
                    </button>
                  )}
                </div>
              ))}
              {loading && (
                <div className="bg-[#F5F5F4] text-[#78716C] rounded-2xl rounded-bl-md px-4 py-2.5 max-w-[85%] flex items-center gap-2 text-sm">
                  <Loader2 className="w-4 h-4 animate-spin" /> Thinking...
                </div>
              )}
            </div>

            <div className="border-t border-[#E7E5E4] p-3 flex gap-2" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && send()}
                placeholder="Ask any topic or question..."
                data-testid="ai-chat-input"
                className="flex-1 px-4 py-2.5 rounded-full bg-[#F5F5F4] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7B1E1E] text-sm"
              />
              <button
                onClick={send}
                disabled={loading || !input.trim()}
                aria-label="Send message"
                data-testid="ai-send-button"
                className="bg-[#F5B400] hover:bg-[#D99E00] text-[#292524] w-11 h-11 rounded-full flex items-center justify-center disabled:opacity-50 shrink-0"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
