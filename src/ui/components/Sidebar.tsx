import { NavLink } from "react-router-dom";
import { BarChart3, Home, Library, Shapes, Settings, UserRound } from "lucide-react";
import { ProfileMenu } from "./ProfileMenu";

const navItems = [
  { to: "/", icon: Home, label: "Home", end: true },
  { to: "/genres", icon: Shapes, label: "Genres", end: false },
  { to: "/library", icon: Library, label: "Library", end: false },
  { to: "/stats", icon: BarChart3, label: "Your Cynora", end: false },
  { to: "/settings", icon: Settings, label: "Settings", end: false },
  { to: "/profile", icon: UserRound, label: "Profile", end: false },
];

/** Narrow, icon-forward rail. Labels appear as hover tooltips only. */
export function Sidebar() {
  return (
    <aside className="sidebar">
      <nav className="side-nav" aria-label="Main navigation">
        {navItems.map(({ to, icon: Icon, label, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) => `side-item${isActive ? " active" : ""}`}
            data-label={label}
            aria-label={label}
          >
            <Icon size={21} aria-hidden />
          </NavLink>
        ))}
      </nav>
      <div className="side-spacer" />
      <ProfileMenu />
    </aside>
  );
}
