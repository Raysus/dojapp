import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ProcessorAgreementGate from "./ProcessorAgreementGate";
import { getMyProfile, type UserProfile } from "../services/users.service";

vi.mock("../auth/AuthContext", () => ({
  useAuth: () => ({ user: { sub: "teacher", role: "PROFESSOR" } }),
}));
vi.mock("../services/users.service", () => ({ getMyProfile: vi.fn() }));
const pendingProfile = {
  id: "teacher",
  processorAgreementVersion: null,
  processorAgreementAcceptedAt: null,
} as unknown as UserProfile;
function show(path = "/professor") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ProcessorAgreementGate>
        <Routes>
          <Route path="/professor" element={<h1>Gestión de la escuela</h1>} />
          <Route
            path="/account"
            element={
              <main>
                <h1>Mi cuenta</h1>
                <Link to="/professor">Volver a gestión</Link>
                <button>Cerrar sesión</button>
              </main>
            }
          />
          <Route
            path="/acuerdo-dojo"
            element={
              <main>
                <h1>Texto del acuerdo</h1>
                <Link to="/professor">Volver a gestión</Link>
              </main>
            }
          />
        </Routes>
      </ProcessorAgreementGate>
    </MemoryRouter>,
  );
}

describe("processor agreement navigation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getMyProfile).mockResolvedValue(pendingProfile);
  });

  it("lets a professor open the account from the blocking dialog without accepting", async () => {
    show();
    expect(
      await screen.findByRole("dialog", { name: "Acuerdo con tu escuela" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "Ir a mi cuenta" }));
    expect(
      screen.getByRole("heading", { name: "Mi cuenta" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(getMyProfile).toHaveBeenCalledTimes(1);
  });

  it("still blocks school management after returning from the exempt account", async () => {
    show();
    await userEvent.click(
      await screen.findByRole("link", { name: "Ir a mi cuenta" }),
    );
    await userEvent.click(
      screen.getByRole("link", { name: "Volver a gestión" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Acuerdo con tu escuela" }),
    ).toBeInTheDocument();
    await waitFor(() => expect(getMyProfile).toHaveBeenCalledTimes(2));
  });

  it("opens the agreement from the dialog without changing acceptance", async () => {
    show();
    await userEvent.click(
      await screen.findByRole("link", { name: "Leer y firmar" }),
    );
    expect(
      screen.getByRole("heading", { name: "Texto del acuerdo" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(getMyProfile).toHaveBeenCalledTimes(1);
    await userEvent.click(
      screen.getByRole("link", { name: "Volver a gestión" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Acuerdo con tu escuela" }),
    ).toBeInTheDocument();
  });

  it.each(["/account", "/account/", "/acuerdo-dojo"])(
    "allows direct access to %s without checking acceptance",
    async (path) => {
      show(path);
      expect(
        screen.getByRole("heading", {
          name: path.startsWith("/account") ? "Mi cuenta" : "Texto del acuerdo",
        }),
      ).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(getMyProfile).not.toHaveBeenCalled();
    },
  );
});
