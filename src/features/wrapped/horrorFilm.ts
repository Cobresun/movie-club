import { hasElements, isDefined } from "../../../lib/checks/checks.js";
import { type Member } from "../../../lib/types/club";
import { computeMemberLeaderboard, computeTasteSimilarity } from "../statistics/statsComputers";
import { type MemberLeaderboardEntry, type WorkStatsData } from "../statistics/types";
import { firstName } from "@/common/memberName";

type Character = MemberLeaderboardEntry["member"];

/** What became of a member: the horror-film line, and the true fact behind it. */
interface Fate {
  member: Character;
  act: string;
  also: string;
}

export type HorrorFilm =
  | {
      kind: "order";
      /** Soonest lost first. */
      lost: (Fate & { minute: number })[];
      /** How many more were lost than there is room to list. */
      unlisted: number;
      survivor: Fate;
      /** Members who scored too little to be placed. */
      stayedHome: Character[];
    }
  | { kind: "together"; cast: Character[]; lowest: string; highest: string };

const MIN_SCORES = 3;
const MAX_LISTED = 9;
/** Averages closer than this put nobody ahead of anybody. */
const MIN_RANGE = 0.3;
const FIRST_MINUTE = 4;
const LAST_MINUTE = 84;
const mean = (values: number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/** One decimal at most: "7", "7.5". */
const short = (value: number): string => String(Math.round(value * 10) / 10);

const withArticle = (score: number): string =>
  `${short(score).startsWith("8") ? "an" : "a"} ${short(score)}`;

/** The item with the highest rating; the earliest of those that tie. */
function best<T>(items: T[], rate: (item: T) => number): T | undefined {
  return items.reduce<T | undefined>(
    (winner, item) => (!isDefined(winner) || rate(item) > rate(winner) ? item : winner),
    undefined,
  );
}

interface ScoredWork {
  work: WorkStatsData;
  score: number;
  /** Everyone else who scored it. */
  others: { id: string; score: number }[];
}

function scoresOn(work: WorkStatsData): { id: string; score: number }[] {
  return Object.entries(work.userScores).flatMap(([id, score]) =>
    isDefined(score) && !isNaN(score) ? [{ id, score }] : [],
  );
}

function scoredBy(memberId: string, workData: WorkStatsData[]): ScoredWork[] {
  return workData.flatMap((work) => {
    const scores = scoresOn(work);
    const own = scores.find(({ id }) => id === memberId);
    if (!isDefined(own)) return [];
    return [{ work, score: own.score, others: scores.filter(({ id }) => id !== memberId) }];
  });
}

/** How much kinder than the others they were; negative when harsher. */
const gapFrom = ({ score, others }: ScoredWork): number =>
  score - mean(others.map((other) => other.score));

interface Story {
  workData: WorkStatsData[];
  members: Member[];
  countNoun: string;
  /** Everyone placed, soonest lost first and the survivor last. */
  cast: MemberLeaderboardEntry[];
  /** Works already cited, so no two members share a fact. */
  citedWorkIds: Set<string>;
}

interface Role {
  /** How strongly the year supports it; the role goes to the strongest case. */
  strength: number;
  act: string;
  also: string;
  citedWorkId?: string;
}

/** A role one member can take, if their year qualifies them for it. */
type RoleTest = (member: Character, story: Story) => Role | undefined;

const MIN_BELOW_CLUB = 1.5;
const MIN_GAP = 2;
const MIN_MISSED = 3;
const MIN_MISSED_SHARE = 0.25;
const MIN_LIKENESS = 88;
const MIN_TENS = 2;
const MIN_REPEATS = 4;
const MIN_REPEAT_SHARE = 0.3;
const MIN_DISTANCE = 1.2;
const MIN_PICKS = 3;
const MIN_PICK_SHARE = 1.25;
const MIN_OWN_RANGE = 6;
const MIN_DECIMALS = 3;

/** The uncited work they and the others disagreed on most, in one direction. */
function furthestGap(member: Character, story: Story, direction: 1 | -1): ScoredWork | undefined {
  return best(
    scoredBy(member.id, story.workData).filter(
      ({ work, others }) => hasElements(others) && !story.citedWorkIds.has(work.id),
    ),
    (scored) => gapFrom(scored) * direction,
  );
}

const gaveFact = ({ work, score }: ScoredWork): string =>
  `Gave ${withArticle(score)} to ${work.title}`;

const choseTheCabin: RoleTest = (member, { workData, citedWorkIds }) => {
  const clubAverage = mean(workData.flatMap(scoresOn).map(({ score }) => score));
  const averageOf = (work: WorkStatsData) => mean(scoresOn(work).map(({ score }) => score));
  const worst = best(
    workData.filter(
      (work) =>
        work.addedBy === member.id && scoresOn(work).length > 1 && !citedWorkIds.has(work.id),
    ),
    (work) => -averageOf(work),
  );
  if (!isDefined(worst) || averageOf(worst) > clubAverage - MIN_BELOW_CLUB) return undefined;
  return {
    strength: -averageOf(worst),
    act: "Chose the cabin.",
    also: `Also chose ${worst.title}`,
    citedWorkId: worst.id,
  };
};

const befriendedTheMonster: RoleTest = (member, story) => {
  const kindest = furthestGap(member, story, 1);
  if (!isDefined(kindest) || gapFrom(kindest) < MIN_GAP) return undefined;
  return {
    strength: gapFrom(kindest),
    act: "Befriended the monster.",
    also: gaveFact(kindest),
    citedWorkId: kindest.work.id,
  };
};

const wasInTheBathroom: RoleTest = (member, { workData, countNoun }) => {
  const missed = workData.length - scoredBy(member.id, workData).length;
  if (missed < MIN_MISSED || missed / workData.length < MIN_MISSED_SHARE) return undefined;
  return {
    strength: missed,
    act: "Was in the bathroom.",
    also: `Skipped ${missed} ${countNoun}`,
  };
};

const wentBackForAFriend: RoleTest = (member, { workData, members, cast }) => {
  const placed = members.filter(({ id }) => cast.some((entry) => entry.member.id === id));
  const { mostSimilar } = computeTasteSimilarity(workData, placed, member.id);
  const likeness = Math.round(mostSimilar?.similarityPercent ?? 0);
  if (!isDefined(mostSimilar) || likeness < MIN_LIKENESS) return undefined;
  const friend = firstName(mostSimilar.memberB.name);
  return { strength: likeness, act: `Went back for ${friend}.`, also: `${likeness}% alike` };
};

const criticisedTheMask: RoleTest = (member, story) => {
  const harshest = furthestGap(member, story, -1);
  if (!isDefined(harshest) || gapFrom(harshest) > -MIN_GAP) return undefined;
  return {
    strength: -gapFrom(harshest),
    act: "Mocked the mask.",
    also: gaveFact(harshest),
    citedWorkId: harshest.work.id,
  };
};

const ranBackForTheDog: RoleTest = (member, { workData }) => {
  const tens = scoredBy(member.id, workData).filter(({ score }) => score === 10).length;
  if (tens < MIN_TENS) return undefined;
  return {
    strength: tens,
    act: "Saved the dog.",
    also: `Gave ${tens} perfect 10s`,
  };
};

const froze: RoleTest = (member, { workData, countNoun }) => {
  const scores = scoredBy(member.id, workData).map(({ score }) => score);
  const timesGiven = (value: number) => scores.filter((score) => score === value).length;
  const favourite = best(
    [...scores].sort((a, b) => b - a),
    timesGiven,
  );
  if (!isDefined(favourite)) return undefined;
  const repeats = timesGiven(favourite);
  const share = repeats / scores.length;
  if (repeats < MIN_REPEATS || share < MIN_REPEAT_SHARE) return undefined;
  return {
    strength: share,
    act: "Froze.",
    also: `Gave ${repeats} ${countNoun} ${withArticle(favourite)}`,
  };
};

const splitUp: RoleTest = (member, { workData }) => {
  const gaps = scoredBy(member.id, workData)
    .filter(({ others }) => hasElements(others))
    .map((scored) => Math.abs(gapFrom(scored)));
  if (gaps.length < MIN_SCORES || mean(gaps) < MIN_DISTANCE) return undefined;
  return {
    strength: mean(gaps),
    act: `Said "let's split up."`,
    also: `${short(mean(gaps))} points off the group`,
  };
};

const knewAShortcut: RoleTest = (member, { workData, cast, countNoun }) => {
  const picks = workData.filter((work) => work.addedBy === member.id).length;
  if (picks < MIN_PICKS || picks / workData.length < MIN_PICK_SHARE / cast.length) return undefined;
  return {
    strength: picks,
    act: "Knew a shortcut.",
    also: `Picked ${picks} ${countNoun}`,
  };
};

const ranTheWrongWay: RoleTest = (member, { workData }) => {
  const scores = scoredBy(member.id, workData).map(({ score }) => score);
  const lowest = Math.min(...scores);
  const highest = Math.max(...scores);
  if (highest - lowest < MIN_OWN_RANGE) return undefined;
  return {
    strength: highest - lowest,
    act: "Ran upstairs.",
    also: `Gave ${withArticle(lowest)} and ${withArticle(highest)}`,
  };
};

const workedOutTheOdds: RoleTest = (member, { workData }) => {
  const fussy = scoredBy(member.id, workData).filter(({ score }) => !Number.isInteger(score * 2));
  if (fussy.length < MIN_DECIMALS) return undefined;
  return {
    strength: fussy.length,
    act: "Did the math.",
    also: `Gave ${fussy.length} oddly exact scores`,
  };
};

/** Handed out in this order, each to one member: the funniest, most personal first. */
const ROLES: RoleTest[] = [
  choseTheCabin,
  befriendedTheMonster,
  wasInTheBathroom,
  wentBackForAFriend,
  criticisedTheMask,
  ranBackForTheDog,
  froze,
  splitUp,
  knewAShortcut,
  ranTheWrongWay,
  workedOutTheOdds,
];

/** For members no role fits; at least as many as the card can list. */
const SPARE_ACTS = [
  `Said "be right back."`,
  "Checked the fuse box.",
  "Read the old book aloud.",
  "Opened the door.",
  "Stopped for a selfie.",
  "Followed the music.",
  "Checked the basement.",
  `Said "who's there?"`,
];

function castRoles(lost: Character[], story: Story): Fate[] {
  const roles = new Map<string, Role>();
  const uncast = () => lost.filter(({ id }) => !roles.has(id));

  for (const test of ROLES) {
    const contenders = uncast().flatMap((member) => {
      const role = test(member, story);
      return isDefined(role) ? [{ member, role }] : [];
    });
    const winner = best(contenders, ({ role }) => role.strength);
    if (!isDefined(winner)) continue;
    roles.set(winner.member.id, winner.role);
    if (isDefined(winner.role.citedWorkId)) story.citedWorkIds.add(winner.role.citedWorkId);
  }

  uncast().forEach((member, index) => {
    const scored = scoredBy(member.id, story.workData).sort((a, b) =>
      a.work.title.localeCompare(b.work.title),
    );
    const uncited = scored.filter(({ work }) => !story.citedWorkIds.has(work.id));
    const favourite = best(hasElements(uncited) ? uncited : scored, ({ score }) => score);
    if (!isDefined(favourite)) return;
    story.citedWorkIds.add(favourite.work.id);
    roles.set(member.id, {
      strength: 0,
      act: SPARE_ACTS[index % SPARE_ACTS.length],
      also: gaveFact(favourite),
    });
  });

  return lost.flatMap((member) => {
    const role = roles.get(member.id);
    return isDefined(role) ? [{ member, act: role.act, also: role.also }] : [];
  });
}

/** "Softest scorer, 8.5", or a share of it. */
const extremeFact = (kind: string, { averageScore }: MemberLeaderboardEntry, tied: boolean) =>
  `${tied ? `Joint ${kind}` : kind[0].toUpperCase() + kind.slice(1)} scorer, ${averageScore.toFixed(1)}`;

/**
 * The order the club would be lost in a horror film, which is how trusting they
 * are: the softest scorer goes first and the toughest gets out. Everyone between
 * them gets a part their own year of scores earned.
 */
export function computeHorrorFilm(
  workData: WorkStatsData[],
  members: Member[],
  countNoun: string,
): HorrorFilm | undefined {
  const scorers = computeMemberLeaderboard(workData, members);
  const cast = scorers
    .filter(({ reviewCount }) => reviewCount >= MIN_SCORES)
    .sort((a, b) => {
      if (a.averageScore !== b.averageScore) return b.averageScore - a.averageScore;
      if (a.reviewCount !== b.reviewCount) return b.reviewCount - a.reviewCount;
      return a.member.id.localeCompare(b.member.id);
    });
  const [first, second] = cast;
  const survivor = cast.at(-1);
  if (!isDefined(second) || !isDefined(survivor)) return undefined;

  const range = first.averageScore - survivor.averageScore;
  if (range < MIN_RANGE) {
    return {
      kind: "together",
      cast: cast.map(({ member }) => member),
      lowest: survivor.averageScore.toFixed(1),
      highest: first.averageScore.toFixed(1),
    };
  }

  const story: Story = { workData, members, countNoun, cast, citedWorkIds: new Set() };
  const minuteOf = (average: number) =>
    Math.round(
      FIRST_MINUTE +
        ((LAST_MINUTE - FIRST_MINUTE) * (first.averageScore - average)) / Math.max(range, 0.5),
    );
  const opening = {
    member: first.member,
    minute: FIRST_MINUTE,
    act: "Heard a noise.",
    also: extremeFact("softest", first, second.averageScore === first.averageScore),
  };

  const middle = cast.slice(1, -1);
  const listed = middle.slice(0, MAX_LISTED - 1);
  // With nobody in between, the first to go comes back for a second scene.
  const others = hasElements(middle)
    ? castRoles(
        listed.map(({ member }) => member),
        story,
      ).map((fate, index) => ({ ...fate, minute: minuteOf(listed[index].averageScore) }))
    : castRoles([first.member], story).map((fate) => ({
        ...fate,
        minute: FIRST_MINUTE + 5,
        act: "Came back.",
      }));

  return {
    kind: "order",
    lost: [opening, ...others],
    unlisted: middle.length - listed.length,
    survivor: {
      member: survivor.member,
      act: "Stayed in the car.",
      also: extremeFact("toughest", survivor, cast.at(-2)?.averageScore === survivor.averageScore),
    },
    stayedHome: scorers
      .filter(({ reviewCount }) => reviewCount < MIN_SCORES)
      .map(({ member }) => member),
  };
}
