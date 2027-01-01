export const PODIUM_PLACES = [1, 2, 3] as const;
export type PodiumPlace = (typeof PODIUM_PLACES)[number];
