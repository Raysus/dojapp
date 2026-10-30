import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SchoolSetupPage from "./SchoolSetupPage";
import {
  getSchoolSetup,
  saveSchoolSetup,
  type SchoolSetup,
} from "../services/dojoSetup.service";
vi.mock("../services/dojoSetup.service", () => ({
  getSchoolSetup: vi.fn(),
  saveSchoolSetup: vi.fn(),
}));
vi.mock("../services/consents.service", () => ({
  getDojoConsents: vi.fn().mockResolvedValue({ students: [] }),
}));
vi.mock("../hooks/useNetworkStatus", () => ({
  useNetworkStatus: () => true,
  getNetworkErrorMessage: () => undefined,
}));
const base: SchoolSetup = {
  version: 0,
  step: 1,
  detailsReviewed: false,
  studentApproach: null,
  completedAt: null,
  ready: false,
  school: {
    name: "Escuela de prueba",
    style: "Shotokan",
    art: "Karate",
    address: null,
    city: null,
    email: null,
    whatsapp: null,
  },
  responsible: {
    name: "Responsable",
    email: "teacher@example.test",
    verified: true,
  },
  classes: [],
  plan: null,
  students: 0,
  pageEnabled: false,
  enrollmentOpen: false,
};
function show() {
  render(
    <MemoryRouter initialEntries={["/dojos/d1/configuracion"]}>
      <Routes>
        <Route
          path="/dojos/:dojoId/configuracion"
          element={<SchoolSetupPage />}
        />
      </Routes>
    </MemoryRouter>,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getSchoolSetup).mockResolvedValue(base);
});
describe("SchoolSetupPage", () => {
  it("preserves an edited form when navigating between steps before saving", async () => {
    show();
    fireEvent.change(await screen.findByLabelText("Dirección"), {
      target: { value: "Cambio por guardar" },
    });
    fireEvent.click(screen.getByRole("button", { name: /2\s*Grupos y horarios/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Guarda los cambios",
    );
    expect(saveSchoolSetup).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Dirección")).toHaveValue(
      "Cambio por guardar",
    );
  });

  it("saves contact without publishing or changing school identity", async () => {
    vi.mocked(saveSchoolSetup).mockResolvedValue({
      ...base,
      version: 1,
      step: 2,
      detailsReviewed: true,
    });
    show();
    fireEvent.change(await screen.findByLabelText("Comuna o ciudad"), {
      target: { value: "Ñuñoa" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Guardar y continuar" }),
    );
    await waitFor(() =>
      expect(saveSchoolSetup).toHaveBeenCalledWith("d1", "details", {
        version: 0,
        address: null,
        city: "Ñuñoa",
        email: null,
        whatsapp: null,
      }),
    );
    expect(
      await screen.findByRole("heading", {
        name: "Grupos y horarios",
        level: 2,
      }),
    ).toBeInTheDocument();
  });
  it("retains unsaved values after an uncertain save and sends one request on double click", async () => {
    let reject!: (reason: Error) => void;
    vi.mocked(saveSchoolSetup).mockImplementation(
      () =>
        new Promise((_resolve, no) => {
          reject = no;
        }),
    );
    show();
    fireEvent.change(await screen.findByLabelText("Dirección"), {
      target: { value: "Dirección conservada" },
    });
    const button = screen.getByRole("button", { name: "Guardar y continuar" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(saveSchoolSetup).toHaveBeenCalledTimes(1);
    reject(new Error("lost response"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se pudo confirmar",
    );
    expect(screen.getByLabelText("Dirección")).toHaveValue(
      "Dirección conservada",
    );
  });
  it("allows an empty free school to finish, independent from student consents", async () => {
    const ready = {
      ...base,
      step: 5,
      detailsReviewed: true,
      studentApproach: "LATER" as const,
      classes: [
        {
          id: "c",
          name: "Infantil",
          weekday: 1,
          startTime: "18:00",
          endTime: "19:00",
          capacity: 20,
        },
      ],
      plan: { name: "Sin mensualidad", amountCents: 0 },
      ready: true,
    };
    vi.mocked(getSchoolSetup).mockResolvedValue(ready);
    vi.mocked(saveSchoolSetup).mockResolvedValue({
      ...ready,
      version: 1,
      completedAt: "2026-10-30",
    });
    show();
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Finalizar configuración inicial",
      }),
    );
    await waitFor(() =>
      expect(saveSchoolSetup).toHaveBeenCalledWith("d1", "complete", {
        version: 0,
      }),
    );
    expect(
      await screen.findByText(/configuración inicial está finalizada/),
    ).toBeInTheDocument();
  });
  it("keeps an incomplete school visibly pending even on the final step", async () => {
    vi.mocked(getSchoolSetup).mockResolvedValue({ ...base, step: 5 });
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Completa los pasos pendientes",
    );
    expect(
      screen.queryByRole("button", { name: "Finalizar configuración inicial" }),
    ).not.toBeInTheDocument();
  });
});
