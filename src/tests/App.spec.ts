import { screen } from "@testing-library/vue";
import { delay, http } from "msw";
import { nextTick } from "vue";

import App from "@/App.vue";
import { authClient } from "@/lib/auth-client";
import memberData from "@/mocks/data/member.json";
import { server } from "@/mocks/server";
import { render } from "@/tests/utils";

/** Leaves the session check out, as it is while a page first loads. */
const startColdLoad = async () => {
  const session = authClient.useSession();
  await session.value.refetch();
  server.use(http.get("/api/auth/get-session", () => delay("infinite")));
  void session.value.refetch();
  await nextTick();
};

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
  afterEach(() => {
    localStorage.clear();
  });

  it("renders the routed page once nothing is loading", async () => {
    renderApp();

    await expect(screen.findByText("Routed page")).resolves.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows the reviews placeholder when a club is what's loading", async () => {
    await startColdLoad();
    server.use(http.get("/api/member/clubs", () => delay("infinite")));
    // The last session on this browser was signed in.
    localStorage.setItem("rememberedUser", JSON.stringify(memberData));

    renderApp();

    // A club URL lands on Reviews by default, so that's the shape held up.
    expect(screen.getByRole("status", { name: "Loading reviews" })).toBeInTheDocument();
    expect(screen.queryByText("Routed page")).not.toBeInTheDocument();
  });

  it("paints nothing while a load that isn't a club home is pending", async () => {
    // The gate holds the router back, since routes without a guard branch on
    // isLoggedIn and would paint their logged-out half mid-check, but a visitor
    // bound for the landing page must not see a club on the way.
    await startColdLoad();

    renderApp();

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByText("Routed page")).not.toBeInTheDocument();
  });
});
