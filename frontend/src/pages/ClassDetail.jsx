import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams, Link } from "react-router-dom";
import { api } from "@/lib/api";
import {
  FlaskConical, Sigma, Globe2, BookOpen, Languages, Cpu,
  ArrowRight, ArrowLeft, Folder, FolderOpen, Search as SearchIcon, ChevronRight,
} from "lucide-react";

const ICONS = {
  science: FlaskConical,
  mathematics: Sigma,
  "social-science": Globe2,
  english: BookOpen,
  hindi: Languages,
  computer: Cpu,
};

function ChapterThumb({ src, alt, color }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return (
      <div
        className="w-full h-36 flex items-center justify-center"
        style={{ background: `linear-gradient(135deg, ${color || "#7B1E1E"}18, #FDE68A55)` }}
      >
        <BookOpen className="w-10 h-10 opacity-50" style={{ color: color || "#7B1E1E" }} strokeWidth={1.5} />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className="w-full h-36 object-cover bg-[#F5F5F4]"
    />
  );
}

export default function ClassDetail() {
  const { classId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedSubjectId = searchParams.get("subject") || "";

  const [subjects, setSubjects] = useState([]);
  const [chapters, setChapters] = useState([]);
  const [klass, setKlass] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [filterText, setFilterText] = useState("");

  useEffect(() => {
    setLoading(true);
    setError(false);
    setFilterText("");
    Promise.all([
      api.get("/catalog/classes"),
      api.get("/catalog/subjects", { params: { class_id: classId } }),
      api.get("/catalog/chapters", { params: { class_id: classId } }),
    ])
      .then(([c, s, ch]) => {
        const found = c.data.find((x) => x.id === classId);
        if (!found) {
          setError(true);
          return;
        }
        setKlass(found);
        setSubjects(s.data || []);
        setChapters(ch.data || []);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [classId]);

  const chaptersBySubject = useMemo(() => {
    return subjects.map((s) => ({
      ...s,
      chapters: chapters.filter((c) => c.subject_id === s.id),
    }));
  }, [subjects, chapters]);

  const activeSubject = useMemo(
    () => chaptersBySubject.find((s) => s.id === selectedSubjectId) || null,
    [chaptersBySubject, selectedSubjectId]
  );

  const visibleChapters = useMemo(() => {
    if (!activeSubject) return [];
    const q = filterText.trim().toLowerCase();
    if (!q) return activeSubject.chapters;
    return activeSubject.chapters.filter(
      (c) =>
        String(c.name || "").toLowerCase().includes(q) ||
        String(c.overview || "").toLowerCase().includes(q)
    );
  }, [activeSubject, filterText]);

  const openSubject = (subjectId) => {
    setFilterText("");
    setSearchParams({ subject: subjectId });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const backToFolders = () => {
    setFilterText("");
    setSearchParams({});
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-6 py-16">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-44 bg-white border border-[#E7E5E4] rounded-[20px] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !klass) {
    return (
      <div className="max-w-xl mx-auto px-6 py-20 text-center">
        <h1 className="font-display text-2xl font-bold">Class not found</h1>
        <p className="text-[#78716C] mt-2">Choose a class from the home screen to start learning.</p>
        <Link to="/" className="inline-flex items-center gap-2 mt-6 bg-[#7B1E1E] text-white text-sm font-semibold rounded-full px-6 py-3">
          <ArrowLeft className="w-4 h-4" /> Back to Home
        </Link>
      </div>
    );
  }

  // View 2: Inside a selected subject folder -> show its chapters
  if (activeSubject) {
    const Icon = ICONS[activeSubject.id] || BookOpen;
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 md:py-10" data-testid="subject-chapters-view">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-sm text-[#78716C]">
          <Link to="/" className="hover:text-[#7B1E1E] whitespace-nowrap">Home</Link>
          <ChevronRight className="w-4 h-4 shrink-0" />
          <button onClick={backToFolders} className="hover:text-[#7B1E1E] whitespace-nowrap">
            {klass.name}
          </button>
          <ChevronRight className="w-4 h-4 shrink-0" />
          <span className="text-[#292524] font-medium truncate">{activeSubject.name}</span>
        </nav>

        <div className="mt-5 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="flex items-start gap-4">
            <div
              className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 border border-[#E7E5E4]"
              style={{ background: `${activeSubject.color}15` }}
            >
              <FolderOpen className="w-7 h-7" style={{ color: activeSubject.color }} strokeWidth={1.7} />
            </div>
            <div>
              <div className="text-xs text-[#78716C]">
                {klass.name} · {activeSubject.chapters.length}{" "}
                {activeSubject.chapters.length === 1 ? "chapter" : "chapters"}
              </div>
              <h1 className="font-display text-3xl md:text-4xl font-bold mt-0.5 text-[#292524]">
                {activeSubject.name}
              </h1>
            </div>
          </div>

          <button
            onClick={backToFolders}
            className="self-start md:self-auto inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-full border border-[#E7E5E4] bg-white hover:border-[#7B1E1E] text-sm font-medium text-[#292524] transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" /> All subjects
          </button>
        </div>

        {/* Search inside subject */}
        {activeSubject.chapters.length > 0 && (
          <div className="mt-6 max-w-md flex items-center bg-white border border-[#E7E5E4] rounded-full pl-4 pr-4 py-2.5 focus-within:border-[#7B1E1E] transition-colors">
            <SearchIcon className="w-4 h-4 text-[#78716C] mr-2.5 shrink-0" />
            <input
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={`Search ${activeSubject.name} chapters...`}
              className="flex-1 text-sm bg-transparent outline-none"
            />
          </div>
        )}

        {/* Chapter cards */}
        <div className="mt-8">
          {activeSubject.chapters.length === 0 ? (
            <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-10 text-center">
              <div
                className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center mb-3"
                style={{ background: `${activeSubject.color}15` }}
              >
                <Icon className="w-6 h-6" style={{ color: activeSubject.color }} strokeWidth={1.6} />
              </div>
              <h2 className="font-display text-xl font-bold text-[#292524]">Chapters coming soon</h2>
              <p className="text-sm text-[#78716C] mt-1 max-w-md mx-auto">
                We are preparing structured notes, quizzes, and PYQs for {klass.name} {activeSubject.name}.
              </p>
              <button
                onClick={backToFolders}
                className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-[#7B1E1E] hover:underline"
              >
                <ArrowLeft className="w-4 h-4" /> Explore other subjects
              </button>
            </div>
          ) : visibleChapters.length === 0 ? (
            <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-8 text-center text-sm text-[#78716C]">
              No chapters match "{filterText}".
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {visibleChapters.map((ch, idx) => (
                <Link
                  key={ch.id}
                  to={`/chapter/${ch.id}`}
                  data-testid={`chapter-card-${ch.id}`}
                  className="group bg-white rounded-[20px] border border-[#E7E5E4] overflow-hidden hover:-translate-y-0.5 hover:border-[#7B1E1E]/40 transition-all bento-shadow flex flex-col"
                >
                  <ChapterThumb src={ch.thumbnail} alt={ch.name} color={activeSubject.color} />
                  <div className="p-5 flex-1 flex flex-col">
                    <div className="text-xs text-[#78716C] tabular-nums">
                      Chapter {String(idx + 1).padStart(2, "0")} · {ch.difficulty} · {ch.duration}
                    </div>
                    <h2 className="font-display font-semibold text-lg mt-1.5 text-[#292524] leading-snug">
                      {ch.name}
                    </h2>
                    {ch.overview && (
                      <p className="text-xs text-[#78716C] mt-2 line-clamp-2 leading-relaxed">
                        {ch.overview}
                      </p>
                    )}
                    <div className="mt-auto pt-4 inline-flex items-center text-[#7B1E1E] text-sm font-semibold">
                      Open chapter <ArrowRight className="w-4 h-4 ml-1 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // View 1: Subject folders for this class
  const totalChapters = chapters.length;
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 md:py-10" data-testid="class-detail-page">
      <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-[#78716C] hover:text-[#7B1E1E]">
        <ArrowLeft className="w-4 h-4" /> Back home
      </Link>

      <div className="mt-4">
        <div className="text-xs text-[#78716C]">
          {klass.tag} · {subjects.length} {subjects.length === 1 ? "subject" : "subjects"} · {totalChapters} chapters
        </div>
        <h1 className="font-display text-4xl md:text-5xl font-bold mt-1.5 text-[#292524]">
          {klass.name}
        </h1>
        <p className="text-[#78716C] mt-2 max-w-2xl">
          Open a subject folder to view its chapters, notes, quizzes, and PYQs.
        </p>
      </div>

      {chaptersBySubject.length === 0 ? (
        <div className="mt-10 bg-white rounded-[20px] border border-[#E7E5E4] p-10 text-center">
          <Folder className="w-10 h-10 text-[#78716C] mx-auto mb-3" strokeWidth={1.5} />
          <h2 className="font-display text-xl font-bold">Subjects coming soon</h2>
          <p className="text-sm text-[#78716C] mt-1">
            Study material for {klass.name} is being prepared. You can check available live batches in the meantime.
          </p>
          <Link
            to="/batches"
            className="inline-flex items-center gap-2 mt-5 bg-[#7B1E1E] text-white text-sm font-semibold rounded-full px-6 py-3"
          >
            View Batches <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
          {chaptersBySubject.map((s) => {
            const Icon = ICONS[s.id] || BookOpen;
            const count = s.chapters.length;
            const hasContent = count > 0;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => openSubject(s.id)}
                data-testid={`subject-folder-${s.id}`}
                className="group text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E1E] rounded-[20px]"
              >
                {/* Folder top tab */}
                <div
                  className="w-20 h-3.5 rounded-t-xl border border-b-0 border-[#E7E5E4] ml-4 transition-colors group-hover:border-[#7B1E1E]/40"
                  style={{ background: hasContent ? `${s.color}28` : "#F5F5F4" }}
                />
                {/* Folder body */}
                <div className="bg-white rounded-[20px] rounded-tl-md border border-[#E7E5E4] p-5 sm:p-6 transition-all group-hover:-translate-y-1 group-hover:border-[#7B1E1E]/40 bento-shadow flex flex-col min-h-[168px]">
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
                      style={{ background: `${s.color}18` }}
                    >
                      <Icon className="w-6 h-6" style={{ color: s.color }} strokeWidth={1.7} />
                    </div>
                    <Folder className="w-4 h-4 text-[#A8A29E] group-hover:text-[#7B1E1E] transition-colors shrink-0 mt-1" />
                  </div>

                  <div className="mt-5 font-display font-bold text-lg text-[#292524] leading-tight">
                    {s.name}
                  </div>
                  <div className="mt-auto pt-2 flex items-center justify-between text-xs text-[#78716C] tabular-nums">
                    <span>{hasContent ? `${count} ${count === 1 ? "chapter" : "chapters"}` : "Coming soon"}</span>
                    <ArrowRight className="w-4 h-4 text-[#7B1E1E] opacity-70 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
