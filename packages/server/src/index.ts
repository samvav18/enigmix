import Fastify from "fastify";
import cors from "@fastify/cors";
import { scoreGuess } from "@riddle/shared";
import fastifyStatic from "@fastify/static";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import puzzles from "./puzzles.json" with { type: "json" };

const MAX_GUESSES = 3;
const START_DATE = Date.UTC(2026, 11, 8); // Dec 8, 2026

function getTodayPuzzle() {
  const days = Math.floor((Date.now() - START_DATE) / 86_400_000);
  const index = ((days % puzzles.length) + puzzles.length) % puzzles.length;
  return puzzles[index];
}

const app = Fastify({ logger: true });
await app.register(cors, { origin: true });

app.get("/api/puzzle/today", async () => {
  const p = getTodayPuzzle();
  return {
    id: p.id,
    category: p.category,
    clue: p.clue,
    length: p.answer.length,
    maxGuesses: MAX_GUESSES,
  };
});

app.post<{
  Body: { puzzleId: number; guess: string; attemptNumber: number };
}>("/api/guess", async (req, reply) => {
  const { puzzleId, guess, attemptNumber } = req.body ?? {};
  const puzzle = puzzles.find((p) => p.id === puzzleId);

  if (!puzzle) return reply.code(404).send({ error: "Puzzle not found" });
  if (typeof guess !== "string" || guess.length !== puzzle.answer.length)
    return reply.code(400).send({ error: "Wrong guess length" });
  if (!Number.isInteger(attemptNumber) || attemptNumber < 1 || attemptNumber > MAX_GUESSES)
    return reply.code(400).send({ error: "Invalid attempt number" });

  const result = scoreGuess(guess, puzzle.answer);
  const won = result.every((r) => r === "correct");
  const finished = won || attemptNumber >= MAX_GUESSES;

  return {
    result,
    won,
    finished,
    answer: finished ? puzzle.answer : undefined, // only reveal when the game is over
  };
});

const here = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(here, "../../client/dist");
if (fs.existsSync(clientDist)) {
  await app.register(fastifyStatic, { root: clientDist });
}

const port = Number(process.env.PORT) || 3001;
await app.listen({ port, host: "0.0.0.0" });