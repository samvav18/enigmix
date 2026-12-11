import Fastify from "fastify";
import cors from "@fastify/cors";
import type { LetterStatus } from "@riddle/shared";
import fastifyStatic from "@fastify/static";
import path from "node:path";
import fs from "node:fs";
import wordListPath from "word-list";
import { fileURLToPath } from "node:url";
import puzzles from "./puzzles.json" with { type: "json" };

const MAX_LEN = 12; // longest answer/guess allowed

// Refuse to start if a puzzle is malformed
for (const p of puzzles) {
  if (!new RegExp(`^[A-Z]{3,${MAX_LEN}}$`).test(p.answer))
    throw new Error(`Puzzle ${p.id}: answer "${p.answer}" must be 3-${MAX_LEN} letters, A-Z only`);
}
if (new Set(puzzles.map((p) => p.id)).size !== puzzles.length)
  throw new Error("Duplicate puzzle ids in puzzles.json");

// ---------- Guess validation (hybrid) ----------

// Every real English word in the list
const dictionary = new Set(
  fs
    .readFileSync(wordListPath, "utf8")
    .split("\n")
    .map((w) => w.trim().toUpperCase())
    .filter((w) => w.length >= 3 && w.length <= MAX_LEN)
);

// Extra accepted words: slang and common names. Add to this whenever a tester says "X was rejected".
const EXTRA_WORDS = [
  "NEPAL", "INDIA", "CHINA", "JAPAN", "KOREA", "ITALY", "SPAIN", "FRANCE",
  "GERMANY", "RUSSIA", "BRAZIL", "CANADA", "MEXICO", "EGYPT", "TURKEY",
  "GREECE", "SWEDEN", "NORWAY", "POLAND", "UKRAINE", "AUSTRIA", "BELGIUM",
  "IRELAND", "ENGLAND", "AFRICA", "ASIA", "EUROPE", "AMERICA",
  "PARIS", "LONDON", "TOKYO", "DELHI", "MUMBAI", "SYDNEY", "ROME", "BERLIN",
  "MOSCOW", "DUBAI", "CAIRO", "LAGOS", "LIMA", "OSLO", "KATHMANDU",
  "PAKISTAN", "BHUTAN", "TIBET", "CEYLON",
  "RIZZ", "GOAT", "MEME", "SKIBIDI", "YEET", "VIBE", "NOOB", "EMOJI",
];
for (const w of EXTRA_WORDS) {
  if (w.length >= 3 && w.length <= MAX_LEN) dictionary.add(w);
}
// Every puzzle answer is also an accepted word
for (const p of puzzles) dictionary.add(p.answer);

// Categories whose answers are ordinary words: a real word is required
const STRICT_CATEGORIES = new Set([
  "riddle", "idiom", "proverb", "fillblank", "math", "logic", "science",
]);

// Loose "could this be a word or a name?" check for name-based categories
function looksLikeWord(w: string): boolean {
  if (!/[AEIOUY]/.test(w)) return false; // needs a vowel
  if (/(.)\1\1/.test(w)) return false; // no letter 3 times in a row
  if (/[^AEIOUY]{5,}/.test(w)) return false; // no 5 consonants in a row
  if (/[QJXZ]{2,}/.test(w)) return false; // no clusters of rare letters
  if (/Q(?!U)/.test(w)) return false; // Q must be followed by U
  return true;
}

function isAcceptableGuess(upper: string, category: string): boolean {
  if (dictionary.has(upper)) return true;
  if (STRICT_CATEGORIES.has(category)) return false;
  return looksLikeWord(upper);
}

// ---------- Game rules ----------

const TWO_CHANCE_CATEGORIES = new Set(["math", "science", "logic", "history"]);

function maxGuessesFor(p: { category: string; chances?: number }) {
  const base = p.chances ?? (TWO_CHANCE_CATEGORIES.has(p.category) ? 2 : 3);
  return Math.min(3, Math.max(1, base));
}

// Only "in the word" (present) or "not in the word" (absent). No positional info.
function scoreLetters(guess: string, answer: string): LetterStatus[] {
  const remaining: Record<string, number> = {};
  for (const ch of answer.toUpperCase()) remaining[ch] = (remaining[ch] ?? 0) + 1;

  return guess
    .toUpperCase()
    .split("")
    .map((ch) => {
      if ((remaining[ch] ?? 0) > 0) {
        remaining[ch]--;
        return "present" as const;
      }
      return "absent" as const;
    });
}

const START_DATE = Date.UTC(2026, 11, 8); // Dec 8, 2026

function getTodayPuzzle() {
  const days = Math.floor((Date.now() - START_DATE) / 86_400_000);
  const index = ((days % puzzles.length) + puzzles.length) % puzzles.length;
  return puzzles[index];
}

const app = Fastify({ logger: true });
await app.register(cors, { origin: true });

// The answer length is NOT sent here
app.get("/api/puzzle/today", async () => {
  const p = getTodayPuzzle();
  return {
    id: p.id,
    category: p.category,
    clue: p.clue,
    maxGuesses: maxGuessesFor(p),
  };
});

app.post<{
  Body: { puzzleId: number; guess: string; attemptNumber: number };
}>("/api/guess", async (req, reply) => {
  const { puzzleId, guess, attemptNumber } = req.body ?? {};
  const puzzle = puzzles.find((p) => p.id === puzzleId);

  if (!puzzle) return reply.code(404).send({ error: "Puzzle not found" });
  if (typeof guess !== "string" || !new RegExp(`^[A-Za-z]{3,${MAX_LEN}}$`).test(guess))
    return reply.code(400).send({ error: `Guess must be 3-${MAX_LEN} letters` });

  const maxGuesses = maxGuessesFor(puzzle);
  if (!Number.isInteger(attemptNumber) || attemptNumber < 1 || attemptNumber > maxGuesses)
    return reply.code(400).send({ error: "Invalid attempt number" });

  const answerLen = puzzle.answer.length;

  // On the final chance the length is already revealed, so it must match
  const onLastChance = attemptNumber >= maxGuesses;
  if (onLastChance && guess.length !== answerLen)
    return reply.code(400).send({ error: `Needs ${answerLen} letters` });

  const upper = guess.toUpperCase();

  if (upper !== puzzle.answer && !isAcceptableGuess(upper, puzzle.category))
    return reply.code(400).send({ error: "Not a real word" });

  const won = upper === puzzle.answer;
  const result: LetterStatus[] = won
    ? Array(guess.length).fill("correct") // win celebration only
    : scoreLetters(guess, puzzle.answer);

  const finished = won || onLastChance;

  return {
    result,
    won,
    finished,
    answer: finished ? puzzle.answer : undefined,
    // reveal the length once the NEXT guess is the last one
    length: attemptNumber + 1 >= maxGuesses ? answerLen : undefined,
  };
});

const here = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(here, "../../client/dist");
if (fs.existsSync(clientDist)) {
  await app.register(fastifyStatic, { root: clientDist });
}

const port = Number(process.env.PORT) || 3001;
await app.listen({ port, host: "0.0.0.0" });