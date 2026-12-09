export type LetterStatus = "correct" | "present" | "absent";

export function scoreGuess(guess: string, answer: string): LetterStatus[] {
  const g = guess.toUpperCase();
  const a = answer.toUpperCase();
  const result: LetterStatus[] = Array(a.length).fill("absent");
  const remaining: Record<string, number> = {};

  // Pass 1: mark greens, and count the answer letters that were not matched
  for (let i = 0; i < a.length; i++) {
    if (g[i] === a[i]) {
      result[i] = "correct";
    } else {
      remaining[a[i]] = (remaining[a[i]] ?? 0) + 1;
    }
  }

  // Pass 2: mark yellows, only while unmatched copies of that letter remain
  for (let i = 0; i < a.length; i++) {
    if (result[i] === "correct") continue;
    if ((remaining[g[i]] ?? 0) > 0) {
      result[i] = "present";
      remaining[g[i]]--;
    }
  }

  return result;
}