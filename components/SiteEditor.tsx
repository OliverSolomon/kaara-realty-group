"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Shown only to people signed in to the workspace while they browse the public website:
 * - a small bar saying they are signed in, with links back to the workspace and to this page's editor;
 * - with Content access (or an item shared with them), an "Edit text" switch (remembered per browser). When it is on, text marked with
 *   data-cms (lib/cmsEditable.ts) can be clicked and changed in place. People with Content access publish straight away; co-editors save a
 *   draft of the item shared with them. Visitors who are not signed in get nothing: the component renders empty.
 */
type Session = { signedIn: false } | { signedIn: true; name: string; email: string; canEdit: boolean; canPublish: boolean };
type Editing = { el: HTMLElement; type: string; id: string; path: string; original: string; multiline: boolean };
/** One saved change. `before` is the text as it was saved, so undo puts back exactly that. */
type Change = { key: string; type: string; id: string; path: string; before: string; after: string; at: number; page: string };
type History = { changes: Change[]; applied: number };

const MODE_KEY = "kaara-edit-text";
const HISTORY_KEY = "kaara-edit-history";
const HISTORY_MAX = 60;

function loadHistory(): History {
  try {
    const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "null") as History | null;
    if (saved && Array.isArray(saved.changes) && typeof saved.applied === "number") return { changes: saved.changes, applied: Math.min(saved.applied, saved.changes.length) };
  } catch {}
  return { changes: [], applied: 0 };
}

function storeHistory(history: History) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  } catch {}
}

const short = (text: string, max = 48) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat ? (flat.length > max ? `${flat.slice(0, max - 1)}…` : flat) : "(empty)";
};
const clock = (at: number) => new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Shows the new text everywhere it appears on this page (the same field can be shown twice). */
function showOnPage(change: Pick<Change, "type" | "id" | "path">, value: string) {
  const selector = `[data-cms="${CSS.escape(`${change.type}|${change.id}|${change.path}`)}"]`;
  document.querySelectorAll<HTMLElement>(selector).forEach((el) => {
    el.innerText = value;
  });
}

/** Google's website translator is showing the page in another language (context/LanguageContext.tsx). */
function translated() {
  const root = document.documentElement;
  if (root.classList.contains("translated-ltr") || root.classList.contains("translated-rtl")) return true;
  return /(?:^|;\s*)googtrans=\/[^/]*\/(?!en\b)[^;]+/.test(document.cookie);
}

export default function SiteEditor() {
  const [session, setSession] = useState<Session | null>(null);
  const [on, setOn] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [editing, setEditingState] = useState<Editing | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [page, setPage] = useState<string | null>(null);
  const [box, setBox] = useState<{ top: number; left: number } | null>(null);
  // Nothing renders before the session is known, so reading localStorage here cannot cause a hydration mismatch.
  const [history, setHistoryState] = useState<History>(() => (typeof window === "undefined" ? { changes: [], applied: 0 } : loadHistory()));
  const [showHistory, setShowHistory] = useState(false);
  const [stepping, setStepping] = useState(false);
  const [isTranslated, setIsTranslated] = useState(false);
  // Event handlers read the latest values from refs; the setters below keep refs and state together.
  const editingRef = useRef<Editing | null>(null);
  const historyRef = useRef(history);

  const setEditing = useCallback((next: Editing | null) => {
    editingRef.current = next;
    setEditingState(next);
  }, []);

  const setHistory = useCallback((next: History) => {
    historyRef.current = next;
    setHistoryState(next);
    storeHistory(next);
  }, []);

  useEffect(() => {
    // Another tab edited the website: keep this tab's history in step.
    const onStorage = (event: StorageEvent) => {
      if (event.key !== HISTORY_KEY) return;
      const next = loadHistory();
      historyRef.current = next;
      setHistoryState(next);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    let live = true;
    fetch("/api/admin/session", { credentials: "same-origin", cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { signedIn: false }))
      .then((data: Session) => {
        if (!live) return;
        setSession(data);
        if (data.signedIn && data.canEdit) {
          let saved: string | null = null;
          try {
            saved = localStorage.getItem(MODE_KEY);
          } catch {}
          setOn(saved !== "off");
        }
      })
      .catch(() => live && setSession({ signedIn: false }));
    return () => {
      live = false;
    };
  }, []);

  // Which workspace page edits this document as a whole.
  useEffect(() => {
    if (!session?.signedIn) return;
    const find = () => {
      setPage(document.querySelector<HTMLElement>("[data-cms-page]")?.dataset.cmsPage ?? null);
      setIsTranslated(translated());
    };
    find();
    const timer = setInterval(find, 1500);
    return () => clearInterval(timer);
  }, [session]);

  const canEditHere = Boolean(session?.signedIn && session.canEdit && on);
  const blockedByTranslation = canEditHere && isTranslated;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("cms-edit", canEditHere && !blockedByTranslation);
    return () => root.classList.remove("cms-edit");
  }, [canEditHere, blockedByTranslation]);

  const place = useCallback((el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setBox({ top: r.bottom + window.scrollY + 10, left: Math.max(12, Math.min(r.left + window.scrollX, window.scrollX + window.innerWidth - 300)) });
  }, []);

  const stop = useCallback((restore: boolean) => {
    const current = editingRef.current;
    if (!current) return;
    if (restore) current.el.innerText = current.original;
    current.el.removeAttribute("contenteditable");
    current.el.classList.remove("cms-active");
    setEditing(null);
    setBox(null);
  }, [setEditing]);

  const save = useCallback(async () => {
    const current = editingRef.current;
    if (!current) return;
    const value = current.el.innerText.trim();
    if (value === current.original.trim()) return stop(false);
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/admin/inline", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: current.type, id: current.id, path: current.path, value }) });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; published?: boolean; value?: string; previous?: string | null; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || "Not saved.");
      current.el.innerText = data.value ?? value;
      // Record it for History, Undo and Redo. A new change drops anything that was undone.
      const before = typeof data.previous === "string" ? data.previous : current.original.trim();
      const { changes, applied } = historyRef.current;
      const change: Change = { key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, type: current.type, id: current.id, path: current.path, before, after: data.value ?? value, at: Date.now(), page: location.pathname };
      const kept = [...changes.slice(0, applied), change].slice(-HISTORY_MAX);
      setHistory({ changes: kept, applied: kept.length });
      stop(false);
      setNote({ ok: true, text: data.published ? "Published. Visitors see it on their next visit." : "Saved as a draft. It goes live when the draft is published in the workspace." });
    } catch (error) {
      setNote({ ok: false, text: (error as Error).message });
    } finally {
      setBusy(false);
    }
  }, [stop, setHistory]);

  /** Saves one value back to the website, the same way an edit does. */
  const write = useCallback(async (change: Change, value: string) => {
    const res = await fetch("/api/admin/inline", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: change.type, id: change.id, path: change.path, value }) });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; published?: boolean; value?: string; error?: string };
    if (!res.ok || !data.ok) throw new Error(data.error || "Not saved.");
    showOnPage(change, data.value ?? value);
    return Boolean(data.published);
  }, []);

  /** Moves to the point in history where `target` changes are applied, undoing or redoing one step at a time. */
  const goTo = useCallback(
    async (target: number) => {
      if (editingRef.current) stop(true);
      const { changes } = historyRef.current;
      let { applied } = historyRef.current;
      target = Math.max(0, Math.min(target, changes.length));
      if (target === applied) return;
      setStepping(true);
      setNote(null);
      let published = true;
      try {
        while (applied > target) {
          published = (await write(changes[applied - 1], changes[applied - 1].before)) && published;
          applied -= 1;
          setHistory({ changes, applied });
        }
        while (applied < target) {
          published = (await write(changes[applied], changes[applied].after)) && published;
          applied += 1;
          setHistory({ changes, applied });
        }
        setNote({ ok: true, text: published ? "Done. Visitors see it on their next visit." : "Saved as a draft. It goes live when the draft is published in the workspace." });
      } catch (error) {
        setNote({ ok: false, text: `Stopped: ${(error as Error).message}` });
      } finally {
        setStepping(false);
      }
    },
    [setHistory, stop, write]
  );

  // Click marked text to edit it.
  useEffect(() => {
    if (!canEditHere || blockedByTranslation) return;
    const onClick = (event: MouseEvent) => {
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-cms]");
      if (!target || target.closest(".site-editor")) return;
      if (editingRef.current?.el === target) {
        // Placing the caret inside text that sits in a link or button must not follow the link.
        if (target.closest("a, button")) event.preventDefault();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (editingRef.current) stop(true);
      const [type, id, path] = (target.dataset.cms ?? "").split("|");
      if (!type || !id || !path) return;
      // Paragraph-like copy takes new lines (Ctrl+Enter saves); headings and short labels save on Enter.
      const multiline = ["P", "DD", "LI"].includes(target.tagName) || Boolean(target.closest("p, dd")) || target.innerText.length > 90;
      target.setAttribute("contenteditable", "plaintext-only");
      if (target.contentEditable !== "plaintext-only") target.setAttribute("contenteditable", "true");
      target.classList.add("cms-active");
      target.focus();
      const range = document.createRange();
      range.selectNodeContents(target);
      range.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      setNote(null);
      setEditing({ el: target, type, id, path, original: target.innerText, multiline });
      place(target);
    };
    const onKey = (event: KeyboardEvent) => {
      const current = editingRef.current;
      // Ctrl+Z and Ctrl+Shift+Z (or Ctrl+Y) step through saved changes while no text is being typed.
      if (!current && (event.ctrlKey || event.metaKey) && !(event.target as HTMLElement | null)?.closest?.("input, textarea, [contenteditable]")) {
        const key = event.key.toLowerCase();
        if (key === "z" || key === "y") {
          event.preventDefault();
          const { applied } = historyRef.current;
          void goTo(key === "y" || event.shiftKey ? applied + 1 : applied - 1);
        }
        return;
      }
      if (!current) return;
      if (event.key === "Escape") {
        event.preventDefault();
        stop(true);
      } else if (event.key === "Enter" && (!current.multiline || event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        void save();
      }
    };
    const onScroll = () => editingRef.current && place(editingRef.current.el);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [canEditHere, blockedByTranslation, place, save, stop, goTo, setEditing]);

  const toggle = () => {
    const next = !on;
    if (!next) stop(true);
    setOn(next);
    try {
      localStorage.setItem(MODE_KEY, next ? "on" : "off");
    } catch {}
  };

  if (!session?.signedIn) return null;
  const first = (session.name || session.email).split(/[\s@]/)[0];
  const [pageType, pageId] = (page ?? "").split("|");
  const pageHref = pageType ? `/admin/content/${pageType}/${encodeURIComponent(pageId || pageType)}` : null;

  return (
    <>
      <div className="site-editor notranslate" translate="no" role="region" aria-label="Workspace">
        {collapsed ? (
          <button type="button" className="site-editor__dot" onClick={() => setCollapsed(false)} aria-label={`Signed in as ${first}. Show workspace bar`}>
            <span aria-hidden="true" />
          </button>
        ) : (
          <div className="site-editor__bar">
            <span className="site-editor__status">
              <span className="site-editor__live" aria-hidden="true" /> Signed in as {first}
            </span>
            <a href="/admin" className="site-editor__link">
              Workspace
            </a>
            {pageHref && session.canEdit && (
              <a href={pageHref} className="site-editor__link">
                Edit page in workspace
              </a>
            )}
            {session.canEdit && (
              <label className="site-editor__switch">
                <input type="checkbox" role="switch" checked={on} onChange={toggle} />
                <span aria-hidden="true" />
                Edit text
              </label>
            )}
            {session.canEdit && (
              <span className="site-editor__steps" role="group" aria-label="Changes">
                <button type="button" onClick={() => void goTo(history.applied - 1)} disabled={stepping || history.applied === 0} title="Undo (Ctrl+Z)" aria-label="Undo">
                  <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
                <button type="button" onClick={() => void goTo(history.applied + 1)} disabled={stepping || history.applied >= history.changes.length} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
                  <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="m15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
                <button type="button" onClick={() => setShowHistory((open) => !open)} aria-expanded={showHistory} disabled={!history.changes.length} className="is-text">
                  History{history.changes.length ? ` (${history.changes.length})` : ""}
                </button>
              </span>
            )}
            <button type="button" className="site-editor__hide" onClick={() => setCollapsed(true)} aria-label="Hide workspace bar">
              ×
            </button>
            {on && blockedByTranslation && <p className="site-editor__note">Switch the website to English to edit text.</p>}
            {on && !blockedByTranslation && !editing && !note && <p className="site-editor__note">{session.canPublish ? "Click any outlined text to change it." : "Click outlined text of an item shared with you to change it."}</p>}
            {stepping && <p className="site-editor__note">Saving…</p>}
            {note && !stepping && <p className={`site-editor__note ${note.ok ? "" : "is-error"}`}>{note.text}</p>}
            {showHistory && history.changes.length > 0 && (
              <div className="site-editor__history">
                <div className="site-editor__history-head">
                  <strong>History</strong>
                  <span>Pick a point to go back or forward to it.</span>
                </div>
                <ol>
                  {history.changes
                    .map((change, index) => ({ change, index }))
                    .reverse()
                    .map(({ change, index }) => {
                      const state = index + 1 === history.applied ? "is-current" : index < history.applied ? "" : "is-undone";
                      return (
                        <li key={change.key}>
                          <button type="button" className={state} disabled={stepping} onClick={() => void goTo(index + 1)} aria-current={index + 1 === history.applied ? "step" : undefined}>
                            <span className="site-editor__history-text">
                              “{short(change.before, 28)}” → “{short(change.after, 36)}”
                            </span>
                            <span className="site-editor__history-meta">
                              {clock(change.at)} · {change.page === "/" ? "Home" : change.page}
                              {index >= history.applied ? " · undone" : ""}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  <li>
                    <button type="button" className={history.applied === 0 ? "is-current" : ""} disabled={stepping} onClick={() => void goTo(0)}>
                      <span className="site-editor__history-text">Before these changes</span>
                      <span className="site-editor__history-meta">Undo everything in this list</span>
                    </button>
                  </li>
                </ol>
                <button type="button" className="site-editor__history-clear" disabled={stepping} onClick={() => { setHistory({ changes: [], applied: 0 }); setShowHistory(false); }}>
                  Clear history (keeps the website as it is)
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {editing && box && (
        <div className="site-editor__tools notranslate" translate="no" style={{ top: box.top, left: box.left }} role="toolbar" aria-label="Edit text">
          <button type="button" onClick={() => void save()} disabled={busy} className="is-primary">
            {busy ? "Saving…" : session.canPublish ? "Publish" : "Save draft"}
          </button>
          <button type="button" onClick={() => stop(true)} disabled={busy}>
            Cancel
          </button>
          <span>{editing.multiline ? "Ctrl+Enter saves · Esc cancels" : "Enter saves · Esc cancels"}</span>
        </div>
      )}
    </>
  );
}
