import { screen } from "@testing-library/vue";

import WorkDescription from "../components/WorkDescription.vue";
import { render } from "@/tests/utils";

/**
 * The component decides whether to offer "Read more" by comparing the
 * paragraph's scroll height to its client height. jsdom does no layout and
 * reports 0 for both, so the two heights are stubbed to stand in for text of a
 * given number of lines under the two-line clamp (20px per line).
 */
const stubLines = (lines: number) => {
  vi.spyOn(HTMLParagraphElement.prototype, "clientHeight", "get").mockReturnValue(40);
  vi.spyOn(HTMLParagraphElement.prototype, "scrollHeight", "get").mockReturnValue(lines * 20);
};

describe("WorkDescription", () => {
  it("renders the overview text", () => {
    render(WorkDescription, {
      props: { overview: "A great film about things." },
    });

    expect(screen.getByText("A great film about things.")).toBeInTheDocument();
  });

  it("renders nothing when there is no overview", () => {
    const { container } = render(WorkDescription, { props: { overview: "" } });

    expect(container).toBeEmptyDOMElement();
  });

  it("does not offer Read more when the overview fits the clamp", async () => {
    stubLines(2);

    render(WorkDescription, { props: { overview: "Short text." } });

    await expect(screen.findByText("Short text.")).resolves.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /read more/i })).not.toBeInTheDocument();
  });

  it("does not offer Read more when it would hide only one line", async () => {
    stubLines(3);

    render(WorkDescription, { props: { overview: "Three lines of text." } });

    await expect(screen.findByText("Three lines of text.")).resolves.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /read more/i })).not.toBeInTheDocument();
  });

  it("expands and collapses an overview that overflows the clamp", async () => {
    stubLines(4);

    const rendered = render(WorkDescription, {
      props: { overview: "Long text that overflows." },
    });

    await rendered.user.click(await screen.findByRole("button", { name: "Read more" }));

    const showLess = await screen.findByRole("button", { name: "Show less" });
    await rendered.user.click(showLess);

    await expect(screen.findByRole("button", { name: "Read more" })).resolves.toBeInTheDocument();
  });
});
