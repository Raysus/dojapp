import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AcademicAccessPage from "./AcademicAccessPage";
import { api } from "../api/axios";
vi.mock("../api/axios", () => ({ api: { get: vi.fn(), post: vi.fn() } }));
const schools = [
  {
    id: "a",
    name: "Escuela A",
    organization: null,
    style: { name: "Shotokan" },
  },
  {
    id: "b",
    name: "Escuela B",
    organization: null,
    style: { name: "Shotokan" },
  },
];
const row = {
  id: "call",
  studentId: "student",
  name: "Alumno autorizado",
  updatedAt: "2026-10-01T12:00:00Z",
  calledAt: "2026-10-01T12:00:00Z",
  rubric: null,
  currentGrade: null,
  targetGrade: { id: "g", name: "Primer grado", order: 1 },
};
function show() {
  render(
    <MemoryRouter>
      <AcademicAccessPage />
    </MemoryRouter>,
  );
}
function fixture(write = false, boardRead = true) {
  vi.mocked(api.get).mockImplementation(async (url) => {
    if (url === "/authorization/directory") return { data: schools };
    if (url.endsWith("/checks"))
      return {
        data: {
          permissions: {
            "dojo.directory.read": true,
            "exam.board.read": boardRead,
            "exam.result.write": write,
          },
        },
      };
    return { data: { pending: [row] } };
  });
}
async function choose(id = "a") {
  await screen.findByRole("combobox");
  fireEvent.change(screen.getByRole("combobox"), { target: { value: id } });
}
describe("Scoped academic workspace", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    fixture();
  });
  it("offers read-only results to an observer without exposing submission controls", async () => {
    show();
    await choose();
    await screen.findByText(row.name);
    expect(screen.getByText(/Acceso de observación/)).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Aprobar" }),
    ).not.toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });
  it("does not request a board when only directory access is granted", async () => {
    fixture(false, false);
    show();
    await choose();
    await screen.findByText(/pero no su mesa de examen/);
    expect(
      vi
        .mocked(api.get)
        .mock.calls.some(([url]) => url.endsWith("/exam-board")),
    ).toBe(false);
  });
  it("does not show an empty directory while its request is still loading", async () => {
    vi.mocked(api.get).mockReturnValue(new Promise(() => {}));
    show();
    expect(screen.getByText("Cargando escuelas autorizadas…")).toBeVisible();
    expect(
      screen.queryByText(/No tienes escuelas disponibles/),
    ).not.toBeInTheDocument();
  });
  it("ignores a late response after switching schools", async () => {
    let complete!: (value: { data: { pending: (typeof row)[] } }) => void;
    vi.mocked(api.get).mockImplementation(async (url) => {
      if (url === "/authorization/directory") return { data: schools };
      if (url.endsWith("/checks"))
        return { data: { permissions: { "exam.board.read": true } } };
      if (url.includes("/a/"))
        return new Promise((resolve) => {
          complete = resolve;
        });
      return { data: { pending: [] } };
    });
    show();
    await choose();
    await waitFor(() => expect(complete).toBeDefined());
    await choose("b");
    await screen.findByText("No hay convocatorias pendientes en esta escuela.");
    await act(async () => {
      complete({ data: { pending: [row] } });
    });
    expect(screen.queryByText(row.name)).not.toBeInTheDocument();
  });
  it("keeps the same request identifier after an uncertain response", async () => {
    fixture(true);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.mocked(api.post)
      .mockRejectedValueOnce(new Error("Disconnected"))
      .mockResolvedValueOnce({ data: {} });
    show();
    await choose();
    await screen.findByText(row.name);
    fireEvent.click(screen.getByRole("button", { name: "Aplazar" }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Aplazar" }));
    await screen.findByText(/registrado correctamente/);
    const calls = vi.mocked(api.post).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0][1]).toEqual(calls[1][1]);
  });
});
