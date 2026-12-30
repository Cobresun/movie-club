import { hasValue } from "../../../../lib/checks/checks.js";

export const MAX_DISCUSSION_QUESTIONS = 5;

const MAX_QUESTION_WORDS = 15;

/** The wording a provider supplies for one work; the rules are shared. */
export interface DiscussionSubject {
  /** The work as the prompt names it, e.g. `"Heat" (1995)`. */
  label: string;
  /** What the work is called in a sentence: "film", "book", "episode". */
  unit: string;
  /** "movie club", "book club". */
  club: string;
  /** What the club has just done with it: "watched", "read". */
  finished: string;
  /** What a question may draw on, when the kind of work limits it. */
  scope?: string;
  /** A short summary that helps the model place the work. */
  premise?: string;
}

export function discussionPrompt(subject: DiscussionSubject): string {
  const premise = hasValue(subject.premise) ? `\n\nWhat happens: ${subject.premise}` : "";
  const scope = hasValue(subject.scope) ? `\n\n${subject.scope}` : "";
  return `Write 3 to ${MAX_DISCUSSION_QUESTIONS} discussion questions about ${subject.label} for a ${subject.club} that has just ${subject.finished} it. People read them on their phones while writing their reviews, so each one should make them grin and want to answer right away.${premise}${scope}

Write each question the way a friend would ask it across the table:
- One short question, ${MAX_QUESTION_WORDS} words at most. Shorter is better.
- Playful and easy to answer off the top of your head: hot takes, "would you rather", who was right, best or worst moment, what you'd have done in their shoes.
- Debates are great: pick questions friends will happily disagree on.
- No preamble, no setup, no quoting the plot back, no academic words ("themes", "explore", "symbolism", "narrative").

For tone only, about an imaginary work (never reuse it): write "Was Captain Mira right to blow up the bridge?" rather than "In the climactic third act, Captain Mira makes the fateful decision to destroy the bridge; to what extent does this choice reflect the film's broader exploration of duty versus personal loyalty?"

Every question must be specific to THIS ${subject.unit}, naming its actual characters, scenes or moments, never a generic question that could apply to any ${subject.unit}.

If you do not recognize this ${subject.unit} or cannot confirm it is real, return 0 questions.`;
}
