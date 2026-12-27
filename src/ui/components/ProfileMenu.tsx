// Sidebar footer: the active profile's avatar with a switch-profile popover.

import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Settings2 } from "lucide-react";
import { Avatar } from "./avatars";
import { useProfiles } from "../../store/profiles";

export function ProfileMenu() {
  const { profiles, activeProfile, setActiveProfile } = useProfiles();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!activeProfile) return null;

  const pick = (id: string) => {
    setActiveProfile(id);
    setOpen(false);
  };

  return (
    <div className="side-profile" ref={rootRef}>
      <button
        type="button"
        className="side-avatar-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Profile: ${activeProfile.name}`}
        title={activeProfile.name}
        onClick={() => setOpen((value) => !value)}
      >
        <Avatar id={activeProfile.avatarId} size={38} />
      </button>
      {open && (
        <div className="profile-popover" role="menu" aria-label="Switch profile">
          <div className="profile-popover-label">Switch profile</div>
          {profiles.map((profile) => {
            const isActive = profile.id === activeProfile.id;
            return (
              <button
                key={profile.id}
                type="button"
                role="menuitemradio"
                aria-checked={isActive}
                className="profile-popover-item"
                onClick={() => pick(profile.id)}
              >
                <Avatar id={profile.avatarId} size={26} />
                <span className="profile-popover-name">{profile.name}</span>
                {isActive && <Check size={14} className="profile-popover-check" aria-hidden />}
              </button>
            );
          })}
          <div className="profile-popover-sep" role="separator" />
          <button
            type="button"
            role="menuitem"
            className="profile-popover-item"
            onClick={() => {
              setOpen(false);
              navigate("/profile");
            }}
          >
            <Settings2 size={15} aria-hidden />
            <span className="profile-popover-name">Manage profiles</span>
          </button>
        </div>
      )}
    </div>
  );
}
