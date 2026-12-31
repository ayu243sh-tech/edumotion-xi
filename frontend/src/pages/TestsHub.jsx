import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, FileText, Lock } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/useAuth";
import { InlineLogin } from "@/components/DoubtBox";
import {
  checkIsAdmin,
  fetchMyEnrollments,
  getMyTeacherProfile,
} from "@/lib/firestoreDb";
import {
  fetchMyTestAttempts,
  fetchPublishedTestsForBatches,
} from "@/lib/batchTestsDb";
import BatchTestPapersList from "@/components/BatchTestPapersList";
import { getPyqPapersForBatch } from "@/data/class12PyqPapers";

export default function TestsHub() {
  const user = useAuth();
  const [loading, setLoading] = useState(true);
  const [roleLabel, setRoleLabel] = useState("student"); // "student" | "teacher" | "admin"
  const [batches, setBatches] = useState([]); // [{ id, name }]
  const [papers, setPapers] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [selectedBatch, setSelectedBatch] = useState("all");
  const [selectedSubject, setSelectedSubject] = useState("all");

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    let alive = true;
    (async () => {
      setLoading(true);
      try {
        const [adminRes, teacherRes, enrRes, allBatchesRes, myAttRes] = await Promise.allSettled([
          checkIsAdmin(user),
          getMyTeacherProfile(user),
          fetchMyEnrollments(user.uid),
          api.get("/live/batches"),
          fetchMyTestAttempts(user.uid),
        ]);

        if (!alive) return;
        const isAdmin = adminRes.status === "fulfilled" && adminRes.value === true;
        const teacherProfile = teacherRes.status === "fulfilled" ? teacherRes.value : null;
        const enrollments = enrRes.status === "fulfilled" ? enrRes.value : [];
        const allCatalogBatches =
          allBatchesRes.status === "fulfilled" && Array.isArray(allBatchesRes.value?.data)
            ? allBatchesRes.value.data
            : [];
        const catalogNameMap = new Map(allCatalogBatches.map((b) => [b.id, b.name]));

        const activeEnr = enrollments.filter((e) => e.status === "accepted");
        let targetBatches = [];
        let role = "student";

        if (isAdmin) {
          role = "admin";
          targetBatches = allCatalogBatches.map((b) => ({ id: b.id, name: b.name || b.id }));
        } else if (teacherProfile && teacherProfile.active !== false && Array.isArray(teacherProfile.batchIds)) {
          role = "teacher";
          const ids = new Set([
            ...teacherProfile.batchIds,
            ...activeEnr.map((e) => e.batchId),
          ]);
          targetBatches = [...ids].map((id) => ({
            id,
            name: catalogNameMap.get(id) || activeEnr.find((e) => e.batchId === id)?.batchName || id,
          }));
        } else {
          targetBatches = activeEnr.map((e) => ({
            id: e.batchId,
            name: e.batchName || catalogNameMap.get(e.batchId) || e.batchId,
          }));
        }

        const uniqueBatches = [];
        const seen = new Set();
        for (const b of targetBatches) {
          if (b.id && !seen.has(b.id)) {
            seen.add(b.id);
            uniqueBatches.push(b);
          }
        }

        const loadedPapers =
          uniqueBatches.length > 0
            ? await fetchPublishedTestsForBatches(uniqueBatches.map((b) => b.id))
            : [];

        const existingKeys = new Set(
          loadedPapers.map(
            (p) => `${p.batchId}::${String(p.title || "").trim().toLowerCase()}`
          )
        );
        const mergedPapers = [...loadedPapers];
        for (const b of uniqueBatches) {
          for (const pyq of getPyqPapersForBatch(b.id)) {
            const normKey = `${b.id}::${String(pyq.title || "").trim().toLowerCase()}`;
            if (!existingKeys.has(normKey)) {
              existingKeys.add(normKey);
              mergedPapers.push({
                ...pyq,
                batchId: b.id,
                batchName: b.name || b.id,
              });
            }
          }
        }

        if (!alive) return;
        setRoleLabel(role);
        setBatches(uniqueBatches);
        setPapers(mergedPapers);
        setAttempts(myAttRes.status === "fulfilled" ? myAttRes.value : []);
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [user]);

  const attemptsByTest = useMemo(() => {
    const map = {};
    for (const a of attempts) {
      if (a.testId) map[a.testId] = a;
    }
    return map;
  }, [attempts]);

  const subjects = useMemo(() => {
    const set = new Set();
    for (const p of papers) {
      if (selectedBatch !== "all" && p.batchId !== selectedBatch) continue;
      if (p.subject) set.add(p.subject);
    }
    return [...set].sort();
  }, [papers, selectedBatch]);

  const filteredPapers = useMemo(
    () =>
      papers.filter((p) => {
        if (selectedBatch !== "all" && p.batchId !== selectedBatch) return false;
        if (selectedSubject !== "all" && p.subject !== selectedSubject) return false;
        return true;
      }),
    [papers, selectedBatch, selectedSubject]
  );

  const stats = useMemo(() => {
    let checked = 0;
    let awaiting = 0;
    for (const p of papers) {
      const a = attemptsByTest[p.id];
      if (a?.status === "graded") checked += 1;
      else if (a?.status === "submitted") awaiting += 1;
    }
    return { total: papers.length, checked, awaiting };
  }, [papers, attemptsByTest]);

  if (user === undefined) return null;

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-6 py-16">
        <div className="bg-white rounded-[22px] border border-[#E7E5E4] p-7 space-y-4">
          <div className="text-center space-y-1">
            <h1 className="font-display text-2xl font-bold text-[#1C1917]">Test Papers</h1>
            <p className="text-sm text-[#78716C]">
              Sign in with your enrolled account to access your batch question papers.
            </p>
          </div>
          <InlineLogin message="Test papers are exclusively available to enrolled batch students." />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8" data-testid="tests-hub-page">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono-em text-[#78716C]">
            {roleLabel === "admin"
              ? "Admin View · All Batches"
              : roleLabel === "teacher"
              ? "Teacher & Student View"
              : "Enrolled Batch Access"}
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1C1917] mt-1">
            Test Papers
          </h1>
          <p className="text-sm text-[#78716C] mt-1.5 max-w-2xl">
            Board-style question papers arranged into Sections A (MCQs), B (Very Short), C (Short), and D (Long) from your enrolled batches.
          </p>
        </div>

        {(roleLabel === "teacher" || roleLabel === "admin") && (
          <Link
            to="/teacher"
            className="inline-flex items-center gap-1.5 h-10 px-5 rounded-full bg-[#7B1E1E] hover:bg-[#611717] text-white text-sm font-semibold whitespace-nowrap"
          >
            Create Paper in Teacher Panel <ArrowRight className="w-4 h-4" />
          </Link>
        )}
      </div>

      {loading ? (
        <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-12 text-center text-sm text-[#78716C]">
          Loading your test papers…
        </div>
      ) : batches.length === 0 ? (
        <div className="bg-white rounded-[24px] border border-[#E7E5E4] p-10 sm:p-14 text-center max-w-xl mx-auto space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#FEF3C7] text-[#7B1E1E] flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="font-display text-2xl font-bold text-[#1C1917]">
            Enrolled Students Only
          </h2>
          <p className="text-sm text-[#78716C] leading-relaxed">
            Test papers are available exclusively to students enrolled in an EduMotion XI batch. Enrol in a batch or redeem your activation code to unlock your question papers.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to="/portal"
              className="inline-flex items-center gap-1.5 h-10 px-5 rounded-full bg-[#7B1E1E] hover:bg-[#611717] text-white text-sm font-semibold"
            >
              Go to My Batches <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/batches"
              className="inline-flex items-center gap-1.5 h-10 px-5 rounded-full border border-[#E7E5E4] bg-white hover:border-[#7B1E1E] text-[#44403C] text-sm font-semibold"
            >
              Explore Batches
            </Link>
          </div>
        </div>
      ) : (
        <>
          {/* Compact summary strip */}
          <div className="grid grid-cols-3 gap-3 sm:gap-4 max-w-xl">
            <div className="bg-white rounded-2xl border border-[#E7E5E4] px-4 py-3.5">
              <div className="font-display text-2xl font-bold text-[#1C1917] tabular-nums">{stats.total}</div>
              <div className="text-xs text-[#78716C]">Published</div>
            </div>
            <div className="bg-white rounded-2xl border border-[#E7E5E4] px-4 py-3.5">
              <div className="font-display text-2xl font-bold text-[#0F766E] tabular-nums">{stats.checked}</div>
              <div className="text-xs text-[#78716C]">Checked</div>
            </div>
            <div className="bg-white rounded-2xl border border-[#E7E5E4] px-4 py-3.5">
              <div className="font-display text-2xl font-bold text-[#92400E] tabular-nums">{stats.awaiting}</div>
              <div className="text-xs text-[#78716C]">Awaiting check</div>
            </div>
          </div>

          {/* Filter controls */}
          <div className="flex flex-wrap items-center gap-3">
            {batches.length > 1 && (
              <select
                value={selectedBatch}
                onChange={(e) => {
                  setSelectedBatch(e.target.value);
                  setSelectedSubject("all");
                }}
                className="h-10 px-4 rounded-full border border-[#E7E5E4] bg-white text-sm text-[#1C1917] outline-none focus:border-[#7B1E1E]"
              >
                <option value="all">All Enrolled Batches</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            )}

            {subjects.length > 1 && (
              <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F5F5F4] rounded-full border border-[#E7E5E4]">
                <button
                  type="button"
                  onClick={() => setSelectedSubject("all")}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                    selectedSubject === "all" ? "bg-white text-[#1C1917] shadow-xs" : "text-[#57534E]"
                  }`}
                >
                  All Subjects
                </button>
                {subjects.map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setSelectedSubject(sub)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                      selectedSubject === sub ? "bg-white text-[#1C1917] shadow-xs" : "text-[#57534E]"
                    }`}
                  >
                    {sub}
                  </button>
                ))}
              </div>
            )}
          </div>

          <BatchTestPapersList
            papers={filteredPapers}
            attemptsByTest={attemptsByTest}
            emptyText="Once your teacher publishes a Section A–D question paper for your batch, it will appear right here."
          />

          <div className="pt-2 flex items-center gap-2 text-xs text-[#78716C]">
            <FileText className="w-3.5 h-3.5" />
            <span>Every paper supports MCQs, Very Short, Short, Long Answers, and optional handwritten photo uploads.</span>
          </div>
        </>
      )}
    </div>
  );
}
