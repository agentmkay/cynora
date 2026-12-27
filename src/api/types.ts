// Hand-written against the Elementum OpenAPI spec (snapshot:
// src/api/openapi.snapshot.yaml). Engine contract verified against v0.1.123.
// Update this file together with the snapshot when the engine version moves.

export type MediaKind = "movies" | "shows";
export type MediaType = "movie" | "show";

export type MovieListName =
  | "popular"
  | "trending"
  | "top_rated"
  | "now_playing"
  | "upcoming"
  | "by_genre";

export type ShowListName =
  | "popular"
  | "trending"
  | "top_rated"
  | "on_the_air"
  | "by_genre";

export interface TrackerInfo {
  id: string;
  name: string;
  authorized: boolean;
  logins: number;
}

export interface SystemInfo {
  version: string;
  auth_required: boolean;
  language: string;
  kodi_connected: boolean;
  settings_source: "kodi" | "file";
  tracker: TrackerInfo | null;
}

export interface MediaItem {
  type: MediaType;
  tmdb_id: number;
  title: string;
  year: number | null;
  overview: string;
  poster: string | null;
  backdrop: string | null;
  rating: number;
  genres: string[];
  in_library?: boolean | null;
  in_collection?: boolean | null;
  in_watchlist?: boolean | null;
  watched?: boolean | null;
  progress?: number | null;
}

export interface MediaItemPage {
  items: MediaItem[];
  page: number;
  limit: number;
  total_pages: number;
  total_results: number | null;
}

export interface Genre {
  id: number;
  name: string;
}

export interface CastMember {
  tmdb_id: number;
  name: string;
  character: string;
  profile: string | null;
}

export interface CrewMember {
  tmdb_id: number;
  name: string;
  job: string;
  department: string;
  profile: string | null;
}

export interface ImageInfo {
  url: string;
  width: number;
  height: number;
  language: string | null;
}

export interface Images {
  posters: ImageInfo[];
  backdrops: ImageInfo[];
  logos: ImageInfo[];
}

export interface Video {
  name: string;
  site: string;
  key: string;
  type: string;
  language: string | null;
}

export interface ExternalIds {
  imdb_id: string | null;
  tvdb_id: number | null;
}

export interface MovieDetails extends MediaItem {
  original_title: string;
  tagline: string;
  cast: CastMember[];
  crew: CrewMember[];
  images: Images;
  videos: Video[];
  external_ids: ExternalIds;
  runtime: number | null;
  release_date: string | null;
}

export interface SeasonSummary {
  season_number: number;
  name: string;
  episode_count: number;
  air_date: string | null;
  poster: string | null;
  watched?: boolean | null;
  watched_episodes?: number | null;
}

export interface ShowDetails extends MediaItem {
  original_title: string;
  tagline: string;
  cast: CastMember[];
  crew: CrewMember[];
  images: Images;
  videos: Video[];
  external_ids: ExternalIds;
  status: string;
  first_air_date: string | null;
  episode_runtime: number | null;
  number_of_seasons: number;
  number_of_episodes: number;
  seasons: SeasonSummary[];
}

export interface Episode {
  tmdb_id: number;
  season_number: number;
  episode_number: number;
  name: string;
  overview: string;
  air_date: string | null;
  still: string | null;
  runtime: number | null;
  rating: number;
  watched?: boolean | null;
  resume_s?: number | null;
}

export interface Season {
  season_number: number;
  name: string;
  overview: string;
  air_date: string | null;
  poster: string | null;
  episodes: Episode[];
}

export type StreamResolution = "240p" | "480p" | "720p" | "1080p" | "2K" | "4K";
export type StreamRip =
  | "CamRip"
  | "TeleSync"
  | "TeleCine"
  | "Screener"
  | "DVD Screener"
  | "DVDRip"
  | "HDTV"
  | "WebDL"
  | "Blu-Ray";
export type StreamCodec = "Xvid" | "H.264" | "H.265";
export type StreamAudio = "MP3" | "AAC" | "AC3" | "DTS" | "DTS HD" | "DTS HD MA";

export interface Stream {
  /** Opaque: magnet link, provider URL or .torrent path. Send back to createPlayback as-is. */
  uri: string;
  info_hash: string | null;
  name: string;
  provider: string;
  size_bytes: number | null;
  seeds: number;
  peers: number;
  resolution: StreamResolution | null;
  rip: StreamRip | null;
  codec: StreamCodec | null;
  audio: StreamAudio | null;
  language: string | null;
  multi_provider: boolean;
}

export type PlaybackState =
  | "resolving"
  | "choosing_file"
  | "buffering"
  | "ready"
  | "error"
  | "stopped";

export interface PlaybackRequest {
  uri?: string;
  client_id?: string;
  type: "movie" | "episode";
  tmdb_id: number;
  season?: number;
  episode?: number;
  file_index?: number;
}

export interface PlaybackFile {
  index: number;
  name: string;
  size_bytes: number;
}

export interface PlaybackSession {
  id: string;
  state: PlaybackState;
  buffer_progress: number;
  download_rate: number;
  seeds: number;
  peers: number;
  resume_s: number | null;
  files?: PlaybackFile[];
  /** Absolute signed link to /stream/{id}/{file_index}; set in state `ready`. Use as-is. */
  stream_url?: string;
  error?: ErrorBody;
}

export interface PlaybackProgress {
  position_s: number;
  duration_s: number;
  paused: boolean;
}

export type WatchedKind = "movie" | "show" | "season" | "episode";

export interface WatchedRequest {
  tmdb_id: number;
  season?: number;
  episode?: number;
}

export interface LibraryFilterOption {
  value: string;
  name: string;
  count: number;
}

export interface LibraryFilters {
  genres: LibraryFilterOption[];
  countries: LibraryFilterOption[];
  languages: LibraryFilterOption[];
}

export interface Person {
  tmdb_id: number;
  name: string;
  profile: string | null;
  biography: string;
  birthday: string | null;
  deathday: string | null;
  place_of_birth: string | null;
  known_for_department: string | null;
}

export interface PersonCredits {
  movies: MediaItem[];
  shows: MediaItem[];
}

export type ErrorCode =
  | "bad_request"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "tracker_not_authorized"
  | "already_in_library"
  | "tracker_unsupported"
  | "providers_unavailable"
  | "playback_failed"
  | "not_implemented"
  | "internal_error"
  | "ui_request_expired";

export interface ErrorBody {
  code: ErrorCode;
  message: string;
}
