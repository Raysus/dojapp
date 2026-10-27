import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SurveyManager } from "./FamilySurveys";
import { api } from "../api/axios";
import type { FamilySurvey } from "../services/surveys.service";

vi.mock("../api/axios", () => ({
  api: { get: vi.fn(), request: vi.fn(), put: vi.fn() },
}));
vi.mock("../hooks/useNetworkStatus", () => ({ useNetworkStatus: () => true }));
const row = (patch: Partial<FamilySurvey> = {}): FamilySurvey => ({
  id: "survey",
  title: "Encuesta de horarios",
  description: "",
  status: "DRAFT",
  questions: [
    {
      id: "q1",
      title: "¿Qué horario prefieres?",
      type: "CHOICE",
      required: true,
      options: [
        { id: "a", label: "Tarde" },
        { id: "b", label: "Mañana" },
      ],
    },
  ],
  closesOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
  publishedAt: null,
  updatedAt: "2026-10-27T12:00:00Z",
  acceptingResponses: false,
  notifyOnPublish: false,
  reminderDaysBefore: null,
  noticeChannels: [],
  ...patch,
});
function mount() {
  return render(
    <MemoryRouter>
      <SurveyManager dojoId="school" />
    </MemoryRouter>,
  );
}
async function fillDraft() {
  await userEvent.click(
    await screen.findByRole("button", { name: "Crear encuesta" }),
  );
  fireEvent.change(screen.getByLabelText("Título"), {
    target: { value: "Encuesta de horarios" },
  });
  fireEvent.change(screen.getByLabelText("Pregunta", { exact: true }), {
    target: { value: "¿Qué horario prefieres?" },
  });
  fireEvent.change(screen.getByLabelText("Alternativa 1"), {
    target: { value: "Tarde" },
  });
  fireEvent.change(screen.getByLabelText("Alternativa 2"), {
    target: { value: "Mañana" },
  });
}
describe("survey publication and reminder settings", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.get).mockResolvedValue({
      data: {
        surveys: [],
        privacyNote: "Resultados agrupados.",
        archivedTotal: 0,
      },
    });
    vi.mocked(api.request).mockResolvedValue({ data: row() });
  });
  it("keeps publication and reminder notices disabled by default", async () => {
    mount();
    await fillDraft();
    await userEvent.click(
      screen.getByRole("button", { name: "Guardar borrador" }),
    );
    await waitFor(() =>
      expect(api.request).toHaveBeenCalledWith(
        expect.objectContaining({
          method: "post",
          url: "/dojos/school/management/surveys",
          data: expect.objectContaining({
            notifyOnPublish: false,
            reminderDaysBefore: null,
            noticeChannels: [],
          }),
        }),
      ),
    );
  });
  it("requires explicit channels and a deadline to enable a reminder", async () => {
    mount();
    await fillDraft();
    await userEvent.click(
      screen.getByText("Avisos de publicación y vencimiento (opcionales)"),
    );
    expect(
      screen.getByLabelText("Recordatorio antes del cierre"),
    ).toBeDisabled();
    await userEvent.click(
      screen.getByLabelText("Avisar al publicar esta encuesta"),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Guardar borrador" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Selecciona al menos un canal",
    );
    expect(api.request).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Fecha límite opcional"), {
      target: { value: row().closesOn },
    });
    await userEvent.selectOptions(
      screen.getByLabelText("Recordatorio antes del cierre"),
      "2",
    );
    await userEvent.click(screen.getByLabelText("Notificación de la app"));
    await userEvent.click(
      screen.getByRole("button", { name: "Guardar borrador" }),
    );
    await waitFor(() =>
      expect(api.request).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            notifyOnPublish: true,
            reminderDaysBefore: 2,
            noticeChannels: ["PUSH"],
          }),
        }),
      ),
    );
  });
  it("clears the reminder if the teacher removes the deadline", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        surveys: [row({ reminderDaysBefore: 3, noticeChannels: ["EMAIL"] })],
        privacyNote: "Resultados agrupados.",
      },
    });
    mount();
    await userEvent.click(
      await screen.findByRole("button", { name: "Editar" }),
    );
    fireEvent.change(screen.getByLabelText("Fecha límite opcional"), {
      target: { value: "" },
    });
    await userEvent.click(
      screen.getByRole("button", { name: "Guardar borrador" }),
    );
    await waitFor(() =>
      expect(api.request).toHaveBeenCalledWith(
        expect.objectContaining({
          method: "put",
          data: expect.objectContaining({
            closesOn: null,
            reminderDaysBefore: null,
            expectedUpdatedAt: "2026-10-27T12:00:00Z",
          }),
        }),
      ),
    );
  });
  it("explains the configured publication notices before the explicit publish action", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        surveys: [
          row({
            notifyOnPublish: true,
            reminderDaysBefore: 2,
            noticeChannels: ["EMAIL"],
          }),
        ],
        privacyNote: "Resultados agrupados.",
      },
    });
    mount();
    await userEvent.click(
      await screen.findByRole("button", { name: "Revisar y publicar" }),
    );
    expect(
      screen.getByText(/Se solicitará un aviso de publicación/),
    ).toBeVisible();
    expect(api.request).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "Confirmar" }),
    );
    expect(api.request).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "/dojos/school/management/surveys/survey/publish",
        data: { expectedUpdatedAt: "2026-10-27T12:00:00Z" },
      }),
    );
  });
  it("shows aggregated delivery status without exposing recipient identities", async () => {
    vi.mocked(api.get).mockImplementation(async (url) => ({
      data: String(url).endsWith("/notices")
        ? {
            notifyOnPublish: true,
            reminderDaysBefore: null,
            noticeChannels: ["PUSH"],
            counts: [
              { kind: "PUBLISHED", channel: "PUSH", status: "SENT", count: 2 },
            ],
          }
        : {
            surveys: [row({ status: "PUBLISHED", acceptingResponses: true })],
            privacyNote: "Resultados agrupados.",
          },
    }));
    mount();
    await userEvent.click(
      await screen.findByRole("button", { name: "Consultar avisos" }),
    );
    expect(
      await screen.findByText(
        "Publicación · Notificación · Aceptado por el canal: 2",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/no acredita entrega ni lectura/),
    ).toBeInTheDocument();
  });
});
