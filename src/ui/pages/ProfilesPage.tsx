// Manage profiles: rename, switch, delete, add. Route /profile.

import { useEffect, useRef, useState } from "react";
import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { AVATAR_LIST, Avatar } from "../components/avatars";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useProfiles } from "../../store/profiles";
import { MAX_NAME_LENGTH, type AvatarId } from "../../store/profilesTypes";
import { captureMode, captureReadyOnce } from "../capture";

export function ProfilesPage() {
  const { profiles, activeProfile, setActiveProfile, renameProfile, removeProfile, createProfile } =
    useProfiles();
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<{ id: string; name: string } | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (!captureMode) return;
    const timer = window.setTimeout(() => captureReadyOnce("profiles"), 350);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="profiles-page">
      <div className="section-head">
        <div>
          <h2 className="section-title">Profiles</h2>
          <p className="page-note">
            Watchlists and resume points are kept per profile, on this device.
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setAdding(true)}>
          Add profile
        </button>
      </div>

      <div className="profile-manage-grid">
        {profiles.map((profile) => {
          const isActive = profile.id === activeProfile?.id;
          return (
            <div key={profile.id} className={`profile-manage-card${isActive ? " active" : ""}`}>
              <button
                type="button"
                className="profile-manage-avatar"
                onClick={() => setActiveProfile(profile.id)}
                aria-label={
                  isActive ? `${profile.name} (active profile)` : `Switch to ${profile.name}`
                }
                title={isActive ? "Active profile" : `Switch to ${profile.name}`}
              >
                <Avatar id={profile.avatarId} size={84} />
                {isActive && (
                  <span className="profile-active-dot" aria-hidden>
                    <Check size={12} />
                  </span>
                )}
              </button>
              {renamingId === profile.id ? (
                <RenameInput
                  initial={profile.name}
                  onCommit={(name) => {
                    renameProfile(profile.id, name);
                    setRenamingId(null);
                  }}
                  onCancel={() => setRenamingId(null)}
                />
              ) : (
                <div className="profile-manage-name" title={profile.name}>
                  {profile.name}
                </div>
              )}
              <div className="profile-manage-actions">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Rename ${profile.name}`}
                  onClick={() => setRenamingId(profile.id)}
                >
                  <Pencil size={15} aria-hidden />
                </button>
                <button
                  type="button"
                  className="icon-btn danger"
                  aria-label={`Delete ${profile.name}`}
                  onClick={() => setDeleting({ id: profile.id, name: profile.name })}
                >
                  <Trash2 size={15} aria-hidden />
                </button>
              </div>
            </div>
          );
        })}
        <button type="button" className="profile-manage-card add" onClick={() => setAdding(true)}>
          <span className="who-add-ring">
            <Plus size={30} aria-hidden />
          </span>
          <span className="profile-manage-name">Add profile</span>
        </button>
      </div>

      {adding && (
        <AddProfileForm
          onCreate={(name, avatarId) => {
            const created = createProfile({ name, avatarId });
            if (created) setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.name}?`}
          body="The profile, its watchlist and its resume points are removed from this device. This cannot be undone."
          confirmLabel="Delete profile"
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            removeProfile(deleting.id);
            setDeleting(null);
          }}
        />
      )}
    </div>
  );
}

function RenameInput({
  initial,
  onCommit,
  onCancel,
}: {
  initial: string;
  onCommit: (name: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const commit = () => {
    const name = value.trim();
    if (name.length === 0 || name === initial) {
      onCancel();
      return;
    }
    onCommit(name);
  };

  return (
    <input
      ref={inputRef}
      className="field-input rename-input"
      value={value}
      maxLength={MAX_NAME_LENGTH}
      aria-label="Profile name"
      autoComplete="off"
      spellCheck={false}
      onChange={(event) => setValue(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          commit();
        }
        if (event.key === "Escape") {
          event.preventDefault();
          onCancel();
        }
      }}
    />
  );
}

function AddProfileForm({
  onCreate,
  onCancel,
}: {
  onCreate: (name: string, avatarId: AvatarId) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [avatarId, setAvatarId] = useState<AvatarId>("popcorn");
  const [error, setError] = useState(false);

  return (
    <form
      className="who-card who-card-compact manage-add-card"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim().length === 0) {
          setError(true);
          return;
        }
        onCreate(name, avatarId);
      }}
    >
      <label className="field-label" htmlFor="profile-name-manage">
        Profile name
      </label>
      <input
        id="profile-name-manage"
        className="field-input"
        value={name}
        maxLength={MAX_NAME_LENGTH}
        autoFocus
        autoComplete="off"
        spellCheck={false}
        placeholder="e.g. Nova"
        aria-invalid={error}
        onChange={(event) => {
          setName(event.target.value);
          setError(false);
        }}
      />
      <div className="field-label">Pick an avatar</div>
      <div className="avatar-options" role="radiogroup" aria-label="Avatar">
        {AVATAR_LIST.map((avatar) => (
          <button
            key={avatar.id}
            type="button"
            role="radio"
            aria-checked={avatar.id === avatarId}
            aria-label={avatar.label}
            title={avatar.label}
            className={`avatar-option${avatar.id === avatarId ? " selected" : ""}`}
            onClick={() => setAvatarId(avatar.id)}
          >
            <Avatar id={avatar.id} size={44} />
          </button>
        ))}
      </div>
      {error && <p className="who-error">Give the profile a name first.</p>}
      <div className="who-card-actions">
        <button type="button" className="btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn-primary">
          Create profile
        </button>
      </div>
    </form>
  );
}
