import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ExamTheorySettingsPanel } from "./ExamTheorySettings";
import {
  readQuestionBank,
  sampleQuestionBank,
} from "../services/questionBank.service";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import {
  getTheorySettings,
  saveTheoryQuestionnaire,
  setTheoryEnabled,
  type TheorySettings,
} from "../services/examTheory.service";
vi.mock("../hooks/useNetworkStatus", () => ({ useNetworkStatus: vi.fn() }));
vi.mock("../services/examTheory.service", () => ({
  getTheorySettings: vi.fn(),
  saveTheoryQuestionnaire: vi.fn(),
  setTheoryEnabled: vi.fn(),
}));
vi.mock("../services/questionBank.service", () => ({
  readQuestionBank: vi.fn(),
  sampleQuestionBank: vi.fn(),
  createBankQuestion: vi.fn(),
  updateBankQuestion: vi.fn(),
  archiveBankQuestion: vi.fn(),
  saveQuestionsToBank: vi.fn(),
}));
const fixture: TheorySettings = {
  enabled: false,
  grades: [
    {
      id: "grade",
      name: "Amarillo",
      questionnaire: {
        id: "q",
        version: 4,
        required: true,
        content: {
          title: "Pauta original",
          minimumPercent: 70,
          maxAttempts: 2,
          daysToComplete: 14,
          questions: [
            {
              id: "question",
              text: "Antes de entrenar",
              options: ["Saludar", "Salir"],
              correctIndex: 0,
            },
          ],
        },
      },
    },
    { id: "new-grade", name: "Verde", questionnaire: null },
  ],
};
async function open(canEdit = true) {
  render(<ExamTheorySettingsPanel dojoId="school" canEdit={canEdit} />);
  await userEvent.click(
    screen.getByText("Configurar evaluación teórica por grado"),
  );
}
describe("versioned theory questionnaire editor", () => {
  beforeEach(() => {
    vi.mocked(useNetworkStatus).mockReturnValue(true);
    vi.mocked(getTheorySettings)
      .mockReset()
      .mockResolvedValue(structuredClone(fixture));
    vi.mocked(saveTheoryQuestionnaire).mockReset().mockResolvedValue({});
    vi.mocked(setTheoryEnabled).mockReset().mockResolvedValue({});
    vi.mocked(readQuestionBank).mockResolvedValue({
      questions: [],
      total: 0,
      limit: 2000,
    });
  });
  it("lets instructors read settings while reserving changes to the professor", async () => {
    await open(false);
    expect(await screen.findByLabelText("Nombre del cuestionario")).toHaveValue(
      "Pauta original",
    );
    expect(screen.getByLabelText("Nombre del cuestionario")).toBeDisabled();
    expect(
      screen.getByText(
        "Solo el profesor puede cambiar las preguntas y los requisitos.",
      ),
    ).toBeInTheDocument();
  });
  it("enables and disables requirements only for future calls", async () => {
    await open();
    const toggle = await screen.findByLabelText(
      "Activar teoría en esta escuela",
    );
    await userEvent.click(toggle);
    expect(setTheoryEnabled).toHaveBeenCalledWith("school", true);
    expect(
      await screen.findByText(
        "Teoría activada para nuevas convocatorias en los grados configurados.",
      ),
    ).toBeInTheDocument();
    await userEvent.click(toggle);
    expect(setTheoryEnabled).toHaveBeenLastCalledWith("school", false);
    expect(
      await screen.findByText("Teoría desactivada para nuevas convocatorias."),
    ).toBeInTheDocument();
  });
  it("saves an edited snapshot with the current expected version and selected correct answer", async () => {
    await open();
    const name = await screen.findByLabelText("Nombre del cuestionario");
    await userEvent.clear(name);
    await userEvent.type(name, "Nueva pauta");
    fireEvent.change(screen.getByLabelText("Mínimo para aprobar (%)"), {
      target: { value: "80" },
    });
    fireEvent.change(screen.getByLabelText("Intentos permitidos"), {
      target: { value: "3" },
    });
    fireEvent.change(
      screen.getByLabelText("Días para responder desde la convocatoria"),
      { target: { value: "10" } },
    );
    await userEvent.clear(screen.getByLabelText("Enunciado"));
    await userEvent.type(screen.getByLabelText("Enunciado"), "Nueva pregunta");
    await userEvent.clear(screen.getByLabelText("Pregunta 1, alternativa 2"));
    await userEvent.type(
      screen.getByLabelText("Pregunta 1, alternativa 2"),
      "Revisar seguridad",
    );
    await userEvent.click(screen.getAllByRole("radio")[1]);
    await userEvent.click(
      screen.getByLabelText("Exigir teoría al convocar a este grado"),
    );
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    await userEvent.click(
      screen.getByRole("button", {
        name: "Guardar cuestionario para Amarillo",
      }),
    );
    await waitFor(() =>
      expect(saveTheoryQuestionnaire).toHaveBeenCalledWith("school", "grade", {
        required: false,
        expectedVersion: 4,
        content: {
          title: "Nueva pauta",
          minimumPercent: 80,
          maxAttempts: 3,
          daysToComplete: 10,
          questions: [
            {
              id: "question",
              text: "Nueva pregunta",
              options: ["Saludar", "Revisar seguridad"],
              correctIndex: 1,
            },
          ],
        },
      }),
    );
    expect(
      await screen.findByText(/Nueva versión guardada/),
    ).toBeInTheDocument();
  });
  it("creates first versions for other grades and supports adding/removing questions and options", async () => {
    await open();
    await screen.findByLabelText("Nombre del cuestionario");
    await userEvent.click(
      screen.getByRole("button", { name: "Agregar alternativa" }),
    );
    expect(
      screen.getByLabelText("Pregunta 1, alternativa 3"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("radio")[2]);
    await userEvent.click(
      screen.getByRole("button", { name: "Quitar última alternativa" }),
    );
    expect(screen.getAllByRole("radio")[1]).toBeChecked();
    await userEvent.click(
      screen.getByRole("button", { name: "Agregar pregunta" }),
    );
    expect(
      screen.getByRole("button", { name: "Eliminar pregunta 2" }),
    ).toBeEnabled();
    await userEvent.click(
      screen.getByRole("button", { name: "Eliminar pregunta 2" }),
    );
    expect(
      screen.queryByLabelText("Pregunta 2, alternativa 1"),
    ).not.toBeInTheDocument();
    await userEvent.selectOptions(
      screen.getByLabelText("Grado al que se postula"),
      "new-grade",
    );
    expect(screen.getByLabelText("Nombre del cuestionario")).toHaveValue(
      "Evaluación teórica",
    );
    await userEvent.type(screen.getByLabelText("Enunciado"), "Nueva pregunta");
    for (let i = 1; i <= 4; i++)
      await userEvent.type(
        screen.getByLabelText(`Pregunta 1, alternativa ${i}`),
        `Opción ${i}`,
      );
    await userEvent.click(
      screen.getByRole("button", { name: "Guardar cuestionario para Verde" }),
    );
    await waitFor(() =>
      expect(saveTheoryQuestionnaire).toHaveBeenCalledWith(
        "school",
        "new-grade",
        expect.objectContaining({ expectedVersion: null, required: true }),
      ),
    );
  });
  it("does not fetch or allow changes offline, and explains empty grade catalogs", async () => {
    vi.mocked(useNetworkStatus).mockReturnValue(false);
    await open();
    expect(
      screen.getByText("Necesitas conexión para configurar las evaluaciones."),
    ).toBeInTheDocument();
    expect(getTheorySettings).not.toHaveBeenCalled();
  });
  it("displays an empty school catalog without a writable questionnaire", async () => {
    vi.mocked(getTheorySettings).mockResolvedValue({
      enabled: false,
      grades: [],
    });
    await open();
    expect(
      await screen.findByText(
        "No hay grados disponibles para el estilo de esta escuela.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Nombre del cuestionario"),
    ).not.toBeInTheDocument();
  });
  it("allows retrying a failed load and preserves unsaved answers on conflict", async () => {
    vi.mocked(getTheorySettings).mockRejectedValueOnce(new Error("offline"));
    await open();
    await userEvent.click(
      await screen.findByRole("button", { name: "Actualizar" }),
    );
    const name = await screen.findByLabelText("Nombre del cuestionario");
    await userEvent.clear(name);
    await userEvent.type(name, "No perder");
    vi.mocked(saveTheoryQuestionnaire).mockRejectedValueOnce({
      isAxiosError: true,
      response: {
        status: 409,
        data: { message: "Otra sesión cambió la versión" },
      },
    });
    await userEvent.click(
      screen.getByRole("button", {
        name: "Guardar cuestionario para Amarillo",
      }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Otra sesión cambió la versión",
    );
    expect(name).toHaveValue("No perder");
  });
  it("keeps the previous enabled state if the server refuses the change", async () => {
    vi.mocked(setTheoryEnabled).mockRejectedValue(new Error("failure"));
    await open();
    const toggle = await screen.findByLabelText(
      "Activar teoría en esta escuela",
    );
    await userEvent.click(toggle);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(toggle).not.toBeChecked();
  });
  it("keeps sampled bank questions as an unsaved draft until the professor saves a new version", async () => {
    const sampled = {
      id: "sample-id",
      text: "Pregunta del banco",
      options: ["Primera", "Segunda"],
      correctIndex: 1,
    };
    vi.mocked(readQuestionBank).mockResolvedValue({
      questions: [
        {
          ...sampled,
          gradeId: "grade",
          version: "v1",
          updatedAt: "2026-10-27T12:00:00Z",
        },
      ],
      total: 1,
      limit: 2000,
    });
    vi.mocked(sampleQuestionBank).mockResolvedValue({ questions: [sampled] });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    await open();
    await screen.findByLabelText("Nombre del cuestionario");
    expect(readQuestionBank).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByText("Banco de preguntas y selección aleatoria"),
    );
    await screen.findByText("Pregunta del banco");
    fireEvent.change(
      screen.getByLabelText("Cantidad para la selección aleatoria"),
      { target: { value: "1" } },
    );
    await userEvent.click(
      screen.getByRole("button", {
        name: "Generar selección aleatoria para este grado",
      }),
    );
    expect(screen.getByLabelText("Enunciado")).toHaveValue(
      "Pregunta del banco",
    );
    expect(saveTheoryQuestionnaire).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", {
        name: "Guardar cuestionario para Amarillo",
      }),
    );
    expect(saveTheoryQuestionnaire).toHaveBeenCalledWith(
      "school",
      "grade",
      expect.objectContaining({
        expectedVersion: 4,
        content: expect.objectContaining({ questions: [sampled] }),
      }),
    );
    confirm.mockRestore();
  });
});

 it('saves individual variant settings explicitly for future calls',async()=>{
  vi.mocked(useNetworkStatus).mockReturnValue(true);vi.mocked(getTheorySettings).mockResolvedValue(structuredClone(fixture));vi.mocked(saveTheoryQuestionnaire).mockResolvedValue({});
  await open(true);await screen.findByLabelText('Mezclar el orden de las preguntas');
  fireEvent.click(screen.getByLabelText('Mezclar el orden de las preguntas'));fireEvent.click(screen.getByLabelText('Mezclar las alternativas de cada pregunta'));fireEvent.change(screen.getByLabelText('Preguntas por alumno'),{target:{value:'2'}});fireEvent.change(screen.getByLabelText('Preguntas por alumno'),{target:{value:'1'}});
  fireEvent.click(screen.getByRole('button',{name:'Guardar cuestionario para Amarillo'}));
  await waitFor(()=>expect(saveTheoryQuestionnaire).toHaveBeenCalledWith('school','grade',expect.objectContaining({content:expect.objectContaining({randomizeQuestions:true,randomizeOptions:true,questionCount:1})})));
 });
