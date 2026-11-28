<template>
  <div class="mx-auto flex max-w-2xl flex-col gap-6 px-4 pt-2 pb-16 text-left">
    <header class="flex flex-col items-center gap-3 text-center">
      <h1 class="text-3xl font-bold sm:text-4xl">
        {{ dailyGame.name }} <span class="text-highlight">#{{ game.puzzle }}</span>
      </h1>
      <p class="text-white/70">
        Guess
        {{
          game.fromArchive ? `the mystery ${noun} from ${puzzleDate}` : `today's mystery ${noun}`
        }}. Every guess is ranked by how close it is — #1 is the answer.
      </p>
      <p
        v-if="!game.fromArchive && !game.finished.value && game.stats.value.streak > 0"
        class="text-highlight flex items-center gap-1.5 text-sm font-semibold"
      >
        <mdicon name="fire" :size="18" aria-hidden="true" />
        {{ streakLine }}
      </p>
      <div class="flex flex-wrap justify-center gap-2">
        <button
          class="bg-lowBackground duration-slow ease-spring flex min-h-[44px] items-center gap-2 rounded-full px-4 text-sm font-semibold ring-1 ring-white/[0.12] transition ring-inset hover:bg-white/10 active:scale-92 active:duration-75"
          @click="showRules = true"
        >
          <mdicon name="help-circle-outline" :size="20" class="text-highlight" />
          How to play
        </button>
        <button
          v-if="!game.finished.value"
          class="bg-lowBackground duration-slow ease-spring flex min-h-[44px] items-center gap-2 rounded-full px-4 text-sm font-semibold ring-1 ring-white/[0.12] transition ring-inset hover:bg-white/10 active:scale-92 active:duration-75"
          @click="confirmingGiveUp = true"
        >
          <mdicon name="flag-outline" :size="20" class="text-highlight" />
          Give up
        </button>
      </div>
      <nav aria-label="Other puzzles" class="flex justify-center gap-4 text-sm">
        <router-link
          v-if="game.fromArchive"
          :to="dailyGame.path"
          class="text-highlight inline-flex items-center gap-1 hover:underline"
        >
          <mdicon name="lightbulb-on-outline" :size="18" />
          Today's puzzle
        </router-link>
        <router-link
          :to="archivePath(dailyGame, game.fromArchive ? puzzle.date : undefined)"
          class="text-highlight inline-flex items-center gap-1 hover:underline"
        >
          <mdicon name="history" :size="18" />
          Past puzzles
        </router-link>
      </nav>
    </header>

    <section
      v-if="game.finished.value"
      aria-labelledby="daily-game-result"
      class="from-secondary to-lowBackground relative flex flex-col items-center gap-4 rounded-xl bg-linear-to-br p-5 text-center shadow-lg sm:p-6"
      :class="{ 'result-pop': celebrating, 'animate-fade-up': finishedNow && !celebrating }"
    >
      <ConfettiBurst v-if="celebrating" />
      <h2 id="daily-game-result" class="text-lg font-semibold text-white/80">
        {{ game.solved.value ? "You got it!" : failedHeading }}
      </h2>
      <div
        class="flex w-full flex-col items-center gap-1 rounded-lg px-4 py-5 ring-2"
        :class="
          game.solved.value
            ? 'bg-green-600/25 ring-green-500/60'
            : 'bg-background/60 ring-highlight/60'
        "
      >
        <p class="flex flex-col items-center gap-1">
          <span class="text-xs font-semibold tracking-wide text-white/60 uppercase"
            >{{ game.fromArchive ? "The" : "Today's" }} {{ noun }} was</span
          >
          <strong class="text-2xl leading-tight font-bold text-balance text-white sm:text-3xl">{{
            game.answer?.title
          }}</strong>
          <span v-if="isDefined(game.answer?.year)" class="text-white/60">{{
            game.answer.year
          }}</span>
        </p>
        <p v-if="game.solved.value" class="mt-1 text-sm text-white/80">
          {{ guessSummary }}
        </p>
      </div>
      <section
        v-if="isDefined(everyone)"
        aria-labelledby="daily-game-everyone"
        class="bg-background/40 flex w-full flex-col items-center gap-3 rounded-lg p-4"
      >
        <h3
          id="daily-game-everyone"
          class="text-xs font-semibold tracking-wide text-white/60 uppercase"
        >
          How everyone did
        </h3>
        <dl class="flex justify-center gap-10">
          <div
            v-for="stat in everyone.stats"
            :key="stat.label"
            role="group"
            :aria-label="stat.label"
            class="flex flex-col items-center"
          >
            <dt class="text-xs font-semibold tracking-wide text-white/60 uppercase">
              {{ stat.label }}
            </dt>
            <dd class="text-3xl font-bold tabular-nums">{{ stat.value }}</dd>
            <dd class="text-xs text-white/60">{{ stat.caption }}</dd>
          </div>
        </dl>
        <p v-if="hasValue(everyone.verdict)" class="text-highlight text-sm font-semibold">
          {{ everyone.verdict }}
        </p>
        <p class="text-sm text-white/70">{{ everyone.summary }}</p>
      </section>
      <section aria-labelledby="daily-game-your-stats" class="flex w-full flex-col gap-2">
        <h3
          id="daily-game-your-stats"
          class="text-xs font-semibold tracking-wide text-white/60 uppercase"
        >
          Your stats
        </h3>
        <dl class="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div
            v-for="(stat, index) in stats"
            :key="stat.label"
            role="group"
            :aria-label="stat.label"
            class="bg-background/40 flex flex-col items-center gap-0.5 rounded-lg px-2 py-3"
          >
            <dt class="text-xs tracking-wide text-white/60 uppercase">{{ stat.label }}</dt>
            <dd
              class="text-2xl font-bold tabular-nums"
              :class="{ 'stat-pop': finishedNow }"
              :style="{ '--i': index }"
            >
              {{ stat.value }}
            </dd>
            <dd v-if="hasValue(stat.caption)" class="text-xs text-white/60">{{ stat.caption }}</dd>
          </div>
        </dl>
      </section>
      <v-btn
        class="duration-slow! ease-spring! px-3 active:scale-92! active:duration-75!"
        :aria-label="shareLabel"
        @click="shareResult"
      >
        <mdicon
          :key="copied ? 'check' : 'share-variant'"
          :name="copied ? 'check' : 'share-variant'"
          :size="20"
          class="mr-2"
          :class="{ 'icon-pop': copied }"
        />
        {{ copied ? "Copied" : "Share result" }}
      </v-btn>
      <CatchUpLink
        :club-type="puzzle.clubType"
        :daily-game="dailyGame"
        :today="today"
        :current="puzzle.date"
      />
      <p v-if="!game.fromArchive" role="timer" class="text-sm text-white/60">
        Next {{ noun }} in
        <span class="font-semibold text-white tabular-nums">{{ countdown }}</span>
      </p>
    </section>

    <template v-else>
      <GuessInput ref="guessInput" :pool="game.pool" :noun="noun" @pick="onPick">
        <button
          class="bg-secondary duration-slow ease-spring ring-highlight/45 flex shrink-0 items-center gap-1.5 rounded-[10px] px-3.5 text-[15px] font-semibold ring-1 transition ring-inset enabled:hover:brightness-125 enabled:active:scale-92 enabled:active:duration-75 disabled:opacity-40"
          :disabled="!game.canHint.value"
          @click="takeHint"
        >
          <mdicon name="lightbulb-on-outline" :size="20" class="text-highlight" />
          <!-- Poppins sits high in its line box; a pixel down centres it on the bulb. -->
          <span class="translate-y-px">Hint</span>
        </button>
      </GuessInput>
      <p v-if="hasValue(notice)" role="status" class="text-highlight -mt-3 text-sm">
        {{ notice }}
      </p>
    </template>

    <section v-if="isDefined(spotlight)" aria-labelledby="daily-game-latest">
      <h2
        id="daily-game-latest"
        class="mb-2 text-sm font-semibold tracking-wide text-white/60 uppercase"
      >
        Latest guess
      </h2>
      <ul>
        <GuessRow
          :key="spotlight.work.id"
          :guess="spotlight"
          highlighted
          :arrival="spotlight.work.id === freshId ? 'featured' : 'none'"
          :closest-yet="spotlightIsClosest"
          :nudge="nudgeFor(spotlight.work.id)"
        />
      </ul>
      <div
        v-if="offerHint"
        class="bg-lowBackground animate-fade-up mt-2 flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-white/80"
      >
        <mdicon name="lightbulb-on-outline" :size="20" class="text-highlight shrink-0" />
        <p class="grow">Three cold in a row.</p>
        <button
          class="text-highlight shrink-0 rounded px-1 font-semibold hover:underline"
          @click="takeHint"
        >
          Get a hint
        </button>
      </div>
    </section>

    <section v-if="hasElements(game.guesses.value)" aria-labelledby="daily-game-guesses">
      <div class="mb-2 flex items-baseline justify-between">
        <h2
          id="daily-game-guesses"
          class="text-sm font-semibold tracking-wide text-white/60 uppercase"
        >
          Your guesses, closest first
        </h2>
        <p class="text-sm text-white/60">{{ countSummary }}</p>
      </div>
      <ul class="flex flex-col gap-2" aria-label="Guesses ranked by closeness">
        <TransitionGroup move-class="transition-transform duration-slow ease-emphasized">
          <GuessRow
            v-for="guess in game.guessesByRank.value"
            :key="guess.work.id"
            :guess="guess"
            :highlighted="guess.work.rank === 1"
            :arrival="listArrival(guess)"
            :nudge="nudgeFor(guess.work.id)"
          />
        </TransitionGroup>
      </ul>
    </section>

    <Teleport to="body">
      <v-modal v-if="showRules" size="sm" z-index="60" @close="showRules = false">
        <section aria-labelledby="daily-game-rules" class="flex flex-col gap-4 text-left">
          <h2 id="daily-game-rules" class="text-xl font-bold">How to play</h2>
          <ul class="list-disc space-y-1.5 pl-5 text-sm text-white/80">
            <li>
              There is one mystery {{ noun }} a day, drawn from {{ game.poolSize }} well-known
              {{ noun }}s. You can guess any of them.
            </li>
            <li>
              Each guess gets a rank: #1 is the answer, #2 the next most similar {{ noun }}, and so
              on down to #{{ game.poolSize }}.
            </li>
            <li>{{ dailyGame.similarityRule }} Nothing you can't see counts.</li>
            <li>
              Stuck? A hint reveals a {{ noun }} halfway between your best guess and the answer.
              Your progress is saved on this device, so you can come back to it.
            </li>
          </ul>
          <v-btn
            class="duration-slow! ease-spring! self-end px-4 active:scale-92! active:duration-75!"
            @click="showRules = false"
            >Got it</v-btn
          >
        </section>
      </v-modal>
    </Teleport>

    <DeleteConfirmationModal
      :show="confirmingGiveUp"
      title="Give up?"
      :message="
        game.fromArchive
          ? `This ${noun} will be revealed.`
          : `Today's ${noun} will be revealed, and your streak will start over.`
      "
      confirm-label="Yes, reveal it"
      @confirm="giveUp"
      @cancel="confirmingGiveUp = false"
    />

    <!-- The banner hides itself from signed-in players. -->
    <SharedPageCtaBanner
      v-if="game.finished.value"
      source="daily_game"
      :utm-source="gameTag(dailyGame.path)"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from "vue";

import { hasElements, hasValue, isDefined } from "@/../lib/checks/checks";
import { type DailyGamePuzzle, type DailyGameWork } from "@/../lib/types/dailyGame";
import { type DailyGameConfig } from "@/common/clubType";
import DeleteConfirmationModal from "@/common/components/DeleteConfirmationModal.vue";
import SharedPageCtaBanner from "@/common/components/SharedPageCtaBanner.vue";
import { useShare } from "@/common/composables/useShare";
import { archivePath, puzzlePath } from "@/features/daily-game/archive";
import CatchUpLink from "@/features/daily-game/components/CatchUpLink.vue";
import ConfettiBurst from "@/features/daily-game/components/ConfettiBurst.vue";
import GuessInput from "@/features/daily-game/components/GuessInput.vue";
import GuessRow from "@/features/daily-game/components/GuessRow.vue";
import { formatPuzzleDate, gameTag, sharedGameUrl } from "@/features/daily-game/game";
import { playerId } from "@/features/daily-game/playerId";
import { untilMidnight, useClock } from "@/features/daily-game/useClock";
import { type RankedGuess, useDailyGame } from "@/features/daily-game/useDailyGame";
import { useDailyGameDayResults, useRecordDailyGameResult } from "@/service/useDailyGame";

const { puzzle, dailyGame, noun, today } = defineProps<{
  puzzle: DailyGamePuzzle;
  dailyGame: DailyGameConfig;
  /** One work of the game's media ("movie"). */
  noun: string;
  /** The player's own date, `YYYY-MM-DD`. */
  today: string;
}>();

const game = useDailyGame(puzzle, dailyGame.name, today);
const puzzleDate = formatPuzzleDate(puzzle.date);
const failedHeading = game.fromArchive ? "Better luck next time" : "Better luck tomorrow";
const { shareText } = useShare();
const { now } = useClock();
const countdown = computed(() => untilMidnight(now.value));

const { mutate: recordResult } = useRecordDailyGameResult(puzzle.clubType, puzzle.date);

// Only a game finished on this visit is sent; reopening a finished day isn't a
// new result. The stats count each puzzle on its own day, so archive plays aren't sent.
watch(game.finished, (finished) => {
  if (!finished || game.fromArchive) return;
  recordResult({
    playerId: playerId(),
    guesses: game.guesses.value.filter((guess) => !guess.hint).map((guess) => guess.work.id),
    hints: game.hintCount.value,
  });
});

const notice = ref<string>();
const confirmingGiveUp = ref(false);
const showRules = ref(false);
const copied = ref(false);

const guessInput = useTemplateRef("guessInput");

// Only what happens during this visit is celebrated: a game restored from
// storage, finished or not, renders still.
const finishedOnArrival = game.finished.value;
const finishedNow = computed(() => game.finished.value && !finishedOnArrival);
const celebrating = computed(() => finishedNow.value && game.solved.value);

const freshId = ref<string>();
const nudged = ref<{ id: string; count: number }>();

const nudgeFor = (id: string) => (nudged.value?.id === id ? nudged.value.count : 0);

const onPick = (work: DailyGameWork) => {
  if (game.guess(work.id) === "duplicate") {
    notice.value = `You already guessed ${work.title} — it's #${work.rank}.`;
    guessInput.value?.shake();
    nudged.value = { id: work.id, count: (nudged.value?.count ?? 0) + 1 };
    return;
  }
  notice.value = undefined;
  freshId.value = work.id;
};

const takeHint = () => {
  game.takeHint();
  freshId.value = game.latestGuess.value?.work.id;
};

const giveUp = () => {
  confirmingGiveUp.value = false;
  game.giveUp();
};

// The answer row already sits at the top of the ranked list once the game is
// over, so the spotlight is only for guesses still in play.
const spotlight = computed(() =>
  game.finished.value || game.guesses.value.length < 2 ? undefined : game.latestGuess.value,
);

const spotlightIsClosest = computed(
  () =>
    isDefined(spotlight.value) &&
    !spotlight.value.hint &&
    game.guessesByRank.value.at(0)?.work.id === spotlight.value.work.id,
);

// A fresh guess gets its full entrance once, wherever the eye is: the
// spotlight when there is one, otherwise its place in the ranked list.
const listArrival = (guess: RankedGuess) => {
  if (guess.work.id !== freshId.value) return "none";
  return isDefined(spotlight.value) ? "quiet" : "featured";
};

// The Hint button is always there, but a player on a cold run is the one
// most likely to want it, so the spotlight offers it once they're stuck.
const STUCK_AFTER_COLD_GUESSES = 3; // Matches "Three" in the offer.

const offerHint = computed(() => {
  const recent = game.guesses.value.slice(-STUCK_AFTER_COLD_GUESSES);
  return (
    game.canHint.value &&
    recent.length === STUCK_AFTER_COLD_GUESSES &&
    recent.every((guess) => !guess.hint && guess.temperature === "cold")
  );
});

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

const hintText = computed(() => plural(game.hintCount.value, "hint", "hints"));

const guessSummary = computed(() => {
  const guesses = plural(game.guessCount.value, "guess", "guesses");
  return game.hintCount.value === 0
    ? `Solved in ${guesses}.`
    : `Solved in ${guesses} with ${hintText.value}.`;
});

const countSummary = computed(() => {
  const guesses = plural(game.guessCount.value, "guess", "guesses");
  return game.hintCount.value === 0 ? guesses : `${guesses} · ${hintText.value}`;
});

const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat("en-US", { style: "percent" });

const stats = computed(() => {
  const { played, won, streak, best, averageGuesses } = game.stats.value;
  return [
    { label: "Played", value: String(played), caption: "" },
    {
      label: "Solved",
      value: percent.format(played === 0 ? 0 : won / played),
      caption: `${won} of ${played}`,
    },
    { label: "Streak", value: String(streak), caption: `Best ${best}` },
    {
      label: "Avg guesses",
      value: isDefined(averageGuesses) ? decimal.format(averageGuesses) : "—",
      caption: "per solve",
    },
  ];
});

// Reopening a finished day, or finishing an old one, reads the day's results;
// finishing today's fills them from recording this result instead.
const { data: dayResults } = useDailyGameDayResults(
  puzzle.clubType,
  puzzle.date,
  () => game.finished.value && (game.fromArchive || finishedOnArrival),
);

const guessesText = (count: number) => (count === 1 ? "guess" : "guesses");

const verdict = (mine: number, average: number) => {
  const gap = Math.abs(average - mine);
  if (gap < 0.05) return "Right on the average.";
  const amount = `${decimal.format(gap)} ${guessesText(gap)}`;
  return mine < average ? `${amount} better than average!` : `${amount} over the average.`;
};

// Compared only with other players: a player's own result in the average
// would otherwise be the whole of it on a quiet day.
const everyone = computed(() => {
  const results = dayResults.value;
  if (!isDefined(results) || !isDefined(results.averageGuesses)) return undefined;
  const counted = game.solved.value && !game.fromArchive ? 1 : 0;
  if (results.solved - counted < 1) return undefined;
  const average = results.averageGuesses;
  const averageStat = {
    label: "Average",
    value: decimal.format(average),
    caption: guessesText(average),
  };
  return {
    stats: game.solved.value
      ? [
          {
            label: "You",
            value: String(game.guessCount.value),
            caption: guessesText(game.guessCount.value),
          },
          averageStat,
        ]
      : [averageStat],
    verdict: game.solved.value ? verdict(game.guessCount.value, average) : undefined,
    summary: `${results.solved} of ${plural(results.players, "player", "players")} solved it${game.fromArchive ? " on the day" : ""}.`,
  };
});

const streakLine = computed(
  () =>
    `${plural(game.stats.value.streak, "day", "days")} in a row. Solve today's to keep it going.`,
);

const shareLabel = computed(() => (copied.value ? "Result copied" : "Share result"));

const shareResult = async () => {
  copied.value = await shareText({
    text: game.share(
      sharedGameUrl(
        window.location.origin,
        dailyGame.path,
        game.fromArchive ? puzzlePath(dailyGame, puzzle.date) : dailyGame.path,
      ),
    ),
    copiedMessage: "Result copied — paste it to your friends!",
  });
};
</script>

<style scoped>
.result-pop {
  animation: result-pop 600ms var(--ease-spring) both;
}
@keyframes result-pop {
  from {
    opacity: 0;
    transform: translateY(12px) scale(0.92);
  }
}

.stat-pop {
  animation: stat-pop 450ms var(--ease-spring) both;
  animation-delay: calc(var(--i) * 90ms + 300ms);
}
@keyframes stat-pop {
  from {
    opacity: 0;
    transform: translateY(6px) scale(0.6);
  }
}

.icon-pop {
  animation: icon-pop 400ms var(--ease-spring);
}
@keyframes icon-pop {
  from {
    transform: scale(0.3) rotate(-30deg);
  }
}
</style>
