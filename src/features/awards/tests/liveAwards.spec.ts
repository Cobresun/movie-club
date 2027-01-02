import { within } from "@testing-library/vue";
import { delay, http } from "msw";

import { AwardsStep, type ClubAwards } from "../../../../lib/types/awards";
import YearView from "../views/YearView.vue";
import { awardCategory, awardNominee, awardsApi, awardsYear } from "@/mocks/awards";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { server } from "@/mocks/server";
import { logIn, render } from "@/tests/utils";

mockIntersectionObserver();

function openDevice() {
  const container = document.body.appendChild(document.createElement("section"));
  const { user, pinia } = render(YearView, {
    props: { clubSlug: "test-club", year: "2024" },
    container,
  });
  logIn(pinia);
  return { user, screen: within(container) };
}

/** The same year open on two devices. */
function twoDevices(year: Partial<ClubAwards>) {
  server.use(...awardsApi([awardsYear(2024, year)]));
  return { mine: openDevice(), theirs: openDevice() };
}

const ceremony = {
  step: AwardsStep.Presentation,
  awards: [
    awardCategory("Best Picture", { nominations: [awardNominee(1, { nominatedBy: ["1"] })] }),
    awardCategory("Best Score", { nominations: [awardNominee(2, { nominatedBy: ["1"] })] }),
  ],
};

/** Long enough for an open page to check on the club. */
const aMoment = () => vi.advanceTimersByTimeAsync(10_000);

const reveal = (device: ReturnType<typeof openDevice>) =>
  device.screen.findByRole("button", { name: "And the winner is…" });

describe("awards open on two devices", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"], shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("moves both to the next phase", async () => {
    const { mine, theirs } = twoDevices({ awards: [awardCategory("Best Picture")] });
    await theirs.screen.findByRole("list", { name: "Categories" });

    await mine.user.click(await mine.screen.findByRole("button", { name: /Open nominations/ }));
    await aMoment();

    expect(
      await theirs.screen.findByRole("region", { name: "Your nominations" }),
    ).toBeInTheDocument();
  });

  it("plays a reveal on both, wherever the other one was", async () => {
    const { mine, theirs } = twoDevices(ceremony);
    await theirs.user.click(await theirs.screen.findByRole("button", { name: "Best Score" }));

    await mine.user.click(await reveal(mine));
    await aMoment();

    expect(
      await theirs.screen.findByRole("heading", { level: 2, name: "Best Picture" }),
    ).toBeInTheDocument();
    expect(theirs.screen.getByRole("listitem", { name: "Movie 1, winner" })).toBeInTheDocument();
  });

  it("ends the ceremony on both", async () => {
    const { mine, theirs } = twoDevices({ ...ceremony, revealed: ["Best Picture"] });
    await reveal(theirs);

    await mine.user.click(await reveal(mine));
    await mine.user.click(await mine.screen.findByRole("button", { name: "See all the winners" }));
    await aMoment();

    expect(await theirs.screen.findByRole("list", { name: "Winners" })).toBeInTheDocument();
  });

  it("keeps a member's own change on screen while it is being saved", async () => {
    const { mine } = twoDevices(ceremony);
    server.use(
      http.post("/api/club/:id/awards/:year/reveal", async () => {
        await delay("infinite");
      }),
    );

    await mine.user.click(await reveal(mine));
    await aMoment();

    expect(mine.screen.getByRole("listitem", { name: "Movie 1, winner" })).toBeInTheDocument();
  });
});
