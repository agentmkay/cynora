// Profile gate: blocks the app shell until a profile is chosen.
//
//   no profiles yet   -> onboarding (create the first profile)
//   profiles, no pick -> picker ("Who's watching?")
//   active profile    -> the app
//
// Sits inside <ProfilesProvider> but outside <EngineGate>, so profiles work
// even while the engine is offline.

import { useEffect, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { AVATAR_LIST, Avatar } from "./avatars";
import { useProfiles } from "../../store/profiles";
import type { AvatarId } from "../../store/profilesTypes";
import { BRAND } from "../theme/theme";
import iconUrl from "../../renderer/assets/icon-256.png";
import { captureMode, captureReadyOnce } from "../capture";

export function ProfileGate({ children }: { children: ReactNode }) {
  const { snapshot } = useProfiles();

  if (!snapshot) return <Splash />;
  if (snapshot.profiles.length === 0) return <OnboardingCreate />;
  if (!snapshot.activeProfileId) return <ProfilePicker />;
  return <>{children}</>;
}

function Splash() {
  return (
    <div className="gate">
      <img className="gate-icon" src={iconUrl} alt="" aria-hidden />
      <div className="gate-title">{BRAND.name}</div>
      <div className="gate-sub">Loading profiles</div>
    </div>
  );
}

function AvatarOptions({
  value,
  onChange,
  size,
}: {
  value: AvatarId;
  onChange: (id: AvatarId) => void;
  size: number;
}) {
  return (
    <div className="avatar-options" role="radiogroup" aria-label="Avatar">
      {AVATAR_LIST.map((avatar) => (
        <button
          key={avatar.id}
          type="button"
          role="radio"
          aria-checked={avatar.id === value}
          aria-label={avatar.label}
          title={avatar.label}
          className={`avatar-option${avatar.id === value ? " selected" : ""}`}
          onClick={() => onChange(avatar.id)}
        >
          <Avatar id={avatar.id} size={size} />
        </button>
      ))}
    </div>
  );
}

function OnboardingCreate() {
  const { createProfile } = useProfiles();
  const [name, setName] = useState("");
  const [avatarId, setAvatarId] = useState<AvatarId>("popcorn");
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!captureMode) return;
    // No instance ref-guard here: StrictMode's first effect run schedules the
    // timer and its cleanup clears it; the second run must schedule again.
    // captureReadyOnce dedupes globally, so re-runs are safe.
    const timer = window.setTimeout(() => captureReadyOnce("onboarding"), 350);
    return () => window.clearTimeout(timer);
  }, []);

  const submit = () => {
    const created = createProfile({ name, avatarId });
    if (!created) setError(true);
  };

  return (
    <div className="gate profile-gate">
      <img className="who-brand" src={iconUrl} alt="" aria-hidden />
      <h1 className="who-title">Create your profile</h1>
      <p className="who-sub">
        One profile per person. Watchlists and resume points stay separate, right on this device.
      </p>
      <form
        className="who-card"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <label className="field-label" htmlFor="profile-name">
          Profile name
        </label>
        <input
          id="profile-name"
          className="field-input"
          value={name}
          maxLength={40}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          placeholder="e.g. Maya"
          aria-invalid={error}
          onChange={(event) => {
            setName(event.target.value);
            setError(false);
          }}
        />
        <div className="field-label">Pick an avatar</div>
        <AvatarOptions value={avatarId} onChange={setAvatarId} size={54} />
        {error && <p className="who-error">Give the profile a name first.</p>}
        <button type="submit" className="btn-primary who-submit">
          Start watching
        </button>
      </form>
    </div>
  );
}

function ProfilePicker() {
  const { profiles, setActiveProfile, createProfile } = useProfiles();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [avatarId, setAvatarId] = useState<AvatarId>("popcorn");

  useEffect(() => {
    if (!captureMode) return;
    const timer = window.setTimeout(() => captureReadyOnce("picker"), 350);
    return () => window.clearTimeout(timer);
  }, []);

  const submit = () => {
    const created = createProfile({ name, avatarId });
    if (created) {
      setName("");
      setAdding(false);
    }
  };

  return (
    <div className="gate profile-gate">
      <h1 className="who-title">Who&rsquo;s watching?</h1>
      <div className="who-grid">
        {profiles.map((profile) => (
          <button
            key={profile.id}
            type="button"
            className="who-tile"
            onClick={() => setActiveProfile(profile.id)}
          >
            <Avatar id={profile.avatarId} size={104} />
            <span className="who-name">{profile.name}</span>
          </button>
        ))}
        <button type="button" className="who-tile who-tile-add" onClick={() => setAdding(true)}>
          <span className="who-add-ring">
            <Plus size={30} aria-hidden />
          </span>
          <span className="who-name">Add profile</span>
        </button>
      </div>
      {adding && (
        <form
          className="who-card who-card-compact"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <label className="field-label" htmlFor="profile-name-picker">
            Profile name
          </label>
          <input
            id="profile-name-picker"
            className="field-input"
            value={name}
            maxLength={40}
            autoFocus
            autoComplete="off"
            spellCheck={false}
            placeholder="e.g. Leo"
            onChange={(event) => setName(event.target.value)}
          />
          <AvatarOptions value={avatarId} onChange={setAvatarId} size={44} />
          <div className="who-card-actions">
            <button type="button" className="btn-ghost" onClick={() => setAdding(false)}>
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Create profile
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
