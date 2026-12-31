import { MEMBER_SERIES_COLORS, memberSeriesColor } from "@/common/chartPalette";

describe("memberSeriesColor", () => {
  it("gives each member their own slot, in fixed order", () => {
    const colors = MEMBER_SERIES_COLORS.map((_, index) => memberSeriesColor(index));

    expect(colors).toStrictEqual([...MEMBER_SERIES_COLORS]);
    expect(new Set(colors).size).toBe(colors.length);
  });

  it("wraps around past the last slot rather than returning nothing", () => {
    const size = MEMBER_SERIES_COLORS.length;

    expect(memberSeriesColor(size)).toBe(memberSeriesColor(0));
    expect(memberSeriesColor(size + 2)).toBe(memberSeriesColor(2));
  });
});
