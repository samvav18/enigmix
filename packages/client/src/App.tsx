import { useCallback, useEffect, useState, type CSSProperties } from "react";
import type { LetterStatus } from "@riddle/shared";
import "./App.css";

type Puzzle = {
  id: number;
  category: string;
  clue: string;
  maxGuesses: number;
};

type GuessRow = { word: string; result: LetterStatus[] };

const KEYS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];
const RANK: Record<LetterStatus, number> = { absent: 0, present: 1, correct: 2 };
const MAX_LEN = 12;

const STORAGE_KEY = "mastisk-progress";
const HELP_KEY = "mastisk-seen-help";

type Saved = {
  puzzleId: number;
  guesses: GuessRow[];
  state: "playing" | "won" | "lost";
  answer: string | null;
  length: number | null;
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
  tv: { label: "TV Show" },
  science: { label: "Science" },
  celebrity: { label: "Celebrity" },
  lyrics: { label: "Music & Lyrics" },
  dialogue: { label: "Movie Dialogue" },
  fillblank: { label: "Fill in the Blank" },
  stock: { label: "Stock Market" },
  logic: { label: "Logic Puzzle" },
};

export default function App() {
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [guesses, setGuesses] = useState<GuessRow[]>([]);
  const [input, setInput] = useState("");
  const [state, setState] = useState<"playing" | "won" | "lost">("playing");
  const [answer, setAnswer] = useState<string | null>(null);
  const [length, setLength] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [shake, setShake] = useState(false);
  const [pressed, setPressed] = useState<string | null>(null);
  const [showHelp, setShowHelp] = useState(() => {
    try {
      return !localStorage.getItem(HELP_KEY);
    } catch {
      return true;
    }
  });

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
          setLength(saved.length ?? null);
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
        JSON.stringify({ puzzleId: puzzle.id, guesses, state, answer, length })
      );
    } catch {
      /* storage unavailable, ignore */
    }
  }, [puzzle, guesses, state, answer, length]);

  const closeHelp = useCallback(() => {
    setShowHelp(false);
    try {
      localStorage.setItem(HELP_KEY, "1");
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!showHelp) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeHelp();
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [showHelp, closeHelp]);

  const addLetter = useCallback(
    (ch: string) => {
      setError("");
      setInput((s) => (s.length < (length ?? MAX_LEN) ? s + ch : s));
    },
    [length]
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
    if (input.length === 0) {
      fail("Type your guess first");
      return;
    }
    if (length !== null && input.length !== length) {
      fail(`Needs ${length} letters`);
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
      if (typeof data.length === "number") setLength(data.length);
      if (data.won) setState("won");
      else if (data.finished) setState("lost");
      if (data.answer) setAnswer(data.answer);
    } catch {
      fail("Could not reach the server");
    }
  }, [puzzle, state, input, length, guesses.length, fail]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (state !== "playing") return;
      if (showHelp) return;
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
  }, [submit, addLetter, erase, flashKey, state, showHelp]);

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
    if (state !== "playing" || showHelp) return;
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

  // tile size is based on the widest row, so long blind guesses never overflow
  const cols = Math.max(5, length ?? 0, ...guesses.map((g) => g.word.length));

  return (
    <div className="app">
      <header className="top">
        <h1 className="logo">Mas<span>Tisk</span></h1>
        <div className="top-right">
          <div className="chances" aria-label={`${chancesLeft} chances left`}>
            <span className="chances-label">Chances</span>
            {Array.from({ length: puzzle.maxGuesses }, (_, i) => (
              <span key={i} className={`orb ${i < chancesLeft ? "on" : ""}`} />
            ))}
          </div>
          <button
            className="help-btn"
            onClick={() => setShowHelp(true)}
            aria-label="How to play"
          >
            ?
          </button>
        </div>
      </header>

      <section className="clue-card">
        <div className="chip">{cat.label}</div>
        <p className="clue-text">{puzzle.clue}</p>
        <div className={`clue-foot ${length !== null ? "unlocked" : ""}`}>
          {length !== null
            ? `Hint unlocked: the answer has ${length} letters`
            : "The letter count unlocks on your last chance"}
        </div>
      </section>

      <div className="board" style={{ "--len": cols } as CSSProperties}>
        {guesses.map((g, r) => (
          <div className="row" key={r}>
            {g.word.split("").map((ch, c) => (
              <div
                key={c}
                className={`tile ${g.result[c]}`}
                style={{ animationDelay: `${c * 0.15}s` }}
              >
                {ch}
              </div>
            ))}
          </div>
        ))}

        {state === "playing" &&
          (length === null ? (
            <div className={`blind-line ${shake ? "shake" : ""}`}>
              <span>{input}</span>
              <span className="caret" />
              {input.length === 0 && (
                <span className="blind-placeholder">Type your guess…</span>
              )}
            </div>
          ) : (
            <div className={`row ${shake ? "shake" : ""}`}>
              {Array.from({ length }, (_, c) => (
                <div
                  key={c}
                  className={`tile ${input[c] ? "filled" : ""} ${
                    c === input.length ? "cursor" : ""
                  }`}
                >
                  {input[c] ?? ""}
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
              Solved in {guesses.length} {guesses.length === 1 ? "guess" : "guesses"}!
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

      {showHelp && (
        <div className="modal-backdrop" onClick={closeHelp}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="How to play"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-stamp">Case rules</div>
            <h2>How to play</h2>
            <ol className="rules">
              <li>
                Read the clue. It can be a riddle, a math problem, a GK question,
                a fill in the blank, and more.
              </li>
              <li>
                Type your answer and press <strong>Enter</strong>. It must be a real word.
              </li>
              <li>
                You get <strong>3 chances</strong>. Math, science, logic and history
                give <strong>2</strong>.
              </li>
              <li>
                After each guess, a <span className="sw yellow">yellow</span> letter is
                in the answer, and a <span className="sw red">red</span> letter is not.
                Positions are never shown.
              </li>
              <li>
                The number of letters is hidden at first. It unlocks on your
                <strong> last chance</strong>, and your final guess must match it.
              </li>
              <li>A new puzzle arrives every day.</li>
            </ol>
            <button className="modal-btn" onClick={closeHelp}>
              Got it, let's play
            </button>
          </div>
        </div>
      )}
    </div>
  );
}