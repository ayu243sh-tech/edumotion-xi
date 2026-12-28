import { Link, NavLink, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Sparkles, LayoutDashboard, User } from "lucide-react";
import { useAuth } from "@/lib/useAuth";
import { useActiveRole } from "@/lib/roleMode";

const BASE_NAV_ITEMS = [
  { to: "/", label: "Home", end: true },
  { to: "/search", label: "Search" },
  { to: "/batches", label: "Batches" },
  { to: "/live", label: "Live" },
];

export default function Header() {
  const navigate = useNavigate();
  const user = useAuth();
  const activeRole = useActiveRole(user);
  const initial = (user?.displayName || user?.email || "S").trim().charAt(0).toUpperCase();

  const navItems = [
    ...BASE_NAV_ITEMS,
    activeRole === "teacher"
      ? { to: "/teacher", label: "Teacher Panel" }
      : activeRole === "admin"
      ? { to: "/admin", label: "Admin" }
      : { to: "/portal", label: "My Batches" },
  ];

  return (
    <header className="sticky top-0 z-40 backdrop-blur-xl bg-[#FAF9F6]/90 border-b border-[#E7E5E4]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
        <Link to="/" className="flex items-center gap-2 whitespace-nowrap shrink-0" data-testid="logo-link">
          <div className="w-8 h-8 rounded-lg bg-[#7B1E1E] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-[#F5B400]" strokeWidth={2} />
          </div>
          <span className="font-display font-bold text-xl text-[#292524] whitespace-nowrap">
            Edu<span className="text-[#7B1E1E]">Motion</span> XI
          </span>
        </Link>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          {navItems.map(({ to, label, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 transition-colors ${
                  isActive ? "text-[#7B1E1E] font-semibold" : "text-[#57534E] hover:text-[#7B1E1E]"
                }`
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            onClick={() => navigate("/dashboard")}
            data-testid="header-dashboard-button"
            className="bg-[#7B1E1E] hover:bg-[#631818] text-white rounded-full px-4 sm:px-5 h-10 text-xs sm:text-sm whitespace-nowrap shrink-0"
          >
            <LayoutDashboard className="w-4 h-4 mr-1.5" />
            <span className="hidden sm:inline">My Dashboard</span>
            <span className="sm:hidden">Progress</span>
          </Button>
          <Link
            to="/profile"
            data-testid="header-profile-link"
            aria-label={user ? "My Student Profile" : "Sign in or view profile"}
            title={user ? `Profile (${user.displayName || user.email || "Student"})` : "Student Profile / Sign in"}
            className="w-10 h-10 rounded-full border border-[#E7E5E4] bg-white hover:border-[#7B1E1E] flex items-center justify-center overflow-hidden shrink-0 transition-colors"
          >
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || "Profile"}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : user ? (
              <span className="font-display font-bold text-sm text-[#7B1E1E]">{initial}</span>
            ) : (
              <User className="w-4 h-4 text-[#57534E]" />
            )}
          </Link>
        </div>
      </div>
    </header>
  );
}
