import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/axios";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { GroupChangeCard } from "./ContinuityTools";
import { StudentDocuments, StudentDocumentsManager } from "./StudentDocuments";
import SchoolManagementPage from "../pages/SchoolManagementPage";

vi.mock("../api/axios", () => ({ api: { get: vi.fn(), request: vi.fn() } }));
vi.mock("../hooks/useNetworkStatus", () => ({ useNetworkStatus: vi.fn() }));
const base = "/dojos/d1/management";
const requirement = {
  id: "r1",
  title: "Certificado",
  required: true,
  expiryRequired: true,
  state: "MISSING",
  pending: false,
  correction: false,
};
const file = {
  id: "f1",
  requirementId: "r1",
  name: "certificado.pdf",
  status: "PENDING",
  reviewNote: null,
  withdrawnAt: null,
  validUntil: "2099-12-31",
  updatedAt: "2026-10-22T12:00:00.000Z",
};

function mockDocuments() {
  let pending = true;
  let forStudents = true;
  vi.mocked(api.get).mockImplementation(async (url) => {
    const path = String(url);
    if (path === `${base}/student-documents`)
      return {
        data: {
          items: [
            {
              id: "s1",
              name: "Ana",
              pending: pending ? 1 : 0,
              expired: 0,
              expiring: 0,
              missing: 0,
            },
          ],
        },
      } as Awaited<ReturnType<typeof api.get>>;
    if (path === `${base}/requirements`)
      return { data: [{ ...requirement, forStudents }] } as Awaited<
        ReturnType<typeof api.get>
      >;
    if (path.includes("/document-notices"))
      return { data: { enabled: false } } as Awaited<
        ReturnType<typeof api.get>
      >;
    return {
      data: {
        requirements: forStudents ? [requirement] : [],
        files: [{ ...file, status: pending ? "PENDING" : "ACCEPTED" }],
        canUpload: true,
      },
    } as Awaited<ReturnType<typeof api.get>>;
  });
  vi.mocked(api.request).mockImplementation(async (config) => {
    if (String(config.url).endsWith("/review")) pending = false;
    if (String(config.url).endsWith("/student-scope")) forStudents = false;
    return { data: { ok: true } } as Awaited<ReturnType<typeof api.request>>;
  });
}

describe("continuity management", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(useNetworkStatus).mockReturnValue(true);
  });

  it("refreshes the teacher summary after reviewing a student document", async () => {
    mockDocuments();
    render(<StudentDocumentsManager dojoId="d1" />);
    await userEvent.selectOptions(await screen.findByLabelText("Alumno"), "s1");
    await userEvent.click(await screen.findByText("Archivos y revisiones (1)"));
    await userEvent.click(
      screen.getByRole("button", { name: "Guardar revisión" }),
    );
    await waitFor(() =>
      expect(api.request).toHaveBeenCalledWith(
        expect.objectContaining({
          url: `${base}/student-documents/s1/f1/review`,
        }),
      ),
    );
    expect(
      await screen.findByRole("option", { name: /Ana · 0 por revisar/ }),
    ).toBeInTheDocument();
  });

  it("refreshes the selected student after changing active requirements", async () => {
    mockDocuments();
    render(<StudentDocumentsManager dojoId="d1" />);
    await userEvent.selectOptions(await screen.findByLabelText("Alumno"), "s1");
    expect(
      await screen.findByText("Falta adjuntar", { exact: false }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByText("Elegir requisitos para alumnos matriculados"),
    );
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Certificado · Obligatorio" }),
    );
    expect(
      await screen.findByText(
        "La escuela todavía no ha habilitado requisitos para sus alumnos matriculados.",
      ),
    ).toBeInTheDocument();
  });

  it("explains why a group change cannot be requested without another group", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        slots: [
          {
            id: "slot",
            name: "Infantil",
            weekday: 1,
            startTime: "18:00",
            assigned: true,
          },
        ],
        requests: [],
        canRequest: true,
      },
    });
    render(<GroupChangeCard dojoId="d1" studentId="s1" />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Ver y solicitar cambio" }),
    );
    expect(
      screen.getByText(/No hay otro grupo disponible/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Enviar solicitud" }),
    ).not.toBeInTheDocument();
  });

  it("rejects oversized documents before starting an upload", async () => {
    mockDocuments();
    render(<StudentDocuments dojoId="d1" studentId="s1" />);
    const input = await screen.findByLabelText(
      "Archivo PDF, JPG o PNG (máximo 3 MB)",
    );
    fireEvent.change(input, {
      target: {
        files: [
          new File([new Uint8Array(3145729)], "grande.pdf", {
            type: "application/pdf",
          }),
        ],
      },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "El archivo supera los 3 MB.",
    );
    expect(input).toHaveValue("");
    expect(api.request).not.toHaveBeenCalled();
  });

  it("disables management actions without a connection", async () => {
    vi.mocked(useNetworkStatus).mockReturnValue(false);
    render(
      <MemoryRouter initialEntries={["/dojos/d1/gestion/presupuestos"]}>
        <Routes>
          <Route
            path="/dojos/:dojoId/gestion/:tool"
            element={<SchoolManagementPage />}
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("button", { name: "Actualizar comparación" }),
    ).toBeDisabled();
    expect(api.get).not.toHaveBeenCalled();
    expect(api.request).not.toHaveBeenCalled();
  });
});
