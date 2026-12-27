import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getPerson, getPersonCredits } from "../../api/endpoints";
import type { MediaItem, Person, PersonCredits } from "../../api/types";
import { PosterCard } from "../components/PosterCard";

interface PersonState {
  person: Person | null;
  credits: PersonCredits | null;
  error: string | null;
}

export function PersonPage() {
  const params = useParams();
  const id = Number(params.id);
  const [state, setState] = useState<PersonState>({ person: null, credits: null, error: null });

  useEffect(() => {
    if (!Number.isFinite(id) || id <= 0) {
      setState({ person: null, credits: null, error: "Unknown person" });
      return;
    }
    const controller = new AbortController();
    setState({ person: null, credits: null, error: null });
    void Promise.allSettled([
      getPerson(id, { signal: controller.signal }),
      getPersonCredits(id, { signal: controller.signal }),
    ]).then(([person, credits]) => {
      if (controller.signal.aborted) return;
      setState({
        person: person.status === "fulfilled" ? person.value : null,
        credits: credits.status === "fulfilled" ? credits.value : null,
        error:
          person.status === "rejected" && credits.status === "rejected"
            ? person.reason instanceof Error
              ? person.reason.message
              : String(person.reason)
            : null,
      });
    });
    return () => controller.abort();
  }, [id]);

  if (state.error) {
    return (
      <div className="page-note">
        <p>That person could not be loaded. {state.error}</p>
        <Link className="btn-ghost" to="/">
          Back home
        </Link>
      </div>
    );
  }

  if (!state.person) {
    return (
      <div className="person" aria-hidden>
        <div className="person-header">
          <div className="skeleton-poster person-photo" />
          <div>
            <div className="skeleton-line wide" />
            <div className="skeleton-line" />
            <div className="skeleton-line narrow" />
          </div>
        </div>
        <div className="poster-grid" style={{ maxWidth: 720 }}>
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="skeleton-card">
              <div className="skeleton-poster" />
              <div className="skeleton-caption" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const person = state.person;
  const movies = state.credits?.movies ?? [];
  const shows = state.credits?.shows ?? [];
  const born = person.birthday ? [person.birthday, person.place_of_birth].filter(Boolean).join(" · ") : null;

  return (
    <article className="person">
      <div className="person-header">
        <div className="person-photo">
          {person.profile ? (
            <img src={person.profile} alt={person.name} draggable={false} />
          ) : (
            <span className="person-fallback large" aria-hidden>
              {person.name.slice(0, 1)}
            </span>
          )}
        </div>
        <div className="person-intro">
          <h1 className="person-name">{person.name}</h1>
          {person.known_for_department && <div className="person-dept">{person.known_for_department}</div>}
          {born && <div className="person-facts">{born}</div>}
          {person.biography ? <p className="person-bio">{person.biography}</p> : null}
        </div>
      </div>

      {movies.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2 className="section-title">Films</h2>
            <span className="section-count">{movies.length}</span>
          </div>
          <CreditGrid items={movies} />
        </section>
      )}

      {shows.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2 className="section-title">Series</h2>
            <span className="section-count">{shows.length}</span>
          </div>
          <CreditGrid items={shows} />
        </section>
      )}

      {movies.length === 0 && shows.length === 0 && (
        <div className="page-note">No credited films or series for this person yet.</div>
      )}
    </article>
  );
}

function CreditGrid({ items }: { items: MediaItem[] }) {
  return (
    <div className="poster-grid">
      {items.map((item) => (
        <PosterCard key={`${item.type}-${item.tmdb_id}`} item={item} />
      ))}
    </div>
  );
}
