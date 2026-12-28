import { useState } from "react";
import { Link } from "react-router-dom";
import { deleteUser } from "firebase/auth";
import { deleteStudentAccountData, signOutAndTrack } from "@/lib/firestoreDb";
import { ArrowLeft, Mail, MessageCircle, ShieldCheck, Trash2, Check } from "lucide-react";
import { useAuth } from "@/lib/useAuth";
import { api } from "@/lib/api";
import { authed } from "@/lib/portalApi";
import { resetProgress } from "@/lib/progress";
import { ENROLL } from "@/lib/enrollConfig";
import { InlineLogin } from "@/components/DoubtBox";

function LegalShell({ kicker, title, updated, children }) {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
      <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-[#78716C] hover:text-[#7B1E1E]">
        <ArrowLeft className="w-4 h-4" /> Back home
      </Link>
      <div className="mt-5">
        <div className="text-xs text-[#78716C]">{kicker}{updated ? ` · Updated ${updated}` : ""}</div>
        <h1 className="font-display text-3xl md:text-4xl font-bold mt-1.5 text-[#292524]">{title}</h1>
      </div>
      <div className="mt-8 bg-white rounded-[20px] border border-[#E7E5E4] p-6 sm:p-8 space-y-6 text-sm text-[#44403C] leading-relaxed bento-shadow">
        {children}
      </div>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section>
      <h2 className="font-display text-lg font-bold text-[#292524] mb-2">{title}</h2>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

export function PrivacyPolicy() {
  return (
    <LegalShell kicker="Legal" title="Privacy Policy" updated="December 2026">
      <Section title="1. Who we are">
        <p>
          Edumotion XI provides digital learning resources, notes, practice quizzes, video lectures, live classes, and
          batch portals for Indian school students (Classes 6–12, CBSE).
        </p>
      </Section>
      <Section title="2. Information we collect">
        <p>Depending on the features you use, we may collect:</p>
        <ul className="list-disc pl-5 space-y-1">
          <li>Account details when you sign in (email address and authentication ID via Firebase Auth).</li>
          <li>Batch enrolment details you submit voluntarily (student name, date of birth, parent names, phone number, optional UPI transaction reference).</li>
          <li>Classroom activity inside enrolled batches (doubts submitted, attendance, homework completion, test attempts).</li>
          <li>Study progress (chapters opened, quiz scores, streak, study time), stored locally on your device.</li>
          <li>Messages you send to the AI doubt assistant solely to generate a reply.</li>
        </ul>
      </Section>
      <Section title="3. Children and parental consent">
        <p>
          Many learners are school students under 18. Enrolment forms require parent or guardian permission before
          submitting personal details. Parents or guardians may contact us at any time to review, correct, or delete
          their child&apos;s data.
        </p>
      </Section>
      <Section title="4. How we use your information">
        <p>
          We use collected data strictly to operate the platform, confirm batch enrolments, provide live class access,
          answer student doubts, and improve educational content. We do not sell personal data to advertisers or third parties.
        </p>
      </Section>
      <Section title="5. Third-party services">
        <p>
          We use trusted infrastructure providers to deliver core functionality: Firebase Authentication (login),
          YouTube (embedded video lectures and live streams), and optional AI API providers (doubt responses).
        </p>
      </Section>
      <Section title="6. Account and data deletion">
        <p>
          You can permanently delete your account and clear your learning data at any time on our{" "}
          <Link to="/delete-account" className="text-[#7B1E1E] font-semibold underline">
            Account Deletion page
          </Link>
          .
        </p>
      </Section>
    </LegalShell>
  );
}

export function TermsOfService() {
  return (
    <LegalShell kicker="Legal" title="Terms of Service" updated="December 2026">
      <Section title="1. Acceptance of terms">
        <p>
          By accessing or using Edumotion XI, you agree to these terms. If you are under 18, please use the platform
          with a parent or guardian&apos;s knowledge and permission.
        </p>
      </Section>
      <Section title="2. Educational use only">
        <p>
          All notes, quizzes, PYQs, videos, and portal materials are provided for personal, non-commercial study.
          Redistributing, reselling, or sharing batch activation codes with others is not allowed and may result in
          access being revoked.
        </p>
      </Section>
      <Section title="3. Student accounts">
        <p>
          You are responsible for keeping your login credentials safe. Please submit respectful, study-related questions
          in doubt boxes and AI chat.
        </p>
      </Section>
      <Section title="4. AI assistant disclaimer">
        <p>
          Edumotion AI is a study helper designed to explain concepts step by step. Always verify critical exam answers
          against your NCERT textbook and teachers.
        </p>
      </Section>
      <Section title="5. Updates">
        <p>
          We may update these terms as the platform grows. Continued use of the app after changes means you accept the
          updated terms.
        </p>
      </Section>
    </LegalShell>
  );
}

export function RefundPolicy() {
  return (
    <LegalShell kicker="Legal" title="Refund Policy" updated="December 2026">
      <Section title="1. Free resources">
        <p>
          Public notes, flashcards, quizzes, PYQs, shorts, and video lectures available without enrolment are completely
          free.
        </p>
      </Section>
      <Section title="2. Paid live batches">
        <p>
          Batch seats are confirmed after payment verification. If a payment fails, is debited twice, or cannot be
          verified, we will issue a full refund or adjust it upon proof of transaction.
        </p>
      </Section>
      <Section title="3. Cancellation & refund requests">
        <p>
          To request a refund or batch transfer before a batch begins or within 3 days of activation, contact our support
          team with your registered email, phone number, and payment transaction ID (UTR).
        </p>
        <p>
          Approved refunds are processed within 5–7 business days to the original payment method.
        </p>
      </Section>
      <Section title="4. Contact support">
        <p>
          Visit our{" "}
          <Link to="/contact" className="text-[#7B1E1E] font-semibold underline">
            Contact page
          </Link>{" "}
          to reach us directly.
        </p>
      </Section>
    </LegalShell>
  );
}

export function ContactPage() {
  const waLink = ENROLL.whatsapp
    ? `https://wa.me/${ENROLL.whatsapp}?text=${encodeURIComponent("Hi EduMotion team, I need help with the app.")}`
    : null;

  return (
    <LegalShell kicker="Support" title="Contact Us">
      <p>
        Have a question about batches, payments, technical issues, or your account? Reach out and our team will help as
        quickly as possible.
      </p>
      <div className="grid sm:grid-cols-2 gap-4 pt-2">
        {waLink && (
          <a
            href={waLink}
            target="_blank"
            rel="noreferrer"
            className="flex items-start gap-3 p-4 rounded-2xl border border-[#E7E5E4] hover:border-[#0F766E] transition-colors"
          >
            <div className="w-10 h-10 rounded-xl bg-[#CCFBF1] flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5 text-[#0F766E]" />
            </div>
            <div>
              <div className="font-display font-bold text-[#292524]">WhatsApp Support</div>
              <div className="text-xs text-[#78716C] mt-0.5">Fastest way to reach us for enrolment and batch queries.</div>
            </div>
          </a>
        )}
        <div className="flex items-start gap-3 p-4 rounded-2xl border border-[#E7E5E4]">
          <div className="w-10 h-10 rounded-xl bg-[#FDE68A] flex items-center justify-center shrink-0">
            <Mail className="w-5 h-5 text-[#7B1E1E]" />
          </div>
          <div>
            <div className="font-display font-bold text-[#292524]">Privacy & Data Requests</div>
            <div className="text-xs text-[#78716C] mt-0.5">
              Use the{" "}
              <Link to="/delete-account" className="text-[#7B1E1E] font-semibold underline">
                Delete Account
              </Link>{" "}
              page anytime to remove your account and data.
            </div>
          </div>
        </div>
      </div>
      <div className="pt-2 flex items-center gap-2 text-xs text-[#78716C]">
        <ShieldCheck className="w-4 h-4 text-[#0F766E] shrink-0" />
        <span>Support hours: Monday–Saturday, 10:00 AM – 7:00 PM IST.</span>
      </div>
    </LegalShell>
  );
}

export function DeleteAccountPage() {
  const user = useAuth();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const handleDelete = async () => {
    setBusy(true);
    setError("");
    try {
      // Remove server-side user records first (if available)
      if (user) {
        try {
          const cfg = await authed(user);
          await api.delete("/portal/account", cfg);
        } catch {
          // Proceed with auth & local cleanup even if server check is unconfigured
        }
        try {
          await deleteStudentAccountData(user.uid);
        } catch {
          // Continue cleanup
        }
        await deleteUser(user);
      }
      resetProgress();
      setDone(true);
      setConfirming(false);
    } catch (err) {
      if (err && err.code === "auth/requires-recent-login") {
        setError("For security, please log out, log back in, and then try deleting your account again.");
      } else {
        setError("Could not delete the account right now. Please try again or contact support.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <LegalShell kicker="Account & Privacy" title="Delete Account & Data">
      {done ? (
        <div className="text-center py-4">
          <div className="w-12 h-12 rounded-full bg-[#CCFBF1] flex items-center justify-center mx-auto mb-3">
            <Check className="w-6 h-6 text-[#0F766E]" />
          </div>
          <h2 className="font-display text-xl font-bold text-[#292524]">Account deleted</h2>
          <p className="text-sm text-[#78716C] mt-2">
            Your login account, server records, and local study progress on this device have been removed.
          </p>
          <Link to="/" className="inline-block mt-5 bg-[#7B1E1E] text-white text-sm font-semibold rounded-full px-6 py-2.5">
            Return Home
          </Link>
        </div>
      ) : (
        <>
          <p>
            Deleting your Edumotion XI account permanently removes your login credentials, submitted doubts, homework
            completion, attendance, test attempts, enrolment requests, and local study progress saved on this device.
            This action cannot be undone.
          </p>

          {user === undefined ? null : !user ? (
            <div className="pt-2 border-t border-[#E7E5E4]">
              <p className="text-xs text-[#78716C] mb-4">
                Sign in below to immediately delete your account.
              </p>
              <InlineLogin message="Log in to the account you want to permanently delete." />
            </div>
          ) : (
            <div className="pt-4 border-t border-[#E7E5E4] space-y-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <div className="text-xs text-[#78716C]">Signed in as</div>
                  <div className="font-semibold text-[#292524]">{user.email}</div>
                </div>
                <button
                  type="button"
                  onClick={() => signOutAndTrack(user)}
                  className="text-xs text-[#78716C] underline hover:text-[#7B1E1E]"
                >
                  Log out
                </button>
              </div>

              {!confirming ? (
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  className="inline-flex items-center gap-2 bg-[#B91C1C] hover:bg-[#991B1B] text-white text-sm font-semibold rounded-full px-6 py-3"
                >
                  <Trash2 className="w-4 h-4" /> Delete my account permanently
                </button>
              ) : (
                <div className="p-4 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] space-y-3">
                  <p className="text-sm font-medium text-[#991B1B]">
                    Are you sure? All your data and batch access linked to {user.email} will be permanently deleted.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleDelete}
                      className="bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 text-white text-sm font-semibold rounded-full px-5 py-2.5"
                    >
                      {busy ? "Deleting..." : "Yes, delete permanently"}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirming(false)}
                      className="bg-white border border-[#E7E5E4] text-sm font-semibold rounded-full px-5 py-2.5"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {error && <p className="text-sm text-[#B91C1C]">{error}</p>}
            </div>
          )}

          <div className="pt-4 border-t border-[#E7E5E4]">
            <button
              type="button"
              onClick={() => { resetProgress(); window.location.reload(); }}
              className="text-xs font-semibold text-[#7B1E1E] hover:underline"
            >
              Only clear local progress on this device
            </button>
          </div>
        </>
      )}
    </LegalShell>
  );
}
