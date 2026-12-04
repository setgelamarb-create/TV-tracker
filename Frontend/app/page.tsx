"use client";

import React, { useEffect, useMemo, useState } from "react";

interface Show {
  id: number;
  title: string;
  current_episode: number;
  total_episodes: number;
  status: string;
}

interface ExtraMeta {
  season: number;
  genre: string;
  rating: number; // 1 - 10
  nextEpisodeDate: string; // YYYY-MM-DD
  minutesPerEp: number;
  favorite: boolean;
  note: string;
}

const API_URL = "http://localhost:5050/api/shows";
const META_STORAGE_KEY = "tv_tracker_extra_meta_v1";

const DEFAULT_META: ExtraMeta = {
  season: 1,
  genre: "Drama",
  rating: 8,
  nextEpisodeDate: "",
  minutesPerEp: 45,
  favorite: false,
  note: "",
};

const GENRES = [
  "Anime",
  "Drama",
  "Sci-Fi",
  "Action",
  "Comedy",
  "Thriller",
  "Fantasy",
];

function getTodayISO(): string {
  if (typeof window === "undefined") {
    return "2026-12-04";
  }
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function Home() {
  const [shows, setShows] = useState<Show[]>([]);
  const [metaMap, setMetaMap] = useState<Record<number, ExtraMeta>>({});

  // Form states
  const [title, setTitle] = useState("");
  const [season, setSeason] = useState(1);
  const [currentEpisode, setCurrentEpisode] = useState(0);
  const [totalEpisodes, setTotalEpisodes] = useState(12);
  const [status, setStatus] = useState("watching");
  const [genre, setGenre] = useState("Anime");
  const [rating, setRating] = useState(8);
  const [minutesPerEp, setMinutesPerEp] = useState(24);
  const [nextEpisodeDate, setNextEpisodeDate] = useState("");
  const [note, setNote] = useState("");

  // Filter & navigation states
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterGenre, setFilterGenre] = useState("all");
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<"all" | "calendar" | "stats">("all");
  const [calendarMonth, setCalendarMonth] = useState<{ year: number; month: number }>({
  year: 2026,
  month: 11,
});

useEffect(() => {
  queueMicrotask(() => {
    const now = new Date();
    setCalendarMonth({ year: now.getFullYear(), month: now.getMonth() });
  });
}, []);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      try {
        const raw = localStorage.getItem(META_STORAGE_KEY);
        if (raw && active) {
          setMetaMap(JSON.parse(raw));
        }
      } catch {
        // ignore storage errors
      }
    });
    return () => {
      active = false;
    };
  }, []);

  function updateMeta(id: number, patch: Partial<ExtraMeta>) {
    setMetaMap((prev) => {
      const current = prev[id] || { ...DEFAULT_META };
      const next = {
        ...prev,
        [id]: { ...current, ...patch },
      };
      try {
        localStorage.setItem(META_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  function getMeta(id: number): ExtraMeta {
    return metaMap[id] || DEFAULT_META;
  }

  async function fetchShows() {
    try {
      setError(null);
      const res = await fetch(API_URL, { cache: "no-store" });
      if (!res.ok) throw new Error("Серверээс өгөгдөл татаж чадсангүй");
      const data: Show[] = await res.json();
      setShows(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Өгөгдөл татахад алдаа гарлаа");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
  let active = true;
  async function load() {
    try {
      if (!active) return;
      setError(null);
      const res = await fetch(API_URL, { cache: "no-store" });
      if (!res.ok) throw new Error("Серверээс өгөгдөл татаж чадсангүй");
      const data: Show[] = await res.json();
      if (active) {
        setShows(data);
      }
    } catch (err) {
      if (active) {
        setError(err instanceof Error ? err.message : "Өгөгдөл татахад алдаа гарлаа");
      }
    } finally {
      if (active) {
        setLoading(false);
      }
    }
  }
  void load();
  return () => {
    active = false;
  };
}, []);

  async function handleAddShow(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;

    try {
      setSubmitting(true);
      setError(null);
      const res = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          current_episode: Number(currentEpisode),
          total_episodes: Number(totalEpisodes),
          status,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Цуврал нэмэхэд алдаа гарлаа");
      }
      const created: Show = await res.json();
      setShows((prev) => [created, ...prev]);

      updateMeta(created.id, {
        season: Math.max(1, Number(season) || 1),
        genre,
        rating: Math.min(10, Math.max(1, Number(rating) || 8)),
        nextEpisodeDate,
        minutesPerEp: Math.max(1, Number(minutesPerEp) || 24),
        favorite: false,
        note: note.trim(),
      });

      setTitle("");
      setSeason(1);
      setCurrentEpisode(0);
      setTotalEpisodes(12);
      setStatus("watching");
      setRating(8);
      setNextEpisodeDate("");
      setNote("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Алдаа гарлаа");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleIncrementEpisode(show: Show) {
    if (show.current_episode >= show.total_episodes) return;
    try {
      setBusyId(show.id);
      setError(null);
      const nextEp = show.current_episode + 1;
      const nextStatus = nextEp >= show.total_episodes ? "completed" : show.status;
      const res = await fetch(`${API_URL}/${show.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          current_episode: nextEp,
          status: nextStatus,
        }),
      });
      if (!res.ok) throw new Error("Анги шинэчлэхэд алдаа гарлаа");
      const updated: Show = await res.json();
      setShows((prev) => prev.map((item) => (item.id === show.id ? updated : item)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Алдаа гарлаа");
    } finally {
      setBusyId(null);
    }
  }

  async function handleStatusChange(show: Show, nextStatus: string) {
    try {
      setBusyId(show.id);
      setError(null);
      const nextEp =
        nextStatus === "completed" ? show.total_episodes : show.current_episode;
      const res = await fetch(`${API_URL}/${show.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus,
          current_episode: nextEp,
        }),
      });
      if (!res.ok) throw new Error("Төлөв шинэчлэхэд алдаа гарлаа");
      const updated: Show = await res.json();
      setShows((prev) => prev.map((item) => (item.id === show.id ? updated : item)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Алдаа гарлаа");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteShow(id: number) {
    try {
      setBusyId(id);
      setError(null);
      const res = await fetch(`${API_URL}/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Цуврал устгахад алдаа гарлаа");
      setShows((prev) => prev.filter((item) => item.id !== id));
      setMetaMap((prev) => {
        const copy = { ...prev };
        delete copy[id];
        try {
          localStorage.setItem(META_STORAGE_KEY, JSON.stringify(copy));
        } catch {
          // ignore
        }
        return copy;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Алдаа гарлаа");
    } finally {
      setBusyId(null);
    }
  }

  const stats = useMemo(() => {
    const totalShows = shows.length;
    const watchedEpisodes = shows.reduce((acc, s) => acc + s.current_episode, 0);
    const totalSeasons = shows.reduce(
      (acc, s) => acc + Math.max(1, getMeta(s.id).season),
      0
    );
    const completedCount = shows.filter((s) => s.status === "completed").length;

    const totalMinutes = shows.reduce((acc, s) => {
      const m = getMeta(s.id);
      return acc + s.current_episode * Math.max(1, m.minutesPerEp);
    }, 0);
    const totalHours = (totalMinutes / 60).toFixed(1);

    const avgRating =
      shows.length > 0
        ? (
            shows.reduce((acc, s) => acc + (getMeta(s.id).rating || 0), 0) /
            shows.length
          ).toFixed(1)
        : "0.0";

    const genreCounts: Record<string, { count: number; episodes: number; ratingSum: number }> = {};
    for (const s of shows) {
      const m = getMeta(s.id);
      const g = m.genre || "Drama";
      if (!genreCounts[g]) {
        genreCounts[g] = { count: 0, episodes: 0, ratingSum: 0 };
      }
      genreCounts[g].count += 1;
      genreCounts[g].episodes += s.current_episode;
      genreCounts[g].ratingSum += m.rating || 0;
    }

    const sortedGenres = Object.entries(genreCounts)
      .map(([name, info]) => ({
        name,
        count: info.count,
        episodes: info.episodes,
        avgRating: (info.ratingSum / Math.max(1, info.count)).toFixed(1),
      }))
      .sort((a, b) => b.episodes - a.episodes || b.count - a.count);

    const topGenre = sortedGenres[0]?.name || "Байхгүй";

    return {
      totalShows,
      watchedEpisodes,
      totalSeasons,
      completedCount,
      totalHours,
      totalMinutes,
      avgRating,
      sortedGenres,
      topGenre,
    };
  }, [shows, metaMap]);

  const filteredShows = useMemo(() => {
    return shows.filter((s) => {
      const m = getMeta(s.id);
      const matchesStatus = filterStatus === "all" || s.status === filterStatus;
      const matchesGenre = filterGenre === "all" || m.genre === filterGenre;
      const matchesQuery = s.title.toLowerCase().includes(search.trim().toLowerCase());
      return matchesStatus && matchesGenre && matchesQuery;
    });
  }, [shows, metaMap, filterStatus, filterGenre, search]);

  // Calendar grid calculations
  const calendarDays = useMemo(() => {
    const { year, month } = calendarMonth;
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startWeekday = (firstDay.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = lastDay.getDate();

    const cells: Array<{
      dateStr: string | null;
      dayNum: number | null;
      items: Array<{ show: Show; meta: ExtraMeta }>;
    }> = [];

    for (let i = 0; i < startWeekday; i++) {
      cells.push({ dateStr: null, dayNum: null, items: [] });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const matched = shows
        .map((show) => ({ show, meta: getMeta(show.id) }))
        .filter(({ meta }) => meta.nextEpisodeDate === dateStr);
      cells.push({ dateStr, dayNum: d, items: matched });
    }

    return cells;
  }, [calendarMonth, shows, metaMap]);

  const upcomingReleases = useMemo(() => {
    const today = getTodayISO();
    return shows
      .map((show) => ({ show, meta: getMeta(show.id) }))
      .filter(({ meta }) => Boolean(meta.nextEpisodeDate))
      .sort((a, b) => a.meta.nextEpisodeDate.localeCompare(b.meta.nextEpisodeDate))
      .map((entry) => ({
        ...entry,
        isPast: entry.meta.nextEpisodeDate < today,
        isToday: entry.meta.nextEpisodeDate === today,
      }));
  }, [shows, metaMap]);

  function statusBadge(st: string) {
    if (st === "completed") {
      return {
        label: "Дууссан",
        cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
      };
    }
    if (st === "plan_to_watch") {
      return {
        label: "Үзэх төлөвлөгөөтэй",
        cls: "bg-amber-500/15 text-amber-300 border-amber-500/30",
      };
    }
    return {
      label: "Үзэж байгаа",
      cls: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    };
  }

  const monthLabel = new Date(
    calendarMonth.year,
    calendarMonth.month,
    1
  ).toLocaleDateString("mn-MN", { year: "numeric", month: "long" });

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 py-10 px-4">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Header */}
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-zinc-800 pb-6">
          <div>
            <p className="text-xs uppercase tracking-widest text-indigo-400 font-semibold">
              Watchlist Studio Pro
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-white mt-1">
              TV Show Tracker
            </h1>
            <p className="text-sm text-zinc-400 mt-1">
              Улирал, анги, гарах хуваарийн календар болон үзэлтийн статистикийг нэг дор хяна.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fetchShows}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-800 transition cursor-pointer"
            >
              Синхрончлох
            </button>
          </div>
        </header>

        {/* Top Stats Grid */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-4">
            <p className="text-xs text-zinc-400">Нийт цуврал</p>
            <p className="text-2xl font-bold text-white mt-1">{stats.totalShows}</p>
          </div>
          <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-4">
            <p className="text-xs text-zinc-400">Нийт үзсэн анги</p>
            <p className="text-2xl font-bold text-indigo-400 mt-1">
              {stats.watchedEpisodes}
            </p>
          </div>
          <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-4">
            <p className="text-xs text-zinc-400">Нийт улирал</p>
            <p className="text-2xl font-bold text-violet-400 mt-1">
              {stats.totalSeasons}
            </p>
          </div>
          <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-4">
            <p className="text-xs text-zinc-400">Үзсэн нийт цаг</p>
            <p className="text-2xl font-bold text-emerald-400 mt-1">
              {stats.totalHours} ц
            </p>
          </div>
        </section>

        {/* View Switcher Tabs */}
        <nav className="flex flex-wrap items-center gap-2 border-b border-zinc-800 pb-4">
          {[
            { id: "all", label: "Жагсаалт & Нэмэх" },
            { id: "calendar", label: "Гарах хуваарийн календар" },
            { id: "stats", label: "Статистик ба үнэлгээ" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as "all" | "calendar" | "stats")}
              className={`px-4 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                activeTab === t.id
                  ? "bg-indigo-600 border-indigo-500 text-white"
                  : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>

        {error && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}

        {/* TAB 1: Main List + Add Form */}
        {activeTab === "all" && (
          <div className="space-y-8">
            <section className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 shadow-xl">
              <h2 className="text-base font-semibold text-white mb-4">
                Шинэ цуврал нэмэх
              </h2>
              <form onSubmit={handleAddShow} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-zinc-400 mb-1.5">
                      Цувралын нэр
                    </label>
                    <input
                      type="text"
                      placeholder="Жишээ нь: Frieren, Severance..."
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-4 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1.5">
                      Нийт улирал
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={season}
                      onChange={(e) => setSeason(Number(e.target.value))}
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1.5">
                      Үзсэн анги
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={totalEpisodes}
                      value={currentEpisode}
                      onChange={(e) => setCurrentEpisode(Number(e.target.value))}
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1.5">
                      Нийт анги
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={totalEpisodes}
                      onChange={(e) => setTotalEpisodes(Number(e.target.value))}
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1.5">
                      Төлөв
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="watching">Үзэж байгаа</option>
                      <option value="completed">Дууссан</option>
                      <option value="plan_to_watch">Үзэх төлөвлөгөөтэй</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1.5">
                      Төрөл (Genre)
                    </label>
                    <select
                      value={genre}
                      onChange={(e) => setGenre(e.target.value)}
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                    >
                      {GENRES.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1.5">
                      Дараагийн анги гарах өдөр
                    </label>
                    <input
                      type="date"
                      value={nextEpisodeDate}
                      onChange={(e) => setNextEpisodeDate(e.target.value)}
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1.5">
                      Үнэлгээ (1–10 оноо)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={rating}
                      onChange={(e) => setRating(Number(e.target.value))}
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1.5">
                      Нэг ангийн урт (мин)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={240}
                      value={minutesPerEp}
                      onChange={(e) => setMinutesPerEp(Number(e.target.value))}
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-zinc-400 mb-1.5">
                    Богино тэмдэглэл (заавал биш)
                  </label>
                  <input
                    type="text"
                    placeholder="Жишээ нь: 2-р улирал эхэлсэн, сэтгэл хөдөлгөм..."
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-4 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-5 py-2.5 text-sm font-medium text-white transition cursor-pointer"
                >
                  {submitting ? "Нэмж байна..." : "Нэмэх"}
                </button>
              </form>
            </section>

            {/* Filter & Search + List */}
            <section className="space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-white">
                  Миний жагсаалт ({filteredShows.length})
                </h2>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    placeholder="Хайх..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="rounded-lg bg-zinc-900 border border-zinc-800 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500"
                  />
                  <select
                    aria-label="Төрлөөр шүүх"
                    value={filterGenre}
                    onChange={(e) => setFilterGenre(e.target.value)}
                    className="rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
                  >
                    <option value="all">Бүх төрөл</option>
                    {GENRES.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                  {[
                    { key: "all", label: "Бүгд" },
                    { key: "watching", label: "Үзэж байгаа" },
                    { key: "completed", label: "Дууссан" },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setFilterStatus(tab.key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                        filterStatus === tab.key
                          ? "bg-indigo-600 border-indigo-500 text-white"
                          : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {loading ? (
                <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800 p-8 text-center text-sm text-zinc-400">
                  Ачаалж байна...
                </div>
              ) : filteredShows.length === 0 ? (
                <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800 p-8 text-center text-sm text-zinc-400">
                  Одоогоор цуврал алга байна.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredShows.map((show) => {
                    const meta = getMeta(show.id);
                    const pct = Math.min(
                      100,
                      Math.round(
                        (show.current_episode / Math.max(1, show.total_episodes)) * 100
                      )
                    );
                    const badge = statusBadge(show.status);
                    const isBusy = busyId === show.id;

                    return (
                      <div
                        key={show.id}
                        className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-zinc-700 transition"
                      >
                        <div className="space-y-2 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                updateMeta(show.id, { favorite: !meta.favorite })
                              }
                              title="Дуртай болгох"
                              className={`text-sm cursor-pointer transition ${
                                meta.favorite ? "text-amber-400" : "text-zinc-600 hover:text-zinc-400"
                              }`}
                            >
                              {meta.favorite ? "★" : "☆"}
                            </button>
                            <h3 className="text-base font-semibold text-white">
                              {show.title}
                            </h3>
                            <span
                              className={`text-[11px] px-2.5 py-0.5 rounded-full border ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-zinc-800 text-zinc-300 border border-zinc-700">
                              {meta.season} улирал
                            </span>
                            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                              {meta.genre}
                            </span>
                            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              ★ {meta.rating}/10
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                            <span>
                              {show.current_episode} / {show.total_episodes} анги
                            </span>
                            <span>•</span>
                            <span>{pct}%</span>
                            <span>•</span>
                            <span>
                              {((show.current_episode * meta.minutesPerEp) / 60).toFixed(
                                1
                              )}{" "}
                              цаг үзсэн
                            </span>
                            {meta.nextEpisodeDate && (
                              <>
                                <span>•</span>
                                <span className="text-sky-300">
                                  Дараагийн анги: {meta.nextEpisodeDate}
                                </span>
                              </>
                            )}
                          </div>

                          {meta.note && (
                            <p className="text-xs text-zinc-400 italic">
                              “{meta.note}”
                            </p>
                          )}

                          <div className="w-full max-w-md h-2 rounded-full bg-zinc-800 overflow-hidden">
                            <div
                              className="h-full bg-indigo-500 transition-all duration-300"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={
                              isBusy || show.current_episode >= show.total_episodes
                            }
                            onClick={() => handleIncrementEpisode(show)}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white transition cursor-pointer"
                          >
                            +1 анги
                          </button>

                          <select
                            aria-label="Төлөв солих"
                            disabled={isBusy}
                            value={show.status}
                            onChange={(e) => handleStatusChange(show, e.target.value)}
                            className="px-2.5 py-1.5 rounded-lg text-xs bg-zinc-950 border border-zinc-800 text-zinc-200 focus:outline-none focus:border-indigo-500"
                          >
                            <option value="watching">Үзэж байгаа</option>
                            <option value="completed">Дууссан</option>
                            <option value="plan_to_watch">Үзэх төлөвлөгөөтэй</option>
                          </select>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteShow(show.id)}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 disabled:opacity-40 transition cursor-pointer"
                          >
                            Устгах
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 2: Release Calendar */}
        {activeTab === "calendar" && (
          <section className="space-y-6">
            <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-white">
                    Гарах хуваарийн календар
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Цуврал нэмэх үед “Дараагийн анги гарах өдөр” оруулсан бол энд харагдана.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setCalendarMonth((prev) => {
                        const d = new Date(prev.year, prev.month - 1, 1);
                        return { year: d.getFullYear(), month: d.getMonth() };
                      })
                    }
                    className="px-3 py-1.5 rounded-lg text-xs bg-zinc-950 border border-zinc-800 hover:bg-zinc-800 cursor-pointer"
                  >
                    ← Өмнөх
                  </button>
                  <span className="text-sm font-medium text-white px-2">
                    {monthLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setCalendarMonth((prev) => {
                        const d = new Date(prev.year, prev.month + 1, 1);
                        return { year: d.getFullYear(), month: d.getMonth() };
                      })
                    }
                    className="px-3 py-1.5 rounded-lg text-xs bg-zinc-950 border border-zinc-800 hover:bg-zinc-800 cursor-pointer"
                  >
                    Дараах →
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-semibold text-zinc-400">
                {["Да", "Мя", "Лх", "Пү", "Ба", "Бя", "Ня"].map((wd) => (
                  <div key={wd} className="py-1">
                    {wd}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-2">
                {calendarDays.map((cell, idx) => {
                  const isToday = cell.dateStr === getTodayISO();
                  return (
                    <div
                      key={idx}
                      className={`min-h-[84px] rounded-xl border p-2 flex flex-col justify-between ${
                        cell.dayNum
                          ? isToday
                            ? "bg-indigo-950/40 border-indigo-500/60"
                            : "bg-zinc-950/80 border-zinc-800/90"
                          : "bg-transparent border-transparent"
                      }`}
                    >
                      {cell.dayNum ? (
                        <>
                          <span
                            className={`text-xs font-medium ${
                              isToday ? "text-indigo-300 font-bold" : "text-zinc-400"
                            }`}
                          >
                            {cell.dayNum}
                          </span>
                          <div className="space-y-1 mt-1">
                            {cell.items.map(({ show, meta }) => (
                              <div
                                key={show.id}
                                className="text-[10px] leading-tight px-1.5 py-1 rounded bg-indigo-600/25 border border-indigo-500/40 text-indigo-200 truncate"
                                title={`${show.title} (${meta.season}-р улирал)`}
                              >
                                {show.title}
                              </div>
                            ))}
                          </div>
                        </>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Upcoming List */}
            <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-3">
              <h3 className="text-base font-semibold text-white">
                Товлогдсон гарах өдрүүд ({upcomingReleases.length})
              </h3>
              {upcomingReleases.length === 0 ? (
                <p className="text-xs text-zinc-400">
                  Одоогоор гарах өдөр тохируулсан цуврал алга байна.
                </p>
              ) : (
                <div className="divide-y divide-zinc-800">
                  {upcomingReleases.map(({ show, meta, isPast, isToday }) => (
                    <div
                      key={show.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                    >
                      <div>
                        <span className="font-medium text-white">{show.title}</span>
                        <span className="text-xs text-zinc-400 ml-2">
                          {meta.season}-р улирал • {show.current_episode}/
                          {show.total_episodes} анги
                        </span>
                      </div>
                      <span
                        className={`text-xs px-2.5 py-1 rounded-full self-start sm:self-auto ${
                          isToday
                            ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                            : isPast
                            ? "bg-zinc-800 text-zinc-400"
                            : "bg-sky-500/15 text-sky-300 border border-sky-500/30"
                        }`}
                      >
                        {isToday
                          ? `Өнөөдөр (${meta.nextEpisodeDate})`
                          : meta.nextEpisodeDate}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* TAB 3: Statistics & Ratings */}
        {activeTab === "stats" && (
          <section className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-5">
                <p className="text-xs text-zinc-400">Хамгийн их үзсэн төрөл</p>
                <p className="text-2xl font-bold text-indigo-400 mt-1">
                  {stats.topGenre}
                </p>
                <p className="text-xs text-zinc-500 mt-1">
                  Нийт {stats.totalMinutes} минут үзсэн
                </p>
              </div>
              <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-5">
                <p className="text-xs text-zinc-400">Дундаж үнэлгээ</p>
                <p className="text-2xl font-bold text-amber-400 mt-1">
                  ★ {stats.avgRating} / 10
                </p>
                <p className="text-xs text-zinc-500 mt-1">
                  Дууссан цуврал: {stats.completedCount}
                </p>
              </div>
              <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-5">
                <p className="text-xs text-zinc-400">Нийт хуримтлагдсан улирал</p>
                <p className="text-2xl font-bold text-emerald-400 mt-1">
                  {stats.totalSeasons}
                </p>
                <p className="text-xs text-zinc-500 mt-1">
                  Нийт {stats.watchedEpisodes} анги
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-4">
              <h3 className="text-base font-semibold text-white">
                Төрөл тус бүрийн статистик ба үнэлгээ
              </h3>
              {stats.sortedGenres.length === 0 ? (
                <p className="text-xs text-zinc-400">Статистик гаргахад өгөгдөл алга.</p>
              ) : (
                <div className="space-y-3">
                  {stats.sortedGenres.map((g) => (
                    <div
                      key={g.name}
                      className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div>
                        <p className="text-sm font-semibold text-white">{g.name}</p>
                        <p className="text-xs text-zinc-400">
                          {g.count} цуврал • {g.episodes} анги үзсэн
                        </p>
                      </div>
                      <span className="text-xs font-semibold px-3 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 self-start sm:self-auto">
                        Дундаж оноо: ★ {g.avgRating}/10
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}