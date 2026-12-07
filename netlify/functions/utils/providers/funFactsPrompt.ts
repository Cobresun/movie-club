import { hasValue } from "../../../../lib/checks/checks.js";

export const MAX_FUN_FACTS = 6;

const MAX_FACT_WORDS = 25;

/** The wording a provider supplies for one work; the rules are shared. */
export interface FunFactsSubject {
  /** The work as the prompt names it, e.g. `"Heat" (1995)`. */
  label: string;
  /** What the work is called in a sentence: "film", "book", "episode". */
  unit: string;
  /** "movie club", "book club". */
  club: string;
  /** What the club has just done with it: "watched", "read". */
  finished: string;
  /** What spoilers a fact may contain. */
  spoilers: string;
  /** What counts as trivia for this kind of work. */
  trivia: string;
  /** Who reveals things about this kind of work, and what. */
  revealed: string;
  /** A short summary that helps the model place the work. */
  premise?: string;
}

/**
 * The kind names here must match `FUN_FACT_KINDS`, which the response schema
 * enforces.
 */
export function funFactsPrompt(subject: FunFactsSubject): string {
  const premise = hasValue(subject.premise) ? `\n\nWhat happens: ${subject.premise}` : "";
  return `Share 4 to ${MAX_FUN_FACTS} fun facts about ${subject.label} for a ${subject.club} that has just ${subject.finished} it and is about to discuss it.${premise}

${subject.spoilers}

Label each fact with one of two kinds:
- "trivia": ${subject.trivia}
- "revealed": ${subject.revealed}

Include both kinds whenever the ${subject.unit}'s record supports it, and lead with the most surprising facts.

Write each fact the way a friend leans over mid-conversation and says "wait, did you know…?": playful, conversational and quick.
- One punchy sentence, ${MAX_FACT_WORDS} words at most. Shorter is better.
- Open with the surprising part. Never open with who said it or when ("In a 2024 interview with…", "Director Jane Doe…").
- Credit a source in a few words at the end, only when the fact is something a person said ("…, says the director").
- No filler or hype words ("completely", "massive", "it's worth noting", "interestingly"), and no setup the club already knows from having ${subject.finished} it.

For tone only, about an imaginary work (never reuse it): write "The monster's roar is the sound designer's own voice, slowed way down." rather than "In a 2021 interview, the sound designer revealed that he created the iconic roar of the monster by recording his own voice and then digitally slowing it down."

Every fact must be specific to THIS ${subject.unit} and well documented — never a generic observation that could apply to any ${subject.unit}. Never present a fan theory, rumour or guess as fact. Leave out anything you are not confident is true; if fewer than 4 facts are well documented, share only those.

If you do not recognize this ${subject.unit} or cannot confirm it is real, return 0 facts.`;
}
