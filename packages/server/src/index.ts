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

// Scores a guess of ANY length (1-8) against the answer.
// The result has one entry per letter the player typed.
function scoreBlind(guess: string, answer: string): LetterStatus[] {
  const g = guess.toUpperCase();
  const a = answer.toUpperCase();
  const result: LetterStatus[] = Array(g.length).fill("absent");
  const remaining: Record<string, number> = {};

  for (let i = 0; i < a.length; i++) {
    if (i < g.length && g[i] === a[i]) result[i] = "correct";
    else remaining[a[i]] = (remaining[a[i]] ?? 0) + 1;
  }
  for (let i = 0; i < g.length; i++) {
    if (result[i] === "correct") continue;
    if ((remaining[g[i]] ?? 0) > 0) {
      result[i] = "present";
      remaining[g[i]]--;
    }
  }
  return result;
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

  const result = scoreBlind(guess, puzzle.answer);
  const won = guess.toUpperCase() === puzzle.answer;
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