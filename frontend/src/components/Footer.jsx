import { Link } from "react-router-dom";
import { Sparkles } from "lucide-react";

export default function Footer() {
  return (
    <footer className="border-t border-[#E7E5E4] bg-[#FAF9F6] mt-20 pb-20 md:pb-0" data-testid="site-footer">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 md:py-16 grid sm:grid-cols-2 md:grid-cols-12 gap-10">
        <div className="md:col-span-5">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-10 h-10 rounded-xl bg-[#7B1E1E] flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-[#F5B400]" />
            </div>
            <div className="font-display text-2xl font-bold">
              EduMotion <span className="font-mono-em text-sm text-[#78716C]">XI</span>
            </div>
          </div>
          <p className="text-sm text-[#78716C] max-w-md leading-relaxed">
            A focused, distraction-free learning home for Indian school students. Notes, videos, PYQs, quizzes, live classes, and AI doubts in one calm space.
          </p>
        </div>

        <div className="md:col-span-2">
          <div className="text-xs font-semibold text-[#78716C] mb-3">Learn</div>
          <ul className="space-y-2 text-sm text-[#44403C]">
            <li><Link className="hover:text-[#7B1E1E]" to="/class/class-8">Class 8</Link></li>
            <li><Link className="hover:text-[#7B1E1E]" to="/class/class-9">Class 9</Link></li>
            <li><Link className="hover:text-[#7B1E1E]" to="/class/class-10">Class 10</Link></li>
            <li><Link className="hover:text-[#7B1E1E]" to="/class/class-11">Class 11</Link></li>
            <li><Link className="hover:text-[#7B1E1E]" to="/class/class-12">Class 12</Link></li>
          </ul>
        </div>

        <div className="md:col-span-2">
          <div className="text-xs font-semibold text-[#78716C] mb-3">Explore</div>
          <ul className="space-y-2 text-sm text-[#44403C]">
            <li><Link className="hover:text-[#7B1E1E]" to="/batches">Batches</Link></li>
            <li><Link className="hover:text-[#7B1E1E]" to="/live">Live Classes</Link></li>
            <li><Link className="hover:text-[#7B1E1E]" to="/teachers">Teachers</Link></li>
            <li><Link className="hover:text-[#7B1E1E]" to="/contact">Contact Us</Link></li>
          </ul>
        </div>

        <div className="md:col-span-3">
          <div className="text-xs font-semibold text-[#78716C] mb-3">Legal & Account</div>
          <ul className="space-y-2 text-sm text-[#44403C]">
            <li><Link className="hover:text-[#7B1E1E]" to="/privacy-policy">Privacy Policy</Link></li>
            <li><Link className="hover:text-[#7B1E1E]" to="/terms">Terms of Service</Link></li>
            <li><Link className="hover:text-[#7B1E1E]" to="/refund-policy">Refund Policy</Link></li>
            <li><Link className="hover:text-[#7B1E1E]" to="/delete-account">Delete Account</Link></li>
          </ul>
        </div>
      </div>

      <div className="border-t border-[#E7E5E4]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#78716C]">
          <div>© {new Date().getFullYear()} EduMotion XI. Crafted for calm learners.</div>
          <div>India</div>
        </div>
      </div>
    </footer>
  );
}
