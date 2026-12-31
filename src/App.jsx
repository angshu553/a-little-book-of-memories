import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight,
  CircleHelp, ImagePlus, Maximize2, Menu, Music2, Pause, Pencil, Play, Plus,
  Sparkles, Trash2, Upload, Volume2, X,
} from "lucide-react";
import {
  deleteKeepsake, deleteMemory, getKeepsakes, getMemories, saveKeepsake, saveMemory,
} from "./storage.js";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const MONTH_MARKS = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];
const BASE_URL = import.meta.env.BASE_URL;
const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

async function fetchMemoryBundle() {
  const response = await fetch(`${BASE_URL}memories.json`);
  if (!response.ok) throw new Error("The published memory collection could not be loaded.");
  const bundle = await response.json();
  if (!Array.isArray(bundle.memories) || bundle.memories.length !== 12) {
    throw new Error("The memory collection must contain exactly 12 photographs.");
  }
  return bundle;
}

function useObjectUrl(blob) {
  const [url, setUrl] = useState("");

  useEffect(() => {
    if (!blob) {
      setUrl("");
      return undefined;
    }

    const nextUrl = URL.createObjectURL(blob);
    setUrl(nextUrl);
    return () => URL.revokeObjectURL(nextUrl);
  }, [blob]);

  return url;
}

function App() {
  const [opened, setOpened] = useState(false);
  const [month, setMonth] = useState(0);
  const [memories, setMemories] = useState([]);
  const [newYearLetter, setNewYearLetter] = useState("");
  const [newYearSticker, setNewYearSticker] = useState(null);
  const [notes, setNotes] = useState([]);
  const [section, setSection] = useState("months");
  const [modal, setModal] = useState(null);
  const [lightbox, setLightbox] = useState(null);
  const [error, setError] = useState("");
  const [musicUrl, setMusicUrl] = useState("");
  const [musicName, setMusicName] = useState("");
  const [playing, setPlaying] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [volume, setVolume] = useState(0.65);
  const [mobileMenu, setMobileMenu] = useState(false);
  const audioRef = useRef(null);
  const musicInputRef = useRef(null);
  const autoplayAttemptedRef = useRef(false);

  useEffect(() => {
    getMemories().then(async (savedMemories) => {
      if (savedMemories.length) {
        setMemories(savedMemories);
        return;
      }

      const bundle = await fetchMemoryBundle();
      const importedMemories = [];
      for (const metadata of bundle.memories) {
        const imagePath = `${BASE_URL}${metadata.image.replace(/^\/+/, "")}`;
        const response = await fetch(imagePath);
        if (!response.ok) throw new Error(`The ${MONTHS[metadata.month]} photograph could not be loaded.`);
        const memory = { ...metadata, image: await response.blob() };
        await saveMemory(memory);
        importedMemories.push(memory);
      }
      setMemories(importedMemories);
    }).catch((loadError) => {
      setError(`Your saved scrapbook could not be opened: ${loadError.message}`);
    });
    getKeepsakes().then(async (items) => {
      let letter = items.find((item) => item.key === "new-year-letter");
      if (!letter) {
        const bundle = await fetchMemoryBundle();
        if (bundle.letter) {
          letter = { key: "new-year-letter", value: bundle.letter };
          await saveKeepsake(letter);
        }
      }
      setNewYearLetter(letter?.value || "");
      setNewYearSticker(items.find((item) => item.key === "new-year-sticker")?.image || null);

      const savedMusic = items.find((item) => item.key === "background-music");
      if (savedMusic?.audio instanceof Blob) {
        setMusicName(savedMusic.name || "Background music");
        setMusicUrl(URL.createObjectURL(savedMusic.audio));
      } else {
        const musicPath = `${BASE_URL}music.mp3`;
        const response = await fetch(musicPath, { method: "HEAD" });
        if (response.ok && response.headers.get("content-type")?.startsWith("audio/")) {
          setMusicName("Background music");
          setMusicUrl(musicPath);
        }
      }
    }).catch((loadError) => {
      setError(`Your saved keepsakes could not be opened: ${loadError.message}`);
    });
    try {
      const savedNotes = localStorage.getItem("memory-book-notes");
      if (savedNotes !== null) {
        setNotes(JSON.parse(savedNotes));
      } else {
        fetchMemoryBundle().then((bundle) => {
          const initialNotes = Array.isArray(bundle.notes) ? bundle.notes : [];
          localStorage.setItem("memory-book-notes", JSON.stringify(initialNotes));
          setNotes(initialNotes);
        }).catch((loadError) => {
          setError(`Your saved notes could not be opened: ${loadError.message}`);
        });
      }
    } catch (loadError) {
      setError(`Your notes could not be opened: ${loadError.message}`);
    }
  }, []);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);

  useEffect(() => {
    if (!musicUrl || !audioRef.current || autoplayAttemptedRef.current) return;
    autoplayAttemptedRef.current = true;
    const audio = audioRef.current;
    audio.volume = volume;
    audio.play().then(() => {
      setAutoplayBlocked(false);
    }).catch((playError) => {
      if (playError.name === "NotAllowedError") {
        setAutoplayBlocked(true);
        return;
      }
      setError(`The background music could not be played: ${playError.message}`);
    });
  }, [musicUrl, volume]);

  const visibleMemories = useMemo(
    () => memories.filter((memory) => memory.month === month).sort((a, b) => (a.date || "").localeCompare(b.date || "")),
    [memories, month],
  );
  const totalCount = memories.length;

  function persistNotes(next) {
    try {
      localStorage.setItem("memory-book-notes", JSON.stringify(next));
      setNotes(next);
      return true;
    } catch (saveError) {
      setError(`Your note could not be saved: ${saveError.message}`);
      return false;
    }
  }

  async function savePhoto(formData) {
    const editing = modal?.memory;
    if (!editing && totalCount >= 12) {
      setError("This book has room for exactly 12 photographs. Delete a photo before adding another.");
      return;
    }
    try {
      const image = formData.file
        ? new Blob([await formData.file.arrayBuffer()], { type: formData.file.type })
        : editing?.image;
      const nextMemory = {
        id: editing?.id || uid(),
        month: Number(formData.month),
        year: formData.year.trim(),
        caption: formData.caption.trim(),
        date: formData.date,
        description: formData.description.trim(),
        image,
      };
      if (!nextMemory.image) {
        setError("Choose a photograph to save this memory.");
        return;
      }

      await saveMemory(nextMemory);
      setMemories((current) => editing
        ? current.map((memory) => memory.id === editing.id ? nextMemory : memory)
        : [...current, nextMemory]);
      setMonth(nextMemory.month);
      setSection("months");
      setModal(null);
      setError("");
    } catch (saveError) {
      setError(`The photograph could not be saved: ${saveError.message}`);
    }
  }

  async function removePhoto(memory) {
    if (!window.confirm("Remove this photograph and its details from the book?")) return;
    try {
      await deleteMemory(memory.id);
      setMemories((current) => current.filter((item) => item.id !== memory.id));
      setLightbox(null);
    } catch (deleteError) {
      setError(`The photograph could not be deleted: ${deleteError.message}`);
    }
  }

  async function saveNewYearLetter(value) {
    try {
      await saveKeepsake({ key: "new-year-letter", value });
      setNewYearLetter(value);
      setError("");
      return true;
    } catch (saveError) {
      setError(`Your New Year letter could not be saved: ${saveError.message}`);
      return false;
    }
  }

  async function saveNewYearSticker(file) {
    try {
      const image = new Blob([await file.arrayBuffer()], { type: file.type });
      await saveKeepsake({ key: "new-year-sticker", image });
      setNewYearSticker(image);
      setError("");
      return true;
    } catch (saveError) {
      setError(`Your New Year sticker could not be saved: ${saveError.message}`);
      return false;
    }
  }

  async function restoreNewYearSticker() {
    try {
      await deleteKeepsake("new-year-sticker");
      setNewYearSticker(null);
      setError("");
    } catch (removeError) {
      setError(`Your original sticker could not be restored: ${removeError.message}`);
    }
  }

  function saveNote(formData, existing) {
    const next = existing
      ? notes.map((note) => note.id === existing.id ? { ...existing, text: formData.text.trim() } : note)
      : [{ id: uid(), text: formData.text.trim(), createdAt: new Date().toISOString() }, ...notes];
    if (persistNotes(next)) setModal(null);
  }

  function selectSection(next) {
    setSection(next);
    setMobileMenu(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function toggleMusic() {
    if (!audioRef.current || !musicUrl) {
      musicInputRef.current?.click();
      return;
    }
    if (playing) {
      audioRef.current.pause();
      setPlaying(false);
    } else {
      try {
        await audioRef.current.play();
        setAutoplayBlocked(false);
      } catch (playError) {
        if (playError.name === "NotAllowedError") {
          setAutoplayBlocked(true);
          return;
        }
        setError(`The background music could not be played: ${playError.message}`);
      }
    }
  }

  async function handleMusicFile(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      if (musicUrl?.startsWith("blob:")) URL.revokeObjectURL(musicUrl);
      const audio = new Blob([await file.arrayBuffer()], { type: file.type });
      autoplayAttemptedRef.current = false;
      setMusicUrl(URL.createObjectURL(audio));
      setMusicName(file.name);
      setAutoplayBlocked(false);
      await saveKeepsake({ key: "background-music", audio, name: file.name });
    } catch (saveError) {
      setError(`The background music could not be saved on this device: ${saveError.message}`);
    } finally {
      input.value = "";
    }
  }

  function formatDate(date) {
    if (!date) return "";
    return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
  }

  return (
    <div className={`app-shell ${opened ? "is-open" : ""}`}>
      {!opened && <Welcome onOpen={() => setOpened(true)} onPlayMusic={toggleMusic} musicReady={Boolean(musicUrl)} autoplayBlocked={autoplayBlocked} />}
      <div className={`book-layout ${opened ? "book-visible" : ""}`}>
        <aside className={`sidebar ${mobileMenu ? "sidebar-expanded" : ""}`}>
          <div className="brand-lockup">
            <div className="brand-mark"><BookOpen size={19} strokeWidth={1.5} /></div>
            <div><span className="brand-title">little book</span><span className="brand-kicker">OF MEMORIES</span></div>
            <button className="icon-button mobile-menu-button" onClick={() => setMobileMenu(!mobileMenu)} aria-label="Toggle menu"><Menu size={19} /></button>
          </div>
          <div className="sidebar-rule" />
          <p className="nav-label">YOUR COLLECTION</p>
          <button className={`nav-link ${section === "months" ? "active" : ""}`} onClick={() => selectSection("months")}>
            <BookOpen size={17} /> <span>Monthly memories</span><ChevronRight className="nav-arrow" size={15} />
          </button>
          <div className="month-list">
            {MONTHS.map((name, index) => (
              <button key={name} className={`month-link ${section === "months" && month === index ? "selected" : ""}`} onClick={() => { setMonth(index); selectSection("months"); }}>
                <span className="month-number">{MONTH_MARKS[index]}</span>{name}
                <span className="month-count">{memories.filter((memory) => memory.month === index).length || "—"}</span>
              </button>
            ))}
            <button className={`end-chapter-link ${section === "final" ? "selected" : ""}`} onClick={() => selectSection("final")}><Sparkles size={14} /><span>New Year</span><ArrowRight size={13} /></button>
          </div>
          <div className="nav-separator" />
          <button className={`nav-link ${section === "notes" ? "active" : ""}`} onClick={() => selectSection("notes")}><Pencil size={16} /><span>Little notes</span></button>
          <div className="sidebar-bottom">
            <div className="book-progress">
              <div className="progress-title"><span>THE YEAR IN MOMENTS</span><span>{totalCount}/12</span></div>
              <div className="progress-track"><span style={{ width: `${(totalCount / 12) * 100}%` }} /></div>
              <p>{totalCount === 12 ? "A whole year, held close." : `${12 - totalCount} ${12 - totalCount === 1 ? "photograph" : "photographs"} left to tuck away`}</p>
            </div>
            <div className="sidebar-footer"><span>Made for remembering</span><span className="tiny-spark">✳</span></div>
          </div>
        </aside>

        <main className="main-content">
          <header className="topbar">
            <div className="breadcrumb"><span>MY SCRAPBOOK</span><span className="breadcrumb-dot">/</span><span>{section === "months" ? MONTHS[month].toUpperCase() : section === "final" ? "HAPPY NEW YEAR" : section.toUpperCase()}</span></div>
            <div className="topbar-actions">
              <div className="year-pill"><span className="year-dot" /> MY YEAR IN LITTLE THINGS</div>
              <button className={`music-button ${autoplayBlocked ? "music-autoplay-blocked" : ""}`} onClick={toggleMusic} title={musicName || "Choose background music"} aria-label={playing ? "Pause music" : musicUrl ? "Play music" : "Add background music"}><span className={`music-icon ${playing ? "music-playing" : ""}`}>{playing ? <Pause size={14} /> : musicUrl ? <Play size={14} /> : <Music2 size={14} />}</span><span>{playing ? "Pause music" : musicUrl ? "Play Music" : "Add music"}</span></button>
              <input ref={musicInputRef} className="visually-hidden" type="file" accept="audio/*" onChange={handleMusicFile} />
              {musicUrl && <audio ref={audioRef} src={musicUrl} loop preload="auto" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => setError("The background music file could not be loaded.")} />}
              <div className="volume-control"><Volume2 size={14} /><input type="range" min="0" max="1" step="0.05" value={volume} aria-label="Music volume" onChange={(event) => setVolume(Number(event.target.value))} /></div>
            </div>
          </header>

          {error && <div className="error-banner" role="alert">{error}<button onClick={() => setError("")} aria-label="Dismiss error"><X size={15} /></button></div>}

          {section === "months" && (
            <MonthPage
              month={month}
              memories={visibleMemories}
              totalCount={totalCount}
              onAdd={() => setModal({ type: "photo" })}
              onEdit={(memory) => setModal({ type: "photo", memory })}
              onOpen={(memory) => setLightbox(memory)}
              onMonth={setMonth}
              onFinal={() => selectSection("final")}
            />
          )}
          {section === "notes" && <NotesPage notes={notes} onAdd={() => setModal({ type: "note" })} onEdit={(note) => setModal({ type: "note", note })} onDelete={(note) => persistNotes(notes.filter((item) => item.id !== note.id))} />}
          {section === "final" && <NewYearPage
            letter={newYearLetter}
            sticker={newYearSticker}
            onSaveLetter={saveNewYearLetter}
            onSaveSticker={saveNewYearSticker}
            onRestoreSticker={restoreNewYearSticker}
            onBack={() => { setMonth(11); selectSection("months"); }}
          />}

          <footer className="page-footer"><span>A LITTLE BOOK OF MEMORIES</span><span>COLLECTED WITH LOVE, KEPT FOREVER</span><span>✳</span></footer>
        </main>
      </div>

      {modal && (
        <Modal onClose={() => setModal(null)}>
          {modal.type === "photo" && <PhotoForm key={modal.memory?.id || `new-${month}`} memory={modal.memory} month={month} onSave={savePhoto} onClose={() => setModal(null)} />}
          {modal.type === "note" && <NoteForm note={modal.note} onSave={saveNote} onClose={() => setModal(null)} />}
        </Modal>
      )}
      {lightbox && <Lightbox memory={lightbox} onClose={() => setLightbox(null)} onEdit={() => { setModal({ type: "photo", memory: lightbox }); setLightbox(null); }} onDelete={() => removePhoto(lightbox)} onMove={async (nextMonth) => {
        const moved = { ...lightbox, month: Number(nextMonth) };
        try {
          await saveMemory(moved);
          setMemories((current) => current.map((item) => item.id === moved.id ? moved : item));
          setMonth(moved.month);
          setLightbox(null);
        } catch (moveError) {
          setError(`The photograph could not be moved: ${moveError.message}`);
        }
      }} />}
    </div>
  );
}

function Welcome({ onOpen, onPlayMusic, musicReady, autoplayBlocked }) {
  return (
    <section className="welcome-screen">
      <div className="welcome-grain" />
      {musicReady && autoplayBlocked && <button className="welcome-music-button" onClick={onPlayMusic}><Music2 size={14} /> Play Music</button>}
      <div className="welcome-topline"><span className="cover-wordmark"><BookOpen size={17} /> A LITTLE BOOK OF MEMORIES</span><span>PERSONAL ARCHIVE &nbsp;·&nbsp; VOL. 01</span></div>
      <div className="welcome-content">
        <div className="cover-copy">
          <div className="welcome-emblem"><span>✳</span><span className="emblem-line" /><span>A KEEPSAKE FOR THE EVERYDAY</span></div>
          <p className="eyebrow">THE YEAR, AS WE REMEMBER IT</p>
          <h1>A Little Book<br /><em>of Memories</em><span className="cover-title-period">.</span></h1>
          <p className="welcome-subtitle">Some moments deserve<br />to be remembered forever.</p>
          <div className="cover-action-row">
            <button className="open-book-button" onClick={onOpen}><span>Open our memories</span><ArrowRight size={17} /></button>
            <span className="welcome-hint">A year of little things, waiting inside</span>
          </div>
          <div className="cover-index" aria-label="Twelve monthly chapters">
            {MONTHS.map((name, index) => <span key={name}><i>{MONTH_MARKS[index]}</i>{name.slice(0, 3)}</span>)}
          </div>
        </div>
        <div className="cover-art" aria-hidden="true">
          <div className="cover-tape tape-one" />
          <div className="cover-tape tape-two" />
          <div className="cover-page-back" />
          <div className="cover-spread">
            <div className="spread-spine"><span>OUR YEAR</span><span>✳</span><span>VOLUME ONE</span></div>
            <div className="spread-page">
              <span className="spread-overline">COLLECTED IN LITTLE MOMENTS</span>
              <div className="spread-illustration">
                <div className="spread-sun" />
                <div className="spread-hill hill-back" />
                <div className="spread-hill hill-front" />
                <span className="spread-star star-a">✳</span>
                <span className="spread-star star-b">✳</span>
                <span className="spread-hand">the good days<br />and the ordinary ones</span>
              </div>
              <div className="spread-rule" />
              <span className="spread-caption">A year worth keeping close.</span>
            </div>
          </div>
          <div className="cover-stamp"><span>12</span><small>CHAPTERS<br />ONE YEAR</small></div>
          <div className="cover-side-note">made of<br />little things</div>
          <div className="cover-film">
            <span>01</span><span>02</span><span>03</span><span>04</span>
            <div className="film-window"><i /><i /><i /><i /></div>
            <span>05</span><span>06</span><span>07</span><span>08</span>
          </div>
        </div>
      </div>
      <div className="welcome-bottom"><span>GATHERED WITH CARE</span><span className="welcome-ornament">— &nbsp; ✳ &nbsp; —</span><span>KEPT CLOSE, ALWAYS</span></div>
    </section>
  );
}

function MonthPage({ month, memories, totalCount, onAdd, onEdit, onOpen, onMonth, onFinal }) {
  const monthYear = memories.find((memory) => memory.year)?.year || new Date().getFullYear();
  return (
    <div className="content-wrap page-enter">
      <div className="month-nav"><button onClick={() => onMonth((month + 11) % 12)} aria-label="Previous month"><ChevronLeft size={17} /></button><span>CHAPTER {MONTH_MARKS[month]} <i>OF</i> 12</span><button onClick={month === 11 ? onFinal : () => onMonth(month + 1)} aria-label={month === 11 ? "Open final New Year chapter" : "Next month"}><ChevronRight size={17} /></button></div>
      <div className="month-heading-row">
        <div className="month-heading-copy"><p className="eyebrow">{month === 0 ? "A FRESH PAGE" : "A NEW PAGE IN OUR STORY"}</p><h1>{MONTHS[month]}<span className="heading-period">.</span></h1><span className="month-handwritten">chapter {MONTH_MARKS[month]} &nbsp;·&nbsp; {monthYear}</span></div>
        <div className="month-heading-aside"><span className="aside-star">✳</span><p>The little things<br />that made this month <em>ours.</em></p></div>
      </div>
      <div className="monthly-ribbon"><span>{MONTHS[month].toUpperCase()} NOTES FROM THE YEAR</span><span>{String(memories.length).padStart(2, "0")} / 12 PHOTOGRAPHS</span></div>
      {memories.length === 0 ? (
        <div className="month-spread">
          <div className="empty-photo-mount">
            <div className="mount-topline"><span>PHOTO NO. {MONTH_MARKS[month]}</span><span>ORIGINAL PRINT</span></div>
            <div className="mount-frame">
              <div className="mount-inner">
                <div className="mount-mark"><ImagePlus size={22} strokeWidth={1.2} /></div>
                <span className="mount-title">A place for<br />your {MONTHS[month]} moment</span>
                <span className="mount-subtitle">Add your own photograph to begin this page</span>
              </div>
              <span className="mount-corner corner-top-left">✳</span><span className="mount-corner corner-bottom-right">✳</span>
            </div>
            <div className="mount-footer"><span>NO. {MONTH_MARKS[month]} / 12</span><span>THE MEMORY WILL GO HERE</span></div>
            {totalCount >= 12
              ? <p className="limit-message">All 12 photographs are in the book. Move or remove one to make room.</p>
              : <button className="primary-button mount-add-button" onClick={onAdd}><Plus size={16} /> Add this month’s photograph <ArrowRight size={15} /></button>}
          </div>
          <aside className="month-margin">
            <span className="margin-label">A NOTE TO SELF</span>
            <span className="margin-rule" />
            <p className="margin-script">Remember how<br />this month felt.</p>
            <span className="margin-star">✳</span>
            <div className="margin-date"><span>CHAPTER</span><strong>{MONTH_MARKS[month]}</strong><span>OF TWELVE</span></div>
            <div className="margin-film"><i /><i /><i /><i /><i /><i /></div>
          </aside>
        </div>
      ) : (
        <div className="month-gallery-layout">
          <div className="photo-grid">
            {memories.map((memory, index) => <PhotoCard key={memory.id} memory={memory} index={index} onOpen={() => onOpen(memory)} onEdit={() => onEdit(memory)} />)}
            {totalCount < 12 && <button className="add-photo-card" onClick={onAdd}><span className="add-photo-icon"><Plus size={20} /></span><span>Add another moment</span><small>{12 - totalCount} {12 - totalCount === 1 ? "photo" : "photos"} remaining</small></button>}
          </div>
          <aside className="gallery-margin">
            <span className="margin-label">{MONTHS[month].toUpperCase()} · CHAPTER</span>
            <strong>{MONTH_MARKS[month]}<i> / 12</i></strong>
            <p>{String(memories.length).padStart(2, "0")} {memories.length === 1 ? "photograph" : "photographs"} saved this month.</p>
            <span className="margin-star">✳</span>
            <div className="margin-film" role="img" aria-label={`${MONTHS[month]} film strip`}><i /><i /><i /><i /><i /><i /></div>
          </aside>
        </div>
      )}
      <div className="month-endnote"><span>✳</span><p>Some days pass quietly. <em>Those are worth keeping, too.</em></p><span>✳</span></div>
    </div>
  );
}

function NewYearPage({ letter, sticker, onSaveLetter, onSaveSticker, onRestoreSticker, onBack }) {
  const [editing, setEditing] = useState(!letter);
  const [draft, setDraft] = useState(letter);
  const [savingLetter, setSavingLetter] = useState(false);
  const [stickerError, setStickerError] = useState("");
  const stickerInputRef = useRef(null);
  const stickerUrl = useObjectUrl(sticker);

  useEffect(() => {
    setDraft(letter);
    if (letter) setEditing(false);
  }, [letter]);

  async function saveLetter() {
    setSavingLetter(true);
    const saved = await onSaveLetter(draft);
    setSavingLetter(false);
    if (saved) setEditing(false);
  }

  async function changeSticker(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/png", "image/webp"].includes(file.type)) {
      setStickerError("Please choose a PNG or WebP sticker.");
      event.target.value = "";
      return;
    }
    const saved = await onSaveSticker(file);
    setStickerError(saved ? "" : "The sticker could not be saved. Please try again.");
    event.target.value = "";
  }

  return (
    <div className="content-wrap page-enter final-chapter">
      <div className="final-back-row"><button className="text-button" onClick={onBack}><ChevronLeft size={15} /> Back to December</button><span>THE LAST PAGE &nbsp;·&nbsp; CHAPTER 13</span></div>
      <section className="new-year-hero">
        <div className="new-year-glow" aria-hidden="true" />
        <div className="new-year-confetti" aria-hidden="true">{Array.from({ length: 18 }, (_, index) => <i key={index} />)}</div>
        <div className="new-year-spark spark-left" aria-hidden="true">✦</div>
        <div className="new-year-spark spark-right" aria-hidden="true">✧</div>
        <div className="new-year-kicker"><span>✳</span> A NEW CHAPTER BEGINS <span>✳</span></div>
        <h1>HAPPY NEW YEAR <span>✨</span></h1>
        <p>One more year of memories, countless little moments,<br className="desktop-break" /> and a new chapter ahead.</p>
        <div className="new-year-flourish"><span />✳<span /></div>
      </section>

      <section className="heart-letter" aria-labelledby="heart-letter-title">
        <div className="letter-meta"><span>✳ &nbsp; A NOTE TO KEEP</span><span>FOR THE YEAR AHEAD</span></div>
        <h2 id="heart-letter-title">A Little Something <em>From My Heart</em></h2>
        <div className="letter-rule"><span>✳</span></div>
        {editing ? (
          <div className="letter-editor">
            <label htmlFor="new-year-letter">YOUR LETTER</label>
            <textarea
              id="new-year-letter"
              rows="10"
              maxLength={12000}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Write your own letter here. Leave a blank line between paragraphs..."
            />
            <div className="letter-editor-footer"><span>{draft.length.toLocaleString()} / 12,000 characters · Line breaks are kept</span><div><button className="letter-cancel" onClick={() => { setDraft(letter); setEditing(false); }} disabled={!letter}>Cancel</button><button className="primary-button" onClick={saveLetter} disabled={savingLetter}><Check size={15} /> {savingLetter ? "Saving..." : "Save my letter"}</button></div></div>
          </div>
        ) : (
          <div className="letter-reading">
            {letter
              ? <p className="letter-body">{letter}</p>
              : <p className="letter-placeholder">Your words will live here, just as you write them.</p>}
            <button className="letter-edit-button" onClick={() => { setDraft(letter); setEditing(true); }}><Pencil size={14} /> {letter ? "Edit my letter" : "Write my letter"}</button>
          </div>
        )}
        <div className="letter-signoff"><span>WITH LOVE, ALWAYS</span><span>✳</span></div>
      </section>

      <section className="sticker-surprise" aria-labelledby="sticker-heading">
        <div className="sticker-intro"><span className="sticker-overline">ONE LAST LITTLE SURPRISE</span><h2 id="sticker-heading">Tucked in for you</h2><p>A tiny keepsake to finish this chapter.</p></div>
        <div className="sticker-stage">
          <div className="sticker-rays" aria-hidden="true"><i /><i /><i /><i /><i /><i /></div>
          <div className="sticker-art">
            {stickerUrl ? <img src={stickerUrl} alt="Your uploaded New Year sticker" /> : <NewYearSticker />}
          </div>
          <span className="sticker-tag">A LITTLE GOOD LUCK</span>
        </div>
        <div className="sticker-controls">
          <button className="sticker-replace-button" onClick={() => stickerInputRef.current?.click()}><Upload size={14} /> {sticker ? "Replace with my sticker" : "Add my own sticker"}</button>
          {sticker && <button className="sticker-reset-button" onClick={onRestoreSticker}>Restore the little star</button>}
          <input ref={stickerInputRef} className="visually-hidden" type="file" accept="image/png,image/webp,.png,.webp" onChange={changeSticker} />
          {stickerError && <p className="form-error" role="alert">{stickerError}</p>}
          <p>PNG or WebP · Stays on this device</p>
        </div>
        <p className="final-caption">And that's another little chapter to remember. <span>✨</span></p>
      </section>
      <div className="final-end-mark"><span>THE END OF THIS LITTLE BOOK</span><span>✳</span><span>UNTIL NEXT YEAR</span></div>
    </div>
  );
}

function NewYearSticker() {
  return (
    <svg viewBox="0 0 220 220" role="img" aria-label="A smiling little star sticker">
      <path d="m110 13 24 48 53 8-38 38 9 54-48-25-48 25 9-54-38-38 53-8z" fill="#e7c879" stroke="#fffaf0" strokeWidth="12" strokeLinejoin="round" />
      <path d="M74 106c0-22 16-39 36-39s36 17 36 39v19c0 20-16 36-36 36s-36-16-36-36z" fill="#fff3d4" stroke="#9e8453" strokeWidth="3" />
      <circle cx="95" cy="111" r="3.5" fill="#454235" />
      <circle cx="125" cy="111" r="3.5" fill="#454235" />
      <path d="M101 124q9 10 18 0" fill="none" stroke="#705a3f" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="85" cy="122" rx="6" ry="3.5" fill="#d78c75" opacity=".7" />
      <ellipse cx="135" cy="122" rx="6" ry="3.5" fill="#d78c75" opacity=".7" />
      <path d="M91 153q19 15 38 0" fill="none" stroke="#9e8453" strokeWidth="4" strokeLinecap="round" />
      <path d="m150 78 4 8 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1z" fill="#fffaf0" stroke="#c6a85e" strokeWidth="1.5" />
      <path d="m64 82 3 6 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1z" fill="#fffaf0" stroke="#c6a85e" strokeWidth="1.5" />
    </svg>
  );
}

function PhotoCard({ memory, index, onOpen, onEdit }) {
  const imageUrl = useObjectUrl(memory.image);
  return (
    <article className={`photo-card photo-card-${index % 3}`}>
      <button className="photo-image-button" onClick={onOpen} aria-label={`View ${memory.caption || "photograph"}`}>
        <img src={imageUrl} alt={memory.caption || "A saved memory"} loading="lazy" />
        <span className="photo-zoom"><Maximize2 size={14} /></span>
      </button>
      <div className="photo-caption-area">
        <button className="photo-caption" onClick={onOpen}>{memory.caption || "A little moment"}</button>
        {memory.date && <span className="photo-date">{formatShortDate(memory.date)}</span>}
        {memory.description && <p className="photo-description">{memory.description}</p>}
        <button className="edit-photo" onClick={onEdit} aria-label="Edit photograph details"><Pencil size={13} /></button>
      </div>
    </article>
  );
}

function formatShortDate(date) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function NotesPage({ notes, onAdd, onEdit, onDelete }) {
  return (
    <div className="content-wrap page-enter">
      <p className="eyebrow">THINGS I WANT TO REMEMBER</p>
      <div className="section-title-row"><div><h1>Little notes<span className="heading-period">.</span></h1><p className="section-description">A place for the words that don't belong anywhere else.</p></div><button className="primary-button" onClick={onAdd}><Plus size={16} /> Write a note</button></div>
      {notes.length ? <div className="notes-grid">{notes.map((note, index) => <article className={`note-card note-color-${index % 3}`} key={note.id}><span className="note-mark">“</span><p>{note.text}</p><div className="note-card-footer"><span>{new Date(note.createdAt).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}</span><div><button onClick={() => onEdit(note)} aria-label="Edit note"><Pencil size={14} /></button><button onClick={() => onDelete(note)} aria-label="Delete note"><Trash2 size={14} /></button></div></div></article>)}</div> : <div className="simple-empty"><span className="simple-empty-icon"><Pencil size={21} /></span><h2>A blank page, just for you.</h2><p>Save a thought, a small memory, or a few words to come back to.</p><button className="text-button" onClick={onAdd}>Write your first note <ArrowRight size={15} /></button></div>}
    </div>
  );
}

function Modal({ children, onClose }) {
  useEffect(() => {
    function onKeyDown(event) { if (event.key === "Escape") onClose(); }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><div className="modal-panel">{children}</div></div>;
}

function PhotoForm({ memory, month, onSave, onClose }) {
  const [file, setFile] = useState(null);
  const [localError, setLocalError] = useState("");
  const [photoMonth, setPhotoMonth] = useState(memory?.month ?? month);
  const [caption, setCaption] = useState(memory?.caption || "");
  const [date, setDate] = useState(memory?.date || "");
  const [year, setYear] = useState(memory?.year || String(new Date().getFullYear()));
  const [description, setDescription] = useState(memory?.description || "");
  const preview = useObjectUrl(file || memory?.image);

  function handleFile(event) {
    const nextFile = event.target.files?.[0];
    if (!nextFile) return;
    if (!nextFile.type.startsWith("image/")) {
      setLocalError("Please choose an image file.");
      event.target.value = "";
      return;
    }
    setFile(nextFile);
    setLocalError("");
  }

  return (
    <form className="form-content" onSubmit={(event) => { event.preventDefault(); onSave({ file, month: photoMonth, caption, date, year, description }); }}>
      <div className="modal-heading"><div><p className="eyebrow">{memory ? "MAKE IT JUST RIGHT" : "SAVE THIS LITTLE MOMENT"}</p><h2>{memory ? "Edit photograph" : "Add a photograph"}</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={19} /></button></div>
      <label className="upload-zone">
        {preview ? <img className="upload-preview" src={preview} alt="Selected photograph preview" /> : <><span className="upload-icon"><Upload size={19} /></span><strong>Choose a photograph</strong><small>Original image, just as it is</small></>}
        <span className="upload-change">{preview ? "Choose a different photo" : "Browse your device"}</span>
        <input type="file" accept="image/*" onChange={handleFile} />
      </label>
      <div className="form-grid">
        <label className="form-field"><span>ASSIGN TO MONTH <i>*</i></span><div className="select-wrap"><select value={photoMonth} onChange={(event) => setPhotoMonth(Number(event.target.value))}>{MONTHS.map((name, index) => <option value={index} key={name}>{name}</option>)}</select><ChevronDown size={15} /></div></label>
        <label className="form-field"><span>YEAR</span><input value={year} onChange={(event) => setYear(event.target.value)} placeholder={String(new Date().getFullYear())} maxLength="4" /></label>
        <label className="form-field form-full"><span>CAPTION</span><input value={caption} onChange={(event) => setCaption(event.target.value)} placeholder="The afternoon we got lost..." maxLength="100" /></label>
        <label className="form-field"><span>WHEN IT HAPPENED</span><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <label className="form-field form-full"><span>A LITTLE MORE (OPTIONAL)</span><textarea rows="3" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What do you want to remember about this?" maxLength="500" /></label>
      </div>
      {localError && <p className="form-error">{localError}</p>}
      <div className="form-actions"><span><CircleHelp size={14} /> Saved only on this device</span><button className="primary-button" type="submit"><Check size={15} /> {memory ? "Save changes" : "Keep this memory"}</button></div>
    </form>
  );
}

function NoteForm({ note, onSave, onClose }) {
  const [text, setText] = useState(note?.text || "");
  return <form className="form-content" onSubmit={(event) => { event.preventDefault(); if (text.trim()) onSave({ text }, note); }}><div className="modal-heading"><div><p className="eyebrow">A FEW WORDS TO KEEP</p><h2>{note ? "Edit your note" : "Write a little note"}</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={19} /></button></div><label className="form-field"><span>YOUR THOUGHT</span><textarea className="note-textarea" rows="6" autoFocus value={text} onChange={(event) => setText(event.target.value)} placeholder="Some things are too small to say out loud, but too good to forget..." maxLength="1000" /></label><div className="form-actions"><span><Pencil size={14} /> Your own words, kept safe</span><button className="primary-button" type="submit"><Check size={15} /> Keep this note</button></div></form>;
}

function Lightbox({ memory, onClose, onEdit, onDelete, onMove }) {
  const imageUrl = useObjectUrl(memory.image);
  return <div className="lightbox-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><button className="lightbox-close" onClick={onClose} aria-label="Close photo"><X size={21} /></button><div className="lightbox-content"><div className="lightbox-image-wrap"><img src={imageUrl} alt={memory.caption || "A saved memory"} /></div><div className="lightbox-details"><p className="eyebrow">{MONTHS[memory.month].toUpperCase()} {memory.year}</p><h2>{memory.caption || "A little moment"}</h2>{memory.date && <p className="lightbox-date">{formatShortDate(memory.date)}</p>}{memory.description && <p className="lightbox-description">{memory.description}</p>}<label className="move-month"><span>MOVE TO MONTH</span><select value={memory.month} onChange={(event) => onMove(event.target.value)}>{MONTHS.map((name, index) => <option value={index} key={name}>{name}</option>)}</select><ChevronDown size={14} /></label><div className="lightbox-actions"><button onClick={onEdit}><Pencil size={14} /> Edit details</button><button onClick={onDelete}><Trash2 size={14} /> Remove photo</button></div></div></div></div>;
}

export default App;
