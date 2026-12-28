import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  Clock,
  ExternalLink,
  PlayCircle,
  Radio,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/useAuth";
import { InlineLogin } from "@/components/DoubtBox";
import {
  checkIsAdmin,
  fetchBatchClasses,
  fetchMyEnrollments,
  fmtScheduled,
  getMyTeacherProfile,
} from "@/lib/firestoreDb";
import { useActiveRole } from "@/lib/roleMode";
import { fmtDateTime } from "@/lib/liveTime";
import { pget } from "@/lib/portalApi";

function isSafeHttpUrl(url) {
  return typeof url === "string" && /^https?:\/\//i.test(url.trim());
}

function getYoutubeId(url) {
  if (!url || typeof url !== "string") return null;
  const match = url
    .trim()
    .match(/(?:v=|youtu\.be\/|shorts\/|live\/|embed\/)([A-Za-z0-9_-]{11})/);
  return match ? match[1] : null;
}

function parseTimeMs(iso) {
  if (!iso) return Number.POSITIVE_INFINITY;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
}

function normalizeStatus(status) {
  const s = String(status || "").toLowerCase();
  if (s === "live") return "live";
  if (s === "completed" || s === "ended") return "ended";
  if (s === "cancelled") return "cancelled";
  return "upcoming";
}

function StatusLabel({ status }) {
  if (status === "live") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B91C1C]">
        <Radio className="w-3.5 h-3.5" /> Live now
      </span>
    );
  }
  if (status === "ended") {
    return <span className="text-xs font-semibold text-[#0F766E]">Recording</span>;
  }
  if (status === "cancelled") {
    return <span className="text-xs font-semibold text-[#78716C]">Cancelled</span>;
  }
  return <span className="text-xs font-semibold text-[#92400E]">Upcoming</span>;
}

function ClassCard({ c, isPlaying, onTogglePlay }) {
  const ytId = getYoutubeId(c.youtubeUrl);
  const timeLabel = c.source === "firestore" ? fmtScheduled(c.start) : fmtDateTime(c.start);
  const status = normalizeStatus(c.status);

  return (
    <div
      data-testid={`live-card-${c.id}`}
      className="bg-white rounded-[20px] border border-[#E7E5E4] hover:border-[#7B1E1E]/50 overflow-hidden transition-colors"
    >
      <div className="p-6 flex flex-col justify-between gap-4 h-full">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#78716C] font-medium truncate">
              {c.batchName} · {c.subject}
            </span>
            <StatusLabel status={status} />
          </div>

          <h3 className="font-display font-bold text-lg text-[#1C1917] leading-snug mt-2">
            {c.title}
          </h3>

          {c.description && (
            <p className="text-sm text-[#57534E] mt-1.5 line-clamp-2 leading-relaxed">
              {c.description}
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#78716C] tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 shrink-0" /> {timeLabel}
            </span>
            {c.duration_min ? <span>· {c.duration_min} min</span> : null}
            {c.teacherName ? <span>· {c.teacherName}</span> : null}
          </div>
        </div>

        <div className="pt-3 border-t border-[#E7E5E4] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {ytId ? (
              <button
                type="button"
                onClick={() => onTogglePlay(c.id)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold bg-[#7B1E1E] hover:bg-[#611717] text-white rounded-full px-4 py-2 whitespace-nowrap transition-colors"
              >
                <PlayCircle className="w-3.5 h-3.5" />
                {isPlaying ? "Hide Video" : status === "live" ? "Join Live" : status === "ended" ? "Watch Recording" : "Watch Here"}
              </button>
            ) : c.source === "legacy" ? (
              <Link
                to={`/live/${c.id}`}
                className="inline-flex items-center gap-1.5 text-xs font-semibold bg-[#7B1E1E] hover:bg-[#611717] text-white rounded-full px-4 py-2 whitespace-nowrap transition-colors"
              >
                <PlayCircle className="w-3.5 h-3.5" />
                {status === "live" ? "Join Live" : "Open Class"}
              </Link>
            ) : (
              <Link
                to={`/portal/${c.batchId}?tab=classes`}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7B1E1E] hover:underline whitespace-nowrap"
              >
                Open Classroom <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}

            {isSafeHttpUrl(c.youtubeUrl) && (
              <a
                href={c.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold border border-[#E7E5E4] hover:border-[#7B1E1E] text-[#1C1917] rounded-full px-3.5 py-2 whitespace-nowrap transition-colors"
              >
                YouTube <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>

          <Link
            to={`/portal/${c.batchId}?tab=classes`}
            className="text-xs font-medium text-[#78716C] hover:text-[#7B1E1E] whitespace-nowrap"
          >
            Classroom →
          </Link>
        </div>
      </div>

      {isPlaying && ytId && (
        <div className="border-t border-[#E7E5E4] bg-black aspect-video w-full">
          <iframe
            title={c.title}
            src={`https://www.youtube-nocookie.com/embed/${ytId}?rel=0`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="w-full h-full border-0"
          />
        </div>
      )}
    </div>
  );
}

function Section({ title, subtitle, items, playingId, onTogglePlay }) {
  if (items.length === 0) return null;
  return (
    <section className="mb-12">
      <div className="mb-5">
        <p className="text-xs font-medium text-[#78716C]">{subtitle}</p>
        <h2 className="font-display text-2xl font-bold text-[#1C1917] mt-0.5">{title}</h2>
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {items.map((c) => (
          <ClassCard
            key={`${c.source}_${c.id}`}
            c={c}
            isPlaying={playingId === c.id}
            onTogglePlay={onTogglePlay}
          />
        ))}
      </div>
    </section>
  );
}

export default function LiveClasses() {
  const user = useAuth();
  const activeRole = useActiveRole(user);

  const [loading, setLoading] = useState(true);
  const [allowedBatches, setAllowedBatches] = useState([]);
  const [classes, setClasses] = useState([]);
  const [batchFilter, setBatchFilter] = useState("all");
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [playingId, setPlayingId] = useState(null);
  const [scopeLabel, setScopeLabel] = useState("");

  const load = useCallback(async () => {
    if (!user) {
      setAllowedBatches([]);
      setClasses([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [enrRes, meRes, catRes, legacyRes, teacherRes, adminRes] = await Promise.allSettled([
        fetchMyEnrollments(user.uid),
        pget(user, "/portal/me"),
        api.get("/live/batches"),
        api.get("/live/classes"),
        getMyTeacherProfile(user),
        checkIsAdmin(user),
      ]);

      const catalogList =
        catRes.status === "fulfilled" && Array.isArray(catRes.value?.data)
          ? catRes.value.data
          : [];
      const catalogMap = new Map(catalogList.map((b) => [b.id, b]));

      const enrollments = enrRes.status === "fulfilled" ? enrRes.value : [];
      const meData = meRes.status === "fulfilled" ? meRes.value : { memberships: [] };
      const teacher = teacherRes.status === "fulfilled" ? teacherRes.value : null;
      const isAdmin = adminRes.status === "fulfilled" ? Boolean(adminRes.value) : false;

      // Determine strictly allowed batches based on active role
      const batchMap = new Map();
      const addBatch = (bid, fallbackName = "") => {
        if (!bid || batchMap.has(bid)) return;
        const meta = catalogMap.get(bid);
        batchMap.set(bid, {
          id: bid,
          name: meta?.name || fallbackName || bid,
          classLevel: meta?.class_level ? `Class ${meta.class_level}` : "",
        });
      };

      if (activeRole === "teacher" && teacher?.active && Array.isArray(teacher.batchIds)) {
        for (const bid of teacher.batchIds) addBatch(bid);
        setScopeLabel("Showing live classes for your assigned teaching batches only.");
      } else if (activeRole === "admin" && isAdmin) {
        for (const b of catalogList) addBatch(b.id, b.name);
        setScopeLabel("Admin view: showing live classes across all batches.");
      } else {
        // Strictly student's enrolled batches only
        for (const r of enrollments) {
          if (r.status === "accepted" && r.batchId) addBatch(r.batchId, r.batchName);
        }
        for (const m of meData?.memberships || []) {
          if (m.batch_id) addBatch(m.batch_id, m.batch_name);
        }
        setScopeLabel("Showing live classes strictly for your enrolled batch.");
      }

      const batches = [...batchMap.values()];
      setAllowedBatches(batches);
      const allowedIds = new Set(batches.map((b) => b.id));

      if (allowedIds.size === 0) {
        setClasses([]);
        return;
      }

      // Fetch Firestore classes strictly for allowed batch IDs
      const fsResults = await Promise.allSettled(
        batches.map(async (b) => {
          const rows = await fetchBatchClasses(b.id);
          return rows.map((r) => ({
            id: r.id,
            source: "firestore",
            batchId: b.id,
            batchName: b.name,
            subject: r.subject || "General",
            title: r.title || "Live Class",
            description: r.description || "",
            start: r.scheduledAt || "",
            duration_min: null,
            youtubeUrl: r.youtubeUrl || "",
            teacherName: r.teacherName || "",
            status: normalizeStatus(r.status),
          }));
        })
      );

      const merged = [];
      for (const res of fsResults) {
        if (res.status === "fulfilled") merged.push(...res.value);
      }

      // Include legacy classes strictly scoped to allowedIds
      const legacyList =
        legacyRes.status === "fulfilled" && Array.isArray(legacyRes.value?.data)
          ? legacyRes.value.data
          : [];
      for (const lc of legacyList) {
        if (!lc.batch_id || !allowedIds.has(lc.batch_id)) continue;
        const b = batchMap.get(lc.batch_id);
        merged.push({
          id: lc.id,
          source: "legacy",
          batchId: lc.batch_id,
          batchName: b?.name || lc.batch_id,
          subject: lc.subject || "General",
          title: lc.title || "Live Class",
          description: "",
          start: lc.start || "",
          duration_min: lc.duration_min || null,
          youtubeUrl: "",
          teacherName: "",
          status: normalizeStatus(lc.status),
        });
      }

      merged.sort((a, b) => {
        if (a.status === "live" && b.status !== "live") return -1;
        if (b.status === "live" && a.status !== "live") return 1;
        return parseTimeMs(a.start) - parseTimeMs(b.start);
      });

      setClasses(merged);
    } finally {
      setLoading(false);
    }
  }, [user, activeRole]);

  useEffect(() => {
    if (user !== undefined) load();
  }, [user, load]);

  const subjects = useMemo(() => {
    const s = new Set();
    for (const c of classes) {
      if (batchFilter !== "all" && c.batchId !== batchFilter) continue;
      if (c.subject) s.add(c.subject);
    }
    return [...s];
  }, [classes, batchFilter]);

  const visible = useMemo(() => {
    return classes.filter((c) => {
      const okBatch = batchFilter === "all" || c.batchId === batchFilter;
      const okSubj = subjectFilter === "all" || c.subject === subjectFilter;
      return okBatch && okSubj;
    });
  }, [classes, batchFilter, subjectFilter]);

  const live = visible.filter((c) => c.status === "live");
  const upcoming = visible.filter((c) => c.status === "upcoming");
  const ended = visible.filter((c) => c.status === "ended");

  const togglePlay = (id) => setPlayingId((prev) => (prev === id ? null : id));

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-6 py-10 pb-16" data-testid="live-classes-page">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-[#E7E5E4]">
        <div>
          <p className="text-xs font-medium text-[#78716C] tracking-wide">Live Classes</p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1C1917] mt-1">
            Learn live. Revise anytime.
          </h1>
          {user && !loading && scopeLabel && (
            <p className="text-sm text-[#57534E] mt-1.5">{scopeLabel}</p>
          )}
        </div>
        {user && allowedBatches.length > 0 && (
          <Link
            to="/portal"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7B1E1E] border border-[#E7E5E4] bg-white rounded-full px-4 py-2 hover:border-[#7B1E1E] whitespace-nowrap transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5" /> Open My Batches
          </Link>
        )}
      </div>

      {user === undefined || loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5 mt-8">
          {[0, 1, 2].map((i) => (
            <div key={i} className="bg-white rounded-[20px] border border-[#E7E5E4] h-48 animate-pulse" />
          ))}
        </div>
      ) : !user ? (
        <div className="bg-white rounded-[22px] border border-[#E7E5E4] p-7 mt-8 max-w-xl">
          <h2 className="font-display text-xl font-bold text-[#1C1917] mb-1">
            Sign in to view your batch live classes
          </h2>
          <p className="text-sm text-[#57534E] mb-5">
            Live classes are private to each enrolled batch. Sign in with your enrolled Gmail account to see your schedule and recordings.
          </p>
          <InlineLogin message="Sign in with Google to continue." />
        </div>
      ) : allowedBatches.length === 0 ? (
        <div className="bg-white rounded-[22px] border border-[#E7E5E4] p-10 mt-8 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#FDE68A]/70 text-[#7B1E1E] flex items-center justify-center mx-auto">
            <CalendarClock className="w-6 h-6" />
          </div>
          <h2 className="font-display text-xl font-bold text-[#1C1917] mt-4">
            No enrolled batch yet
          </h2>
          <p className="text-sm text-[#57534E] max-w-md mx-auto mt-1.5">
            Once you enrol in a batch or unlock it with your 8-character code, only your batch&apos;s live classes and recordings will appear here.
          </p>
          <div className="flex flex-wrap justify-center gap-3 mt-6">
            <Link
              to="/portal"
              className="bg-[#7B1E1E] hover:bg-[#611717] text-white text-sm font-semibold rounded-full px-6 py-2.5 whitespace-nowrap transition-colors"
            >
              Enter Batch Code
            </Link>
            <Link
              to="/batches"
              className="border border-[#E7E5E4] hover:border-[#7B1E1E] text-[#1C1917] text-sm font-semibold rounded-full px-6 py-2.5 whitespace-nowrap transition-colors"
            >
              Explore Batches
            </Link>
          </div>
        </div>
      ) : (
        <>
          {/* Batch & Subject filters (only shown for user's own allowed batches) */}
          {(allowedBatches.length > 1 || subjects.length > 1) && (
            <div className="flex flex-wrap items-center justify-between gap-3 mt-6 mb-8">
              {allowedBatches.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => { setBatchFilter("all"); setSubjectFilter("all"); }}
                    className={`text-xs font-semibold rounded-full px-4 py-2 whitespace-nowrap transition-colors ${
                      batchFilter === "all"
                        ? "bg-[#7B1E1E] text-white"
                        : "bg-white border border-[#E7E5E4] hover:border-[#7B1E1E]"
                    }`}
                  >
                    All my batches
                  </button>
                  {allowedBatches.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => { setBatchFilter(b.id); setSubjectFilter("all"); }}
                      className={`text-xs font-semibold rounded-full px-4 py-2 whitespace-nowrap transition-colors ${
                        batchFilter === b.id
                          ? "bg-[#7B1E1E] text-white"
                          : "bg-white border border-[#E7E5E4] hover:border-[#7B1E1E]"
                      }`}
                    >
                      {b.name}
                    </button>
                  ))}
                </div>
              )}

              {subjects.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {["all", ...subjects].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSubjectFilter(s)}
                      className={`text-xs font-semibold rounded-full px-3.5 py-1.5 whitespace-nowrap transition-colors ${
                        subjectFilter === s
                          ? "bg-[#1C1917] text-white"
                          : "bg-white text-[#57534E] border border-[#E7E5E4] hover:border-[#1C1917]"
                      }`}
                    >
                      {s === "all" ? "All subjects" : s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className={allowedBatches.length > 1 || subjects.length > 1 ? "" : "mt-8"}>
            {visible.length === 0 ? (
              <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-10 text-center">
                <h2 className="font-display text-lg font-bold text-[#1C1917]">
                  No live classes scheduled for your batch yet
                </h2>
                <p className="text-sm text-[#57534E] mt-1">
                  When your teachers schedule a class for {allowedBatches.map((b) => b.name).join(", ")}, it will appear right here.
                </p>
                <Link
                  to={`/portal/${allowedBatches[0].id}`}
                  className="inline-flex items-center gap-1.5 mt-5 bg-[#7B1E1E] hover:bg-[#611717] text-white text-sm font-semibold rounded-full px-5 py-2.5 whitespace-nowrap transition-colors"
                >
                  Open Batch Classroom <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            ) : (
              <>
                <Section
                  subtitle="Live right now"
                  title="Happening now"
                  items={live}
                  playingId={playingId}
                  onTogglePlay={togglePlay}
                />
                <Section
                  subtitle="Coming up"
                  title="Upcoming classes"
                  items={upcoming}
                  playingId={playingId}
                  onTogglePlay={togglePlay}
                />
                <Section
                  subtitle="Recordings"
                  title="Completed classes"
                  items={ended}
                  playingId={playingId}
                  onTogglePlay={togglePlay}
                />
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
