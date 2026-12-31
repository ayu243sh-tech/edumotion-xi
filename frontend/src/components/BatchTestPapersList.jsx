import { Link } from "react-router-dom";
import { ArrowRight, FileText } from "lucide-react";

/**
 * Clean unboxed-metadata grid of published test papers for enrolled students.
 * Shared between /tests hub and PortalBatch "Test Papers" tab.
 */
export default function BatchTestPapersList({ papers = [], attemptsByTest = {}, emptyText }) {
  if (!papers || papers.length === 0) {
    return (
      <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-10 text-center space-y-2">
        <div className="w-11 h-11 rounded-2xl bg-[#F5F5F4] text-[#78716C] flex items-center justify-center mx-auto">
          <FileText className="w-5 h-5" />
        </div>
        <div className="font-display font-bold text-base text-[#1C1917]">No test papers yet</div>
        <p className="text-sm text-[#78716C] max-w-sm mx-auto">
          {emptyText || "Your batch teachers haven't published a test paper yet."}
        </p>
      </div>
    );
  }

  return (
    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
      {papers.map((p) => {
        const att = attemptsByTest[p.id];
        const isGraded = att?.status === "graded";
        const isSubmitted = att?.status === "submitted";

        return (
          <Link
            key={p.id}
            to={`/tests/${p.id}`}
            className="group bg-white rounded-[20px] border border-[#E7E5E4] hover:border-[#7B1E1E] p-5 flex flex-col justify-between gap-4 transition-colors"
          >
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#78716C]">
                <span className="truncate">{p.batchName || p.batchId} · {p.subject}</span>
                <span
                  className={`font-semibold shrink-0 tabular-nums ${
                    isGraded
                      ? "text-[#0F766E]"
                      : isSubmitted
                      ? "text-[#92400E]"
                      : "text-[#7B1E1E]"
                  }`}
                >
                    {isGraded
                      ? `${att.totalScore}/${att.maxMarks}`
                      : isSubmitted
                      ? "Awaiting check"
                      : p.isBuiltInPyq
                      ? "PYQ Practice"
                      : "Ready"}
                  </span>
              </div>
              <h3 className="font-display font-bold text-base text-[#1C1917] leading-snug group-hover:text-[#7B1E1E] transition-colors">
                {p.title}
              </h3>
              <div className="text-xs font-mono-em text-[#78716C] tabular-nums">
                Sec A:{p.sectionACount || 0} · B:{p.sectionBCount || 0} · C:{p.sectionCCount || 0} · D:{p.sectionDCount || 0}
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-[#E7E5E4] text-xs">
              <span className="text-[#57534E] font-mono-em tabular-nums">
                {p.totalMarks} Marks · {p.durationMin > 0 ? `${p.durationMin} min` : "Untimed"}
              </span>
              <span className="font-semibold text-[#7B1E1E] inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                {isGraded ? "View result" : isSubmitted ? "View sheet" : p.isBuiltInPyq ? "Practice paper" : "Open paper"}
                <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
