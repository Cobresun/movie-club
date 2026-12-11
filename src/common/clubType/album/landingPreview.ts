import { type LandingPreview } from "../types";
import bratSvg from "@/assets/images/landing/brat.svg";
import cowboyCarterSvg from "@/assets/images/landing/cowboy-carter.svg";
import gnxSvg from "@/assets/images/landing/gnx.svg";
import midwestPrincessSvg from "@/assets/images/landing/midwest-princess.svg";

export const albumLandingPreview: LandingPreview = {
  clubName: "Side A Listening Club",
  landscape: false,
  works: [
    {
      title: "GNX",
      subtitle: "Kendrick Lamar",
      posterUrl: gnxSvg,
      scores: { Maya: 8.5, Sam: 9, Priya: 7.5 },
    },
    {
      title: "Brat",
      subtitle: "Charli xcx",
      posterUrl: bratSvg,
      scores: { Maya: 9, Jordan: 8, Sam: 7.5, Priya: 9.5 },
    },
    {
      title: "Cowboy Carter",
      subtitle: "Beyoncé",
      posterUrl: cowboyCarterSvg,
      scores: { Maya: 8, Jordan: 8.5, Sam: 7, Priya: 8 },
    },
    {
      title: "The Rise and Fall of a Midwest Princess",
      subtitle: "Chappell Roan",
      posterUrl: midwestPrincessSvg,
      scores: { Maya: 7.5, Jordan: 9, Sam: 8.5, Priya: 8.5 },
    },
  ],
};
