import { type LandingPreview } from "../types";
import balatroSvg from "@/assets/images/landing/balatro.svg";
import eldenRingSvg from "@/assets/images/landing/elden-ring.svg";
import hadesIiSvg from "@/assets/images/landing/hades-ii.svg";
import outerWildsSvg from "@/assets/images/landing/outer-wilds.svg";

export const videoGameLandingPreview: LandingPreview = {
  clubName: "Save Point",
  landscape: false,
  works: [
    {
      title: "Hades II",
      subtitle: "Supergiant Games",
      posterUrl: hadesIiSvg,
      scores: { Jordan: 8.5, Sam: 9, Priya: 7.5 },
    },
    {
      title: "Balatro",
      subtitle: "LocalThunk",
      posterUrl: balatroSvg,
      scores: { Maya: 8, Jordan: 9.5, Sam: 7, Priya: 8.5 },
    },
    {
      title: "Elden Ring",
      subtitle: "FromSoftware",
      posterUrl: eldenRingSvg,
      scores: { Maya: 9, Jordan: 7, Sam: 9.5, Priya: 6 },
    },
    {
      title: "Outer Wilds",
      subtitle: "Mobius Digital",
      posterUrl: outerWildsSvg,
      scores: { Maya: 9.5, Jordan: 9, Sam: 8.5, Priya: 9 },
    },
  ],
};
