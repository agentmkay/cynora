import { NavLink } from "react-router-dom";
import { Home, Library, Search, Settings, UserRound } from "lucide-react";
import { BRAND } from "../theme/theme";
import { ProfileMenu } from "./ProfileMenu";

const navItems = [
  { to: "/", icon: Home, label: "Home", end: true },
  { to: "/library", icon: Library, label: "Library", end: false },
  { to: "/settings", icon: Settings, label: "Settings", end: false },
  { to: "/profile", icon: UserRound, label: "Profile", end: false },
];

export function Sidebar() {
  return (
    <aside className="sidebar">
      <div className="brand">
        {BRAND.name}
        <span className="brand-dot">.</span>
      </div>
      <nav className="side-nav" aria-label="Main navigation">
        <button
          type="button"
          className="side-item"
          onClick={() => window.dispatchEvent(new CustomEvent("cynora:focus-search"))}
        >
          <Search size={20} aria-hidden />
          <span>Search</span>
        </button>
        {navItems.map(({ to, icon: Icon, label, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) => `side-item${isActive ? " active" : ""}`}
          >
            <Icon size={20} aria-hidden />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="side-spacer" />
      <ProfileMenu />
    </aside>
  );
}
