import {
  createRouter,
  createWebHistory,
  START_LOCATION,
  type RouteRecordRaw,
  type NavigationGuardNext,
  type RouteLocationNormalized,
} from "vue-router";

import { hasElements, isDefined, isString } from "../../lib/checks/checks.js";
import { ClubType } from "../../lib/types/generated/db";
import { DEFAULT_CLUB_SECTION } from "../common/clubSections";
import { clubTypeDailyGame, dailyGameClubTypes } from "../common/clubType";
import {
  getLastClubSection,
  rememberClubSection,
  resolveDefaultClubSlug,
} from "../common/composables/useLastClubSlug";
import { dropServedTitle } from "../common/composables/usePageTitle";
import { getSignedInHint } from "../common/composables/useSessionHint";
import { letterboxdAlternativeHead } from "../features/clubs/seo";
import ClubView from "../features/clubs/views/ClubView.vue";
import { localDate } from "../features/daily-game/game";
import ReviewView from "../features/reviews/views/ReviewView.vue";
import ClubRouterView from "./ClubRouterView.vue";
import { loadStatisticsView, loadWatchListView } from "./clubSectionViews";
import { installViewTransitions } from "./viewTransitions";
import { useAuthStore } from "@/stores/auth";

// The landing page is only ever shown to a signed-out visitor: a member who
// opens "/" is redirected to their club before the route's component is
// needed. So it is its own chunk rather than part of what every member
// downloads on every visit.
const loadHomeView = () => import("../features/clubs/views/HomeView.vue");

// For the visitor who will see it, fetch it alongside the session check that
// "/" waits on rather than after it. A browser whose last session was signed
// in is headed for a club instead, and skips the download.
if (window.location.pathname === "/" && !getSignedInHint()) {
  loadHomeView().catch(console.error);
}

const dailyGameRoutes = dailyGameClubTypes().flatMap((clubType) => {
  const dailyGame = clubTypeDailyGame(clubType);
  return isDefined(dailyGame)
    ? [
        {
          path: dailyGame.path,
          name: `DailyGame-${clubType}`,
          component: () => import("../features/daily-game/views/DailyGameView.vue"),
          props: { clubType },
          meta: {
            noAuth: true,
          },
        },
      ]
    : [];
});

// The archive and its past days, apart from `dailyGameRoutes` so shared
// `/play/<club type>` links keep resolving to each game's own page.
const dailyGameArchiveRoutes: RouteRecordRaw[] = dailyGameClubTypes().flatMap((clubType) => {
  const dailyGame = clubTypeDailyGame(clubType);
  if (!isDefined(dailyGame)) return [];
  return [
    {
      path: `${dailyGame.path}/archive`,
      name: `DailyGameArchive-${clubType}`,
      component: () => import("../features/daily-game/views/DailyGameArchiveView.vue"),
      props: (to) => ({
        clubType,
        selected: isString(to.query.day) ? to.query.day : undefined,
      }),
      meta: { noAuth: true },
    },
    {
      path: `${dailyGame.path}/:date(\\d{4}-\\d{2}-\\d{2})`,
      name: `DailyGamePast-${clubType}`,
      component: () => import("../features/daily-game/views/DailyGameView.vue"),
      props: (to) => ({ clubType, date: String(to.params.date) }),
      // Today, or a day still to come for this player, is the game's own page.
      beforeEnter: (to) =>
        String(to.params.date) >= localDate(new Date()) ? dailyGame.path : undefined,
      meta: { noAuth: true },
    },
  ];
});

const checkClubAccess = async (
  to: RouteLocationNormalized,
  from: RouteLocationNormalized,
  next: NavigationGuardNext,
) => {
  const auth = useAuthStore();
  // Membership is read from the cache below, which on a cold load is still
  // being read back from disk when this runs.
  await Promise.all([auth.waitForAuthReady(), auth.waitForCacheRestored()]);
  if (!auth.isLoggedIn) {
    next({
      name: "ClubNotFound",
      query: { redirect: to.fullPath },
    });
    return;
  }

  const clubSlug = to.params.clubSlug;
  if (!isString(clubSlug)) {
    next({ name: "ClubNotFound" });
    return;
  }

  // Membership the cache already confirms lets the navigation through without
  // waiting on a background refetch of the clubs list. Only a club the cache
  // does not know about waits for the list to settle.
  if (auth.isClubMember(clubSlug)) {
    next();
    return;
  }

  // waitForClubsReady waits out any in-flight refetch (e.g. the one triggered
  // by creating or joining a club), so the membership check below usually sees
  // the fresh list rather than a stale cache.
  await auth.waitForClubsReady();
  if (auth.isClubMember(clubSlug)) {
    next();
    return;
  }

  // Safety net: if the create/join invalidation hadn't started its refetch when
  // waitForClubsReady checked, the cache may still be stale. Force one refresh
  // and re-check before declaring the club inaccessible.
  await auth.refreshClubs();
  if (auth.isClubMember(clubSlug)) {
    next();
    return;
  }

  // User is genuinely not a member of this club
  next({ name: "ClubNotFound" });
};

/**
 * Combined guard that first redirects numeric IDs to slugs,
 * then checks club access
 */
const clubGuard = async (
  to: RouteLocationNormalized,
  from: RouteLocationNormalized,
  next: NavigationGuardNext,
) => {
  const auth = useAuthStore();
  const { clubSlug } = to.params;

  // First, check if we need to redirect numeric ID to slug
  if (isString(clubSlug) && /^\d+$/.test(clubSlug)) {
    // Wait for clubs to be ready
    await auth.waitForAuthReady();
    await auth.waitForClubsReady();

    // Look up the club by numeric ID in user's clubs
    const club = auth.userClubs?.find((c) => c.clubId === clubSlug);

    if (club) {
      // Replace the numeric ID with the slug in the full path
      const newPath = to.path.replace(`/club/${clubSlug}`, `/club/${club.slug}`);

      // Redirect to slug-based URL, replacing history entry
      next({
        path: newPath,
        query: to.query, // Preserve query params
        hash: to.hash, // Preserve hash
        replace: true, // Don't add to history
      });
      return;
    }
    // If club not found, continue to access check which will show ClubNotFound
  }

  // No redirect needed, proceed to access check
  return checkClubAccess(to, from, next);
};

/**
 * Guard for movie-only features (Awards). Book clubs are redirected to their
 * club home, mirroring the nav which hides these entries for them.
 */
const movieClubOnly = async (
  to: RouteLocationNormalized,
  from: RouteLocationNormalized,
  next: NavigationGuardNext,
) => {
  const auth = useAuthStore();
  const clubSlug = to.params.clubSlug;
  if (!isString(clubSlug)) {
    next();
    return;
  }
  const findClub = () => auth.userClubs?.find((c) => c.slug === clubSlug);

  if (!isDefined(findClub())) {
    await auth.waitForAuthReady();
    await auth.waitForClubsReady();
  }

  const club = findClub();
  if (club && club.type !== ClubType.MOVIE) {
    next({ name: DEFAULT_CLUB_SECTION, params: { clubSlug } });
    return;
  }
  next();
};

const routes: RouteRecordRaw[] = [
  {
    path: "/",
    name: "Clubs",
    component: loadHomeView,
    beforeEnter: async () => {
      const auth = useAuthStore();
      await Promise.all([auth.waitForAuthReady(), auth.waitForCacheRestored()]);
      if (!auth.isLoggedIn) return undefined;

      // A clubs list already in hand picks the destination without waiting on
      // its revalidation, the way the club guard answers membership. Only an
      // empty or missing one waits to learn whether there are clubs at all.
      if (!hasElements(auth.userClubs)) {
        await auth.waitForClubsReady();
      }
      const clubs = auth.userClubs;

      if (!hasElements(clubs)) {
        return { name: "NewClub", replace: true };
      }

      const slug = resolveDefaultClubSlug(clubs);
      if (!isDefined(slug)) {
        return { name: "NewClub", replace: true };
      }

      return {
        name: "ClubHome",
        params: { clubSlug: slug },
        replace: true,
      };
    },
  },
  {
    path: letterboxdAlternativeHead().path,
    name: "LetterboxdAlternative",
    component: () => import("../features/clubs/views/LetterboxdAlternativeView.vue"),
    meta: {
      noAuth: true,
    },
  },
  {
    path: "/verify-email",
    name: "VerifyEmail",
    component: () => import("../features/auth/views/VerifyEmailView.vue"),
    meta: {
      noAuth: true,
    },
  },
  {
    path: "/forgot-password",
    name: "ForgotPassword",
    component: () => import("../features/auth/views/ForgotPasswordView.vue"),
    meta: {
      noAuth: true,
    },
  },
  {
    path: "/reset-password",
    name: "ResetPassword",
    component: () => import("../features/auth/views/ResetPasswordView.vue"),
    meta: {
      noAuth: true,
    },
  },
  {
    path: "/share/club/:clubSlug/review/:workId",
    name: "SharedReview",
    component: () => import("../features/reviews/views/SharedReviewView.vue"),
    meta: {
      noAuth: true,
    },
  },
  {
    path: "/share/club/:clubSlug/list/:listId",
    name: "SharedList",
    component: () => import("../features/watch-list/views/SharedListView.vue"),
    meta: {
      noAuth: true,
    },
  },
  {
    path: "/share/club/:clubSlug/statistics",
    name: "SharedStatistics",
    component: () => import("../features/statistics/views/SharedStatisticsView.vue"),
    meta: {
      noAuth: true,
    },
  },
  {
    path: "/play",
    name: "DailyGames",
    redirect: () => dailyGameRoutes[0]?.path ?? "/",
  },
  // Results shared as /play/<club type> links still reach their game.
  {
    path: "/play/:clubType",
    redirect: (to) =>
      dailyGameRoutes.find((route) => route.props.clubType === to.params.clubType)?.path ?? "/play",
  },
  ...dailyGameRoutes,
  ...dailyGameArchiveRoutes,
  {
    path: "/profile",
    name: "Profile",
    component: () => import("../features/profile/views/ProfileView.vue"),
    beforeEnter: async (to, from, next) => {
      const auth = useAuthStore();

      await auth.waitForAuthReady();
      if (!auth.isLoggedIn) {
        next({ name: "Clubs" });
      } else {
        next();
      }
    },
    meta: {
      authRequired: true,
    },
  },
  {
    path: "/admin",
    name: "Admin",
    component: () => import("../features/admin/views/AdminDashboardView.vue"),
    // Only the login check lives here. Whether a logged-in user is a site admin
    // is decided by the API (the ADMIN_USER_EMAILS allowlist), and the view
    // renders an explanatory panel when it answers 401 — the client is never the
    // authority on this.
    beforeEnter: async (to, from, next) => {
      const auth = useAuthStore();

      await auth.waitForAuthReady();
      if (!auth.isLoggedIn) {
        next({ name: "Clubs" });
      } else {
        next();
      }
    },
    meta: {
      authRequired: true,
    },
  },
  {
    path: "/newClub",
    name: "NewClub",
    component: () => import("../features/clubs/views/NewClubView.vue"),
    meta: {
      authRequired: true,
    },
  },
  {
    // The handoff a brand-new club owner lands on: it hands them the invite
    // link before the club itself. Deliberately outside ClubRouterView, so the
    // section nav doesn't frame it as another club tab.
    path: "/club/:clubSlug/invite",
    name: "ClubInvite",
    component: () => import("../features/clubs/views/ClubInviteView.vue"),
    beforeEnter: checkClubAccess,
    meta: {
      depth: 2,
      authRequired: true,
    },
  },
  {
    // Full-width story cards, so like the invite handoff it sits outside
    // ClubRouterView and its section bar.
    path: "/club/:clubSlug/wrapped/:year(\\d{4})?",
    name: "Wrapped",
    component: () => import("../features/wrapped/views/WrappedView.vue"),
    beforeEnter: checkClubAccess,
    props: true,
    meta: {
      authRequired: true,
    },
  },
  {
    path: "/club/:clubSlug",
    component: ClubRouterView,
    beforeEnter: clubGuard,
    props: true,
    meta: {
      authRequired: true,
    },
    children: [
      {
        // Not a page: a club URL resolves to whichever section this member was
        // last reading in that club, so no session starts on a contentless menu.
        path: "",
        name: "ClubHome",
        redirect: (to) => ({
          name: getLastClubSection(String(to.params.clubSlug)),
          params: { clubSlug: to.params.clubSlug },
        }),
      },
      {
        path: "club",
        name: "Club",
        component: ClubView,
        props: true,
      },
      {
        path: "reviews",
        name: "Reviews",
        component: ReviewView,
        props: true,
      },
      {
        path: "lists",
        name: "Watchlists",
        component: loadWatchListView,
        props: true,
      },
      {
        path: "watch-list",
        redirect: { name: "Watchlists" },
      },
      {
        path: "statistics",
        name: "Statistics",
        component: loadStatisticsView,
        props: true,
      },
      {
        path: "awards",
        name: "Awards",
        component: () => import("../features/awards/views/AwardsView.vue"),
        beforeEnter: movieClubOnly,
        props: true,
        children: [
          {
            path: ":year",
            name: "AwardsYear",
            component: () => import("../features/awards/views/YearView.vue"),
            props: true,
          },
          {
            // Each phase once had its own page; links people already have still resolve.
            path: ":year/:phase(categories|nominations|rankings|results)",
            redirect: (to) => ({
              name: "AwardsYear",
              params: { clubSlug: to.params.clubSlug, year: to.params.year },
            }),
          },
        ],
      },
      {
        // Club settings merged into the club page; links people already have
        // out there still resolve.
        path: "settings",
        redirect: (to) => ({ name: "Club", params: { clubSlug: to.params.clubSlug } }),
      },
    ],
  },
  {
    path: "/join-club/:inviteToken",
    name: "JoinClub",
    component: () => import("../features/settings/views/JoinClubView.vue"),
  },
  {
    path: "/club-not-found",
    name: "ClubNotFound",
    component: () => import("../common/views/ClubNotFoundView.vue"),
    meta: {
      noAuth: true,
    },
  },
  {
    path: "/:pathMatch(.*)*",
    name: "NotFound",
    component: () => import("../common/views/NotFoundView.vue"),
    meta: {
      noAuth: true,
    },
  },
];

const router = createRouter({
  routes,
  history: createWebHistory(),
  scrollBehavior(to, from) {
    // Overlays like the bottom sheet / details drawer push a synthetic history
    // entry (see useBackButtonClose) that keeps the same URL, then pop it on
    // close. vue-router still runs scrollBehavior for that popstate; returning
    // { top: 0 } there yanks the underlying list to the top. Only reset scroll
    // when the path actually changes (i.e. navigating between routes).
    // Nor on the first navigation: a page the build prerendered can already be
    // scrolled by the time the app takes over from it.
    if (to.path === from.path || from === START_LOCATION) {
      return false;
    }
    return { top: 0 };
  },
});

installViewTransitions(router);

router.afterEach((to) => {
  rememberClubSection(to);
  if (isDefined(to.redirectedFrom)) dropServedTitle();
});

export default router;
