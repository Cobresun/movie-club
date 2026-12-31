import { screen, waitFor } from "@testing-library/vue";
import { useRouter } from "vue-router";

import AuthModal from "../components/AuthModal.vue";
import { render } from "@/tests/utils";

describe("AuthModal", () => {
  it("stays open until the forgot-password page has loaded", async () => {
    // On mobile the modal is a bottom sheet, and closing it before the
    // navigation settles pops the sheet's history entry, undoing it.
    let finishNavigation = () => {};
    vi.mocked(useRouter().push).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishNavigation = () => resolve(undefined);
        }),
    );
    const { user, emitted } = render(AuthModal);

    await user.click(screen.getByRole("link", { name: "Forgot password?" }));

    expect(useRouter().push).toHaveBeenCalledWith("/forgot-password");
    expect(emitted()).not.toHaveProperty("close");

    finishNavigation();

    await waitFor(() => expect(emitted()).toHaveProperty("close"));
  });

  it("leaves a ctrl-click on forgot password to the browser, for a new tab", async () => {
    const { user, emitted } = render(AuthModal);

    await user.keyboard("{Control>}");
    await user.click(screen.getByRole("link", { name: "Forgot password?" }));
    await user.keyboard("{/Control}");

    expect(useRouter().push).not.toHaveBeenCalled();
    expect(emitted()).not.toHaveProperty("close");
  });

  it("refuses a new password longer than an account can have", async () => {
    const { user } = render(AuthModal);

    await user.click(screen.getByRole("button", { name: "Sign Up", pressed: false }));
    await user.type(screen.getByLabelText("Name"), "Alice");
    await user.type(screen.getByLabelText("Email"), "alice@example.com");
    await user.click(screen.getByLabelText("Password"));
    await user.paste("a".repeat(129));
    await user.keyboard("{Enter}");

    await expect(
      screen.findByText("Password must be at most 128 characters."),
    ).resolves.toBeInTheDocument();
  });
});
