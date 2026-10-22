import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DojoSchedule from "./DojoSchedule";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import {
  createClassSlot,
  getDojoSchedule,
  updateClassSlot,
  type ClassSlot,
} from "../services/schedule.service";
import { getStudentsByDojo } from "../services/students.service";

vi.mock("../components/SchoolCalendar", () => ({ default: () => null }));
vi.mock("../platform/attendanceDraft", () => ({
  saveScheduleCache: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../hooks/useNetworkStatus", () => ({
  useNetworkStatus: vi.fn(),
  getNetworkErrorMessage: () => null,
}));
vi.mock("../services/schedule.service", () => ({
  createClassSlot: vi.fn(),
  getDojoSchedule: vi.fn(),
  updateClassSlot: vi.fn(),
  archiveClassSlot: vi.fn(),
}));
vi.mock("../services/students.service", () => ({ getStudentsByDojo: vi.fn() }));
const slot: ClassSlot = {
  id: "c1",
  dojoId: "d1",
  weekday: 1,
  name: "Infantil",
  startTime: "18:00",
  endTime: "19:00",
  studentIds: [],
  rosterConfigured: true,
  waitlistStudentIds: [],
  capacity: 20,
};
function SwitchSchool() {
  const navigate = useNavigate();
  return (
    <button onClick={() => navigate("/dojos/d2/schedule")}>
      Cambiar escuela
    </button>
  );
}
function show() {
  return render(
    <MemoryRouter initialEntries={["/dojos/d1/schedule"]}>
      <SwitchSchool />
      <Routes>
        <Route path="/dojos/:dojoId/schedule" element={<DojoSchedule />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("schedule editing", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(useNetworkStatus).mockReturnValue(true);
    vi.mocked(getStudentsByDojo).mockResolvedValue([]);
    vi.mocked(getDojoSchedule).mockResolvedValue([slot]);
    vi.mocked(updateClassSlot).mockImplementation(async (_d, _id, data) => ({
      ...slot,
      ...data,
    }));
  });

  it("focuses the editable name directly when editing a group", async () => {
    const scroll = vi.fn();
    show();
    const name = screen.getByLabelText("Nombre");
    name.scrollIntoView = scroll;
    await userEvent.click(
      await screen.findByRole("button", { name: "Editar" }),
    );
    expect(name).toHaveFocus();
    expect(name).toHaveValue("Infantil");
    expect(scroll).toHaveBeenCalledWith({ block: "center" });
    await userEvent.clear(name);
    await userEvent.type(name, "Infantil inicial");
    fireEvent.change(screen.getByLabelText("Inicio"), {
      target: { value: "17:30" },
    });
    fireEvent.change(screen.getByLabelText("Término"), {
      target: { value: "18:30" },
    });
    await userEvent.click(
      screen.getByRole("button", { name: "Guardar cambios" }),
    );
    await waitFor(() =>
      expect(updateClassSlot).toHaveBeenCalledWith(
        "d1",
        "c1",
        expect.objectContaining({
          name: "Infantil inicial",
          startTime: "17:30",
          endTime: "18:30",
          capacity: 20,
        }),
      ),
    );
    expect(
      await screen.findByText("Clase «Infantil inicial» actualizada."),
    ).toBeInTheDocument();
  });

  it("keeps the draft editable when a save fails or the demo rejects the write", async () => {
    vi.mocked(updateClassSlot).mockRejectedValue({
      isAxiosError: true,
      response: {
        data: {
          message: "Esta es una escuela de ejemplo. No se guardan cambios.",
        },
      },
    });
    show();
    await userEvent.click(
      await screen.findByRole("button", { name: "Editar" }),
    );
    await userEvent.clear(screen.getByLabelText("Nombre"));
    await userEvent.type(screen.getByLabelText("Nombre"), "Juvenil");
    await userEvent.click(
      screen.getByRole("button", { name: "Guardar cambios" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Esta es una escuela de ejemplo. No se guardan cambios.",
    );
    expect(screen.getByLabelText("Nombre")).toHaveValue("Juvenil");
    expect(screen.getByLabelText("Nombre")).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Guardar cambios" }),
    ).toBeEnabled();
  });

  it("prevents conflicting group edits while saving a request", async () => {
    vi.mocked(updateClassSlot).mockReturnValue(new Promise(() => {}));
    show();
    await userEvent.click(
      await screen.findByRole("button", { name: "Editar" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Guardar cambios" }),
    );
    expect(screen.getByLabelText("Nombre")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Editar" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Quitar Infantil del horario" }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
  });

  it("rejects an ending time that is earlier than the start", async () => {
    show();
    await userEvent.click(
      await screen.findByRole("button", { name: "Editar" }),
    );
    fireEvent.change(screen.getByLabelText("Término"), {
      target: { value: "17:00" },
    });
    await userEvent.click(
      screen.getByRole("button", { name: "Guardar cambios" }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "La hora de término debe ser posterior a la hora de inicio.",
    );
    expect(updateClassSlot).not.toHaveBeenCalled();
  });

  it("does not carry a group draft into another school", async () => {
    vi.mocked(getDojoSchedule).mockImplementation(async (dojoId) =>
      dojoId === "d1" ? [slot] : [],
    );
    show();
    await userEvent.click(
      await screen.findByRole("button", { name: "Editar" }),
    );
    expect(screen.getByLabelText("Nombre")).toHaveValue("Infantil");
    await userEvent.click(
      screen.getByRole("button", { name: "Cambiar escuela" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Agregar clase" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre")).toHaveValue("");
    expect(updateClassSlot).not.toHaveBeenCalled();
  });

  it("disables editing while offline", async () => {
    vi.mocked(useNetworkStatus).mockReturnValue(false);
    show();
    expect(
      await screen.findByRole("button", { name: "Editar" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Agregar al horario" }),
    ).toBeDisabled();
    expect(createClassSlot).not.toHaveBeenCalled();
    expect(updateClassSlot).not.toHaveBeenCalled();
  });
});
