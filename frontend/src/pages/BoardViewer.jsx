import { useEffect, useState } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { Loader2, Lock } from "lucide-react";
import { useAuth } from "@/lib/useAuth";
import { InlineLogin } from "@/components/DoubtBox";
import SmartboardAnnotator from "@/components/SmartboardAnnotator";
import { fetchSmartboardDoc } from "@/lib/smartboardDb";

export default function BoardViewer() {
  const { docId } = useParams();
  const navigate = useNavigate();
  const user = useAuth();
  const [docMeta, setDocMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (user === undefined) return;
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    fetchSmartboardDoc(docId)
      .then((d) => {
        if (!d) setError("This annotated board was not found or is private.");
        else setDocMeta(d);
      })
      .catch(() => setError("You don't have access to this board, or it has been set private by the teacher."))
      .finally(() => setLoading(false));
  }, [docId, user]);

  if (user === undefined || loading) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-[#7B1E1E]" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-[20px] border border-[#E7E5E4] bento-shadow p-7">
          <div className="flex items-center gap-2 text-[#7B1E1E] text-xs font-mono-em uppercase tracking-[0.16em] mb-2">
            <Lock className="w-3.5 h-3.5" /> Read-only Class Notes
          </div>
          <h1 className="font-display font-bold text-xl text-[#292524] mb-2">Sign in to view Teacher Board</h1>
          <InlineLogin message="Log in with your EduMotion account to open your teacher's annotated PDF notes." />
        </div>
      </div>
    );
  }

  if (error || !docMeta) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-[20px] border border-[#E7E5E4] bento-shadow p-7 text-center">
          <h1 className="font-display font-bold text-lg text-[#292524]">Board unavailable</h1>
          <p className="text-sm text-[#78716C] mt-2">{error || "Could not load this board."}</p>
          <Link to="/" className="inline-block mt-5 px-5 py-2.5 rounded-full bg-[#7B1E1E] hover:bg-[#631818] text-white text-xs font-semibold">
            Back to Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <SmartboardAnnotator
      docMeta={docMeta}
      user={user}
      readOnly={true}
      onBack={() => navigate(-1)}
    />
  );
}
