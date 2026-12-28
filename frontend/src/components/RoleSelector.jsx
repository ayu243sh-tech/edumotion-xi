import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  GraduationCap,
  Loader2,
  LogOut,
  Shield,
  UserCheck,
} from "lucide-react";
import {
  checkIsAdmin,
  getMyTeacherProfile,
  signOutAndTrack,
} from "@/lib/firestoreDb";
import { setActiveRole } from "@/lib/roleMode";

const CARD = "bg-white rounded-[20px] border border-[#E7E5E4] bento-shadow";

export default function RoleSelector({ user, onSelected }) {
  const navigate = useNavigate();
  const [checkingTeacher, setCheckingTeacher] = useState(false);
  const [deniedMsg, setDeniedMsg] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let active = true;
    if (!user) {
      setIsAdmin(false);
      return undefined;
    }
    checkIsAdmin(user)
      .then((ok) => { if (active) setIsAdmin(Boolean(ok)); })
      .catch(() => { if (active) setIsAdmin(false); });
    return () => { active = false; };
  }, [user]);

  const firstName = (user?.displayName || user?.email?.split("@")[0] || "Learner")
    .trim()
    .split(" ")[0];

  const pickStudent = () => {
    setDeniedMsg("");
    setActiveRole(user.uid, "student");
    if (onSelected) onSelected("student");
  };

  const pickTeacher = async () => {
    setDeniedMsg("");
    setCheckingTeacher(true);
    try {
      const profile = await getMyTeacherProfile(user);
      if (!profile) {
        setDeniedMsg(
          `Access Denied: "${user.email || "This account"}" is not listed as an active Teacher by the Admin. Please continue as Student, or ask the Admin to add your Gmail under Admin → Teachers.`
        );
        return;
      }
      setActiveRole(user.uid, "teacher");
      if (onSelected) onSelected("teacher", profile);
      else navigate("/teacher");
    } catch {
      setDeniedMsg(
        "Could not verify your Teacher status right now. Please check your connection and try again."
      );
    } finally {
      setCheckingTeacher(false);
    }
  };

  const pickAdmin = async () => {
    setDeniedMsg("");
    const ok = await checkIsAdmin(user).catch(() => false);
    if (!ok) {
      setIsAdmin(false);
      return;
    }
    setActiveRole(user.uid, "admin");
    if (onSelected) onSelected("admin");
    else navigate("/admin");
  };

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10 sm:py-14" data-testid="role-selector">
      <div className={`${CARD} p-6 sm:p-8`}>
        <div className="text-xs uppercase tracking-[0.2em] font-mono-em text-[#78716C]">
          Welcome, {firstName}
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#292524] mt-1.5">
          How would you like to continue?
        </h1>
        <p className="text-sm text-[#78716C] mt-1.5">
          Signed in as <b className="text-[#292524] break-all">{user?.email}</b>. Select your role to open the right dashboard.
        </p>

        <div className="grid sm:grid-cols-2 gap-4 mt-6">
          {/* Student option */}
          <button
            type="button"
            onClick={pickStudent}
            disabled={checkingTeacher}
            data-testid="role-btn-student"
            className="text-left group rounded-[20px] border-2 border-[#E7E5E4] hover:border-[#7B1E1E] hover:bg-[#7B1E1E]/[0.03] p-5 transition-all disabled:opacity-60"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#FDE68A]/70 text-[#7B1E1E] flex items-center justify-center mb-4">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div className="font-display text-lg font-bold text-[#292524] flex items-center justify-between gap-2">
              <span>I am a Student</span>
              <ArrowRight className="w-4 h-4 text-[#7B1E1E] transition-transform group-hover:translate-x-0.5" />
            </div>
            <p className="text-xs text-[#78716C] mt-1.5 leading-relaxed">
              Access your Digital EMX ID, enrolled batches, live classes, notes, homework, and doubts.
            </p>
          </button>

          {/* Teacher option */}
          <button
            type="button"
            onClick={pickTeacher}
            disabled={checkingTeacher}
            data-testid="role-btn-teacher"
            className="text-left group rounded-[20px] border-2 border-[#E7E5E4] hover:border-[#0F766E] hover:bg-[#0F766E]/[0.03] p-5 transition-all disabled:opacity-60"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#CCFBF1] text-[#0F766E] flex items-center justify-center mb-4">
              {checkingTeacher ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : (
                <UserCheck className="w-6 h-6" />
              )}
            </div>
            <div className="font-display text-lg font-bold text-[#292524] flex items-center justify-between gap-2">
              <span>{checkingTeacher ? "Verifying…" : "I am a Teacher"}</span>
              <ArrowRight className="w-4 h-4 text-[#0F766E] transition-transform group-hover:translate-x-0.5" />
            </div>
            <p className="text-xs text-[#78716C] mt-1.5 leading-relaxed">
              Listed faculty only. Manage your assigned batches, class schedule, notices, notes, and doubts.
            </p>
          </button>
        </div>

        {/* Access denied message when non-listed user clicks Teacher */}
        {deniedMsg && (
          <div
            role="alert"
            data-testid="teacher-access-denied"
            className="mt-5 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-4 flex items-start gap-3"
          >
            <AlertTriangle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-[#991B1B] leading-relaxed">
              <div className="font-semibold mb-0.5">Teacher access denied</div>
              {deniedMsg}
            </div>
          </div>
        )}

        {/* Discreet Admin entry visible ONLY to verified Admins */}
        {isAdmin && (
          <button
            type="button"
            onClick={pickAdmin}
            disabled={checkingTeacher}
            data-testid="role-btn-admin"
            className="mt-4 w-full flex items-center justify-between gap-3 rounded-2xl border border-[#E7E5E4] hover:border-[#292524] bg-[#FAF9F6] px-4 py-3 text-left transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#292524] text-[#F5B400] flex items-center justify-center shrink-0">
                <Shield className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#292524]">Admin Control Panel</div>
                <div className="text-[11px] text-[#78716C]">Manage students, teachers, enrolments &amp; activity</div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-[#292524] shrink-0" />
          </button>
        )}

        <div className="mt-6 pt-4 border-t border-[#E7E5E4] flex items-center justify-between gap-3">
          <span className="text-[11px] text-[#78716C]">
            You can switch role or account anytime.
          </span>
          <button
            type="button"
            onClick={() => signOutAndTrack(user)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7B1E1E] hover:underline shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" /> Switch account
          </button>
        </div>
      </div>
    </div>
  );
}
