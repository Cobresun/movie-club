import { screen, waitFor } from "@testing-library/vue";
import { flushPromises } from "@vue/test-utils";

import App from "@/App.vue";
import { PRERENDERED_ID } from "@/common/prerendered";
import { render } from "@/tests/utils";

// Plain object, mutated per test: each render reads it fresh, so the gate can
// be exercised without needing reactivity in the stub.
const { authStore } = vi.hoisted(() => ({
  authStore: {
    isAppLoading: false,
    isLoadingClubHome: false,
    showAuthModal: false,
    closeAuthModal: vi.fn(),
  },
}));

vi.mock("@/stores/auth", () => ({ useAuthStore: () => authStore }));

// The routed page is stubbed with visible text rather than VTU's default
// `<router-view-stub>`, so the assertions can ask whether the page is on
// screen the way a user would see it.
const renderApp = () =>
  render(App, {
    global: {
      stubs: {
        NavBar: true,
        AuthModal: true,
        "router-view": { template: "<div>Routed page</div>" },
      },
    },
  });

describe("App loading gate", () => {
  beforeEach(() => {
    authStore.isAppLoading = false;
    authStore.isLoadingClubHome = false;
  });

  it("renders the routed page once nothing is loading", () => {
    renderApp();

    expect(screen.getByText("Routed page")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows the reviews placeholder when a club is what's loading", () => {
    authStore.isAppLoading = true;
    authStore.isLoadingClubHome = true;

    renderApp();

    // A club URL lands on Reviews by default, so that's the shape held up.
    expect(screen.getByRole("status", { name: "Loading reviews" })).toBeInTheDocument();
    expect(screen.queryByText("Routed page")).not.toBeInTheDocument();
  });

  it("paints nothing while a load that isn't a club home is pending", () => {
    // The reported bug: refreshing while logged out flashed a club home on the
    // way to the landing page. The gate still holds the router back — routes
    // without a guard branch on isLoggedIn and would paint their logged-out
    // half mid-check — it just holds a blank frame instead of a wrong page.
    authStore.isAppLoading = true;

    renderApp();

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByText("Routed page")).not.toBeInTheDocument();
  });
});

describe("App prerender handover", () => {
  // What the build puts in the page beside the app's root (scripts/sitePages.ts).
  const servePrerenderedPage = () => {
    const prerendered = document.createElement("div");
    prerendered.id = PRERENDERED_ID;
    prerendered.textContent = "Prerendered page";
    document.body.append(prerendered);
  };

  afterEach(() => {
    document.getElementById(PRERENDERED_ID)?.remove();
  });

  it("swaps the prerendered page for the app's own copy", async () => {
    authStore.isAppLoading = false;
    servePrerenderedPage();

    renderApp();

    await waitFor(() => expect(screen.queryByText("Prerendered page")).not.toBeInTheDocument());
    expect(screen.getByText("Routed page")).toBeInTheDocument();
  });

  it("keeps the prerendered page up while the session check is out", async () => {
    authStore.isAppLoading = true;
    servePrerenderedPage();

    renderApp();
    await flushPromises();

    expect(screen.getByText("Prerendered page")).toBeInTheDocument();
  });
});
