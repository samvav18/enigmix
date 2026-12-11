import Fastify from "fastify";
import cors from "@fastify/cors";
import type { LetterStatus } from "@riddle/shared";
import fastifyStatic from "@fastify/static";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import puzzles from "./puzzles.json" with { type: "json" };

// Refuse to start if a puzzle is malformed
for (const p of puzzles) {
  if (!/^[A-Z]{3,8}$/.test(p.answer))
    throw new Error(`Puzzle ${p.id}: answer "${p.answer}" must be 3-8 letters, A-Z only`);
}
if (new Set(puzzles.map((p) => p.id)).size !== puzzles.length)
  throw new Error("Duplicate puzzle ids in puzzles.json");

const TWO_CHANCE_CATEGORIES = new Set(["math", "science", "logic", "history"]);

function maxGuessesFor(p: { category: string; chances?: number }) {
  const base = p.chances ?? (TWO_CHANCE_CATEGORIES.has(p.category) ? 2 : 3);
  return Math.min(3, Math.max(1, base));
}

// Blind round: only "in the word" (present) or "not in the word" (absent).
// No positional info. Duplicates are limited to how many times the answer has the letter.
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

// Note: the answer length is NOT sent here anymore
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
  if (typeof guess !== "string" || !/^[A-Za-z]{1,8}$/.test(guess))
    return reply.code(400).send({ error: "Guess must be 1-8 letters" });

  const maxGuesses = maxGuessesFor(puzzle);
  if (!Number.isInteger(attemptNumber) || attemptNumber < 1 || attemptNumber > maxGuesses)
    return reply.code(400).send({ error: "Invalid attempt number" });

  const answerLen = puzzle.answer.length;

  // On the final chance the length is already revealed, so it must match
  const onLastChance = attemptNumber >= maxGuesses;
  if (onLastChance && guess.length !== answerLen)
    return reply.code(400).send({ error: `Needs ${answerLen} letters` });

    const won = guess.toUpperCase() === puzzle.answer;
  const result: LetterStatus[] = won
    ? Array(guess.length).fill("correct") // win celebration only
    : scoreLetters(guess, puzzle.answer); // always: in the word or not
    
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