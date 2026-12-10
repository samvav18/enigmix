import { useCallback, useEffect, useState, type CSSProperties } from "react";
import type { LetterStatus } from "@riddle/shared";
import "./App.css";

type Puzzle = {
  id: number;
  category: string;
  clue: string;
  length: number;
  maxGuesses: number;
};

type GuessRow = { word: string; result: LetterStatus[] };

const KEYS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];
const RANK: Record<LetterStatus, number> = { absent: 0, present: 1, correct: 2 };

const STORAGE_KEY = "enigmix-progress";

type Saved = {
  puzzleId: number;
  guesses: GuessRow[];
  state: "playing" | "won" | "lost";
  answer: string | null;
};

function loadSaved(puzzleId: number): Saved | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Saved;
    return saved.puzzleId === puzzleId ? saved : null;
  } catch {
    return null;
  }
}

const CATEGORY: Record<string, { label: string }> = {
  riddle: { label: "Riddle" },
  math: { label: "Math" },
  gk: { label: "General Knowledge" },
  idiom: { label: "Idiom" },
  proverb: { label: "Proverb" },
  history: { label: "History" },
  meme: { label: "Meme" },
  music: { label: "Music" },
  movie: { label: "Movie" },
  celebrity: { label: "Celebrity" },
  lyrics: { label: "Music & Lyrics" },
  dialogue: { label: "Movie Dialogue" },
  fillblank: { label: "Fill in the Blank" },
  stock: { label: "Stock Market" },
  logic: { label: "Logic Puzzle" },
  tv: { label: "TV Show" },
  science: { label: "Science" },
};

export default function App() {
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [guesses, setGuesses] = useState<GuessRow[]>([]);
  const [input, setInput] = useState("");
  const [state, setState] = useState<"playing" | "won" | "lost">("playing");
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [shake, setShake] = useState(false);
  const [pressed, setPressed] = useState<string | null>(null);

  const fail = useCallback((msg: string) => {
    setError(msg);
    setShake(true);
    setTimeout(() => setShake(false), 450);
  }, []);

  useEffect(() => {
  fetch("/api/puzzle/today")
    .then((r) => r.json())
    .then((p: Puzzle) => {
      const saved = loadSaved(p.id);
      if (saved) {
        setGuesses(saved.guesses);
        setState(saved.state);
        setAnswer(saved.answer);
      }
      setPuzzle(p);
    })
    .catch(() => setError("Could not load the puzzle. Is the server running?"));
}, []);

useEffect(() => {
  if (!puzzle) return;
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ puzzleId: puzzle.id, guesses, state, answer })
    );
  } catch {
    /* storage unavailable, ignore */
  }
}, [puzzle, guesses, state, answer]);

  const addLetter = useCallback(
    (ch: string) => {
      setError("");
      setInput((s) => (puzzle && s.length < puzzle.length ? s + ch : s));
    },
    [puzzle]
  );

  const erase = useCallback(() => {
    setError("");
    setInput((s) => s.slice(0, -1));
  }, []);

  const flashKey = useCallback((k: string) => {
    setPressed(k);
    setTimeout(() => setPressed((p) => (p === k ? null : p)), 140);
  }, []);

  const submit = useCallback(async () => {
    if (!puzzle || state !== "playing") return;
    if (input.length !== puzzle.length) {
      fail(`Needs ${puzzle.length} letters`);
      return;
    }
    try {
      const res = await fetch("/api/guess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          puzzleId: puzzle.id,
          guess: input,
          attemptNumber: guesses.length + 1,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        fail(data.error ?? "Something went wrong");
        return;
      }
      setError("");
      setGuesses((g) => [...g, { word: input, result: data.result }]);
      setInput("");
      if (data.won) setState("won");
      else if (data.finished) setState("lost");
      if (data.answer) setAnswer(data.answer);
    } catch {
      fail("Could not reach the server");
    }
  }, [puzzle, state, input, guesses.length, fail]);

  useEffect(() => {
  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (state !== "playing") return;
    if (e.key === "Enter") {
      flashKey("ENTER");
      submit();
    } else if (e.key === "Backspace") {
      flashKey("⌫");
      erase();
    } else if (/^[a-zA-Z]$/.test(e.key)) {
      const k = e.key.toUpperCase();
      flashKey(k);
      addLetter(k);
    }
  };
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}, [submit, addLetter, erase, flashKey, state]);

  // best known status per letter, for the keyboard colors
  const letterStatus: Record<string, LetterStatus> = {};
  for (const row of guesses) {
    row.word.split("").forEach((ch, i) => {
      const s = row.result[i];
      if (!(ch in letterStatus) || RANK[s] > RANK[letterStatus[ch]])
        letterStatus[ch] = s;
    });
  }

  const pressKey = (k: string) => {
    if (state !== "playing") return;
    if (k === "ENTER") submit();
    else if (k === "⌫") erase();
    else addLetter(k);
  };

  if (!puzzle)
    return (
      <div className="app">
        <div className="loading">{error || "Loading today's case…"}</div>
      </div>
    );

  const cat = CATEGORY[puzzle.category] ?? { label: puzzle.category };
  const chancesLeft = puzzle.maxGuesses - guesses.length;

  const rows = Array.from({ length: puzzle.maxGuesses }, (_, r) => {
    if (r < guesses.length)
      return { letters: guesses[r].word, result: guesses[r].result, active: false };
    if (r === guesses.length && state === "playing")
      return { letters: input, result: null, active: true };
    return { letters: "", result: null, active: false };
  });

  return (
    <div className="app">
      <header className="top">
        <h1 className="logo">Enig<span>Mix</span></h1>
        <div className="chances" aria-label={`${chancesLeft} chances left`}>
          <span className="chances-label">Chances</span>
          {Array.from({ length: puzzle.maxGuesses }, (_, i) => (
            <span key={i} className={`orb ${i < chancesLeft ? "on" : ""}`} />
          ))}
        </div>
      </header>

      <section className="clue-card">
        <div className="chip">{cat.label}</div>
        <p className="clue-text">{puzzle.clue}</p>
        <div className="clue-foot">The answer has {puzzle.length} letters</div>
      </section>

      <div className="board" style={{ "--len": puzzle.length } as CSSProperties}>
        {rows.map((row, r) => (
          <div className={`row ${row.active && shake ? "shake" : ""}`} key={r}>
            {Array.from({ length: puzzle.length }, (_, c) => (
              <div
                key={c}
                className={`tile ${row.result ? row.result[c] : ""} ${
                  row.letters[c] ? "filled" : ""
                } ${row.active && c === row.letters.length ? "cursor" : ""}`}
                style={{ animationDelay: row.result ? `${c * 0.15}s` : undefined }}
              >
                {row.letters[c] ?? ""}
              </div>
            ))}
          </div>
        ))}
      </div>

      <div className={`toast ${error ? "show" : ""}`}>{error}</div>

      {state !== "playing" && (
        <div className={`result ${state}`}>
          {state === "won" ? (
            <>
              🎉 Solved in {guesses.length} {guesses.length === 1 ? "guess" : "guesses"}!
            </>
          ) : (
            <>
              Out of chances. The answer was <strong>{answer}</strong>
            </>
          )}
        </div>
      )}

      <div className="keyboard">
        {KEYS.map((row, i) => (
          <div className="kb-row" key={row}>
            {i === 2 && (
              <button
                className={`key wide ${pressed === "ENTER" ? "pressed" : ""}`}
                onClick={() => pressKey("ENTER")}
              >
                Enter
              </button>
            )}
            {row.split("").map((k) => (
              <button
                key={k}
                className={`key ${letterStatus[k] ?? ""} ${pressed === k ? "pressed" : ""}`}
                onClick={() => pressKey(k)}
              >
                {k}
              </button>
            ))}
            {i === 2 && (
              <button
                className={`key wide ${pressed === "⌫" ? "pressed" : ""}`}
                onClick={() => pressKey("⌫")}
              >
                ⌫
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}