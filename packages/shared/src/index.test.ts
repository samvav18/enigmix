import { describe, it, expect } from "vitest";
import { scoreGuess } from "./index";

describe("scoreGuess", () => {
  it("marks an exact match all correct", () => {
    expect(scoreGuess("PIANO", "PIANO")).toEqual([
      "correct", "correct", "correct", "correct", "correct",
    ]);
  });

  it("marks letters not in the word as absent", () => {
    expect(scoreGuess("QUICK", "PIANO")).toEqual([
      "absent", "absent", "present", "absent", "absent",
    ]);
  });

  it("handles duplicate letters in the guess (only one E is credited)", () => {
    // answer has one E, guess has two
    expect(scoreGuess("SPEED", "ABIDE")).toEqual([
      "absent", "absent", "present", "absent", "present",
    ]);
  });

  it("gives green priority over yellow for duplicates", () => {
    expect(scoreGuess("LLAMA", "HELLO")).toEqual([
      "present", "present", "absent", "absent", "absent",
    ]);
  });

  it("is case-insensitive", () => {
    expect(scoreGuess("piano", "PIANO")).toEqual([
      "correct", "correct", "correct", "correct", "correct",
    ]);
  });
});