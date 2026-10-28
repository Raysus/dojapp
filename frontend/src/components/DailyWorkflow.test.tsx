import { beforeEach, describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { api } from "../api/axios";
import NoteTemplates from "./NoteTemplates";
import ImportColumnMapper from "./ImportColumnMapper";
import WorkflowFavorites from "./WorkflowFavorites";
import BankAllocationEditor from "./BankAllocationEditor";
import GlobalSearchPage from "../pages/GlobalSearchPage";
import type { BankPreview } from "../services/recordImports.service";
vi.mock("../api/axios", () => ({
  api: { get: vi.fn(), put: vi.fn(), post: vi.fn() },
}));
vi.mock("../auth/AuthContext", () => ({
  useAuth: () => ({ user: { sub: "teacher" } }),
}));
vi.mock("../hooks/useNetworkStatus", () => ({ useNetworkStatus: () => true }));
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.get).mockResolvedValue({
    data: { payload: null, version: null },
  });
  vi.mocked(api.put).mockImplementation(async (_url, body) => ({
    data: { payload: (body as { payload: unknown }).payload, version: "v2" },
  }));
});
describe("daily workflow controls", () => {
  it("inserts personal templates explicitly and saves with optimistic version", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        payload: {
          templates: [
            {
              id: "t",
              title: "Aviso general",
              text: "Ausencia informada",
              kind: "JUSTIFICATION",
            },
          ],
        },
        version: "v1",
      },
    });
    const insert = vi.fn();
    render(
      <NoteTemplates dojoId="school" kind="JUSTIFICATION" onInsert={insert} />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Usar Aviso general" }),
    );
    expect(insert).toHaveBeenCalledWith("Ausencia informada");
    fireEvent.change(screen.getByLabelText("Nombre de la plantilla"), {
      target: { value: "Seguimiento" },
    });
    fireEvent.change(screen.getByLabelText("Texto reutilizable"), {
      target: { value: "Próxima revisión acordada" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar plantilla" }));
    await screen.findByText("Plantilla personal guardada.");
    expect(api.put).toHaveBeenCalledWith(
      "/workflow/preferences/school/NOTES",
      expect.objectContaining({
        expectedVersion: "v1",
        payload: {
          templates: expect.arrayContaining([
            expect.objectContaining({ title: "Seguimiento" }),
          ]),
        },
      }),
    );
  });
  it("applies arbitrary columns without writing attendance or balances", () => {
    const apply = vi.fn();
    render(
      <ImportColumnMapper
        dojoId="school"
        kind="ATTENDANCE"
        sheet={[
          ["Persona", "Día de clase", "Marca"],
          ["a@example.invalid", "2026-10-01", "Sí"],
        ]}
        onApply={apply}
      />,
    );
    fireEvent.change(screen.getByLabelText("Fecha"), {
      target: { value: "1" },
    });
    fireEvent.change(screen.getByLabelText("Correo"), {
      target: { value: "0" },
    });
    fireEvent.change(screen.getByLabelText("Presente"), {
      target: { value: "2" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Aplicar columnas al archivo" }),
    );
    expect(apply).toHaveBeenCalledWith(
      expect.arrayContaining([["2026-10-01", "a@example.invalid", "Sí"]]),
    );
    expect(api.post).not.toHaveBeenCalled();
  });
  it("filters stored favorites by current school permissions", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        payload: { keys: ["funciones", "asistencia", "not-a-tool"] },
        version: "v1",
      },
    });
    render(
      <MemoryRouter>
        <WorkflowFavorites dojoId="school" canManage={false} />
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole("link", { name: "Asistencia" }),
    ).toHaveAttribute("href", "/dojos/school/attendance");
    expect(
      screen.queryByRole("link", { name: "Asignación de funciones" }),
    ).not.toBeInTheDocument();
  });
  it("requires exact allocation and confirmation before recording a bank distribution", async () => {
    const row = {
        line: 2,
        date: "2026-10-01",
        reference: "REF",
        amountCents: 100,
      },
      preview: BankPreview = {
        rows: [{ ...row, status: "READY", problems: [] }],
        charges: [
          {
            id: "charge",
            title: "Cuota",
            studentName: "Ana",
            amountCents: 100,
            updatedAt: "v1",
          },
        ],
        readyCount: 1,
        errorCount: 0,
        existingCount: 0,
        duplicateCount: 0,
        canConfirm: true,
        previewToken: "signed",
      },
      done = vi.fn();
    vi.mocked(api.post).mockResolvedValue({
      data: { count: 1, allocations: 1, repeated: false },
    });
    render(
      <BankAllocationEditor
        dojoId="school"
        rows={[row]}
        preview={preview}
        onDone={done}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Agregar cobro a la fila 2" }),
    );
    fireEvent.change(screen.getByLabelText("Cobro 1 de la fila 2"), {
      target: { value: "charge" },
    });
    fireEvent.change(
      screen.getByLabelText("Monto para el cobro 1 de la fila 2"),
      { target: { value: "99" } },
    );
    expect(
      screen.getByRole("button", { name: "Confirmar distribución bancaria" }),
    ).toBeDisabled();
    fireEvent.change(
      screen.getByLabelText("Monto para el cobro 1 de la fila 2"),
      { target: { value: "100" } },
    );
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar distribución bancaria" }),
    );
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(api.post).toHaveBeenCalledWith(
      "/dojos/school/record-imports/bank/allocate",
      {
        rows: [row],
        previewToken: "signed",
        selections: [
          {
            line: 2,
            entryId: "charge",
            amountCents: 100,
            expectedAmountCents: 100,
            expectedUpdatedAt: "v1",
          },
        ],
      },
    );
  });
  it("queries only after search and provides result links", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        results: [
          {
            id: "a",
            label: "Ana",
            type: "Alumno",
            school: "Escuela",
            to: "/dojos/school/students/a",
          },
        ],
      },
    });
    render(
      <MemoryRouter>
        <GlobalSearchPage />
      </MemoryRouter>,
    );
    expect(api.get).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "Ana" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    expect(await screen.findByRole("link", { name: "Ana" })).toHaveAttribute(
      "href",
      "/dojos/school/students/a",
    );
    expect(api.get).toHaveBeenCalledTimes(1);
  });
});
