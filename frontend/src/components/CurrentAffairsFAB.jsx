import { useState, useEffect, useMemo } from "react";
import { Newspaper, X, RotateCw, Search as SearchIcon } from "lucide-react";
import { api } from "@/lib/api";

const PAGE_SIZE = 16;

export default function CurrentAffairsFAB() {
  const [open, setOpen] = useState(false);
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(false);
  const [flippedIdx, setFlippedIdx] = useState(null);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);

  useEffect(() => {
    if (open && cards.length === 0) {
      setLoading(true);
      api
        .get("/catalog/current-affairs")
        .then((r) => setCards(r.data || []))
        .finally(() => setLoading(false));
    }
  }, [open, cards.length]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cards;
    return cards.filter(
      (c) =>
        String(c.front || "").toLowerCase().includes(q) ||
        String(c.back || "").toLowerCase().includes(q)
    );
  }, [cards, query]);

  const shown = filtered.slice(0, limit);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        data-testid="current-affairs-fab-button"
        aria-label="Current Affairs Flashcards"
        className="fixed bottom-20 md:bottom-6 left-4 md:left-6 z-40 flex items-center justify-center md:justify-start gap-2 bg-[#F5B400] hover:bg-[#D99E00] text-[#292524] w-12 h-12 md:w-auto md:px-5 rounded-full shadow-[0_12px_28px_rgba(245,180,0,0.28)] transition-transform hover:-translate-y-0.5 active:scale-95"
      >
        <Newspaper className="w-5 h-5 shrink-0" />
        <span className="hidden md:inline text-sm font-semibold whitespace-nowrap">Current Affairs</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="bg-white w-full sm:max-w-4xl max-h-[88vh] rounded-t-[24px] sm:rounded-[24px] p-5 sm:p-6 flex flex-col relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <div className="text-xs text-[#78716C]">Quick Revision · {filtered.length} cards</div>
                <h2 className="font-display text-2xl font-bold mt-0.5">Current Affairs Flashcards</h2>
              </div>
              <button
                onClick={() => setOpen(false)}
                aria-label="Close current affairs"
                data-testid="current-affairs-close-button"
                className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-[#78716C] hover:bg-[#F5F5F4]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center bg-[#FAF9F6] border border-[#E7E5E4] rounded-full px-4 py-2 mb-4">
              <SearchIcon className="w-4 h-4 text-[#78716C] mr-2 shrink-0" />
              <input
                value={query}
                onChange={(e) => { setQuery(e.target.value); setLimit(PAGE_SIZE); setFlippedIdx(null); }}
                placeholder="Search current affairs..."
                className="flex-1 text-sm bg-transparent outline-none"
              />
            </div>

            <div className="flex-1 overflow-y-auto pr-1">
              {loading ? (
                <div className="text-center text-[#78716C] py-16 text-sm">Loading flashcards...</div>
              ) : shown.length === 0 ? (
                <div className="text-center text-[#78716C] py-16 text-sm">No matching cards found.</div>
              ) : (
                <>
                  <div className="grid sm:grid-cols-2 gap-3 sm:gap-4">
                    {shown.map((c, i) => (
                      <button
                        key={`ca-${i}-${c.front.slice(0, 20)}`}
                        onClick={() => setFlippedIdx(flippedIdx === i ? null : i)}
                        data-testid={`current-affairs-card-${i}`}
                        className={`text-left rounded-[18px] border p-5 min-h-[128px] transition-colors ${
                          flippedIdx === i
                            ? "bg-[#FEF3C7]/40 border-[#F5B400]"
                            : "bg-[#FAF9F6] border-[#E7E5E4] hover:border-[#7B1E1E]"
                        }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[11px] font-medium text-[#78716C]">
                            {flippedIdx === i ? "Answer" : "Tap for answer"}
                          </span>
                          <RotateCw className="w-3.5 h-3.5 text-[#78716C]" />
                        </div>
                        <div className="font-display text-sm sm:text-base leading-snug text-[#292524]">
                          {flippedIdx === i ? c.back : c.front}
                        </div>
                      </button>
                    ))}
                  </div>
                  {limit < filtered.length && (
                    <div className="text-center mt-5">
                      <button
                        onClick={() => setLimit((n) => n + PAGE_SIZE)}
                        className="border border-[#E7E5E4] hover:border-[#7B1E1E] text-sm font-semibold rounded-full px-6 py-2.5"
                      >
                        Load more ({filtered.length - limit} left)
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
