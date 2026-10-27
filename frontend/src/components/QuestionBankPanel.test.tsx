import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import QuestionBankPanel from "./QuestionBankPanel";
import * as bank from "../services/questionBank.service";

const network = vi.hoisted(() => ({ online: true }));
vi.mock("../hooks/useNetworkStatus", () => ({
  useNetworkStatus: () => network.online,
}));
vi.mock("../services/questionBank.service", () => ({
  readQuestionBank: vi.fn(),
  createBankQuestion: vi.fn(),
  updateBankQuestion: vi.fn(),
  archiveBankQuestion: vi.fn(),
  saveQuestionsToBank: vi.fn(),
  sampleQuestionBank: vi.fn(),
}));
const record: bank.BankQuestion = {
  id: "bank-1",
  text: "¿Cómo se inicia la clase?",
  options: ["Saludar", "Salir"],
  correctIndex: 0,
  gradeId: "grade",
  version: "version-1",
  updatedAt: "2026-10-27T12:00:00Z",
};
const draft = [
  {
    id: "draft-1",
    text: "Pregunta del borrador",
    options: ["A", "B"],
    correctIndex: 1,
  },
];
const sample = [
  {
    id: "sample-1",
    text: "Pregunta aleatoria",
    options: ["Sí", "No"],
    correctIndex: 0,
  },
];
async function open() {
  await userEvent.click(
    screen.getByText("Banco de preguntas y selección aleatoria"),
  );
}
describe("question bank workspace", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    network.online = true;
    vi.mocked(bank.readQuestionBank).mockResolvedValue({
      questions: [record],
      total: 1,
      limit: 2000,
    });
    vi.mocked(bank.createBankQuestion).mockResolvedValue(record);
    vi.mocked(bank.updateBankQuestion).mockResolvedValue({
      ...record,
      version: "version-2",
    });
    vi.mocked(bank.archiveBankQuestion).mockResolvedValue({ ok: true });
    vi.mocked(bank.saveQuestionsToBank).mockResolvedValue({
      added: 1,
      skipped: 0,
    });
    vi.mocked(bank.sampleQuestionBank).mockResolvedValue({ questions: sample });
  });
  afterEach(() => vi.restoreAllMocks());
  it("does not load answer keys until the teacher opens the bank", async () => {
    render(
      <QuestionBankPanel
        dojoId="school"
        gradeId="grade"
        questions={draft}
        disabled={false}
        onApply={vi.fn()}
      />,
    );
    expect(bank.readQuestionBank).not.toHaveBeenCalled();
    await open();
    expect(await screen.findByText(record.text)).toBeInTheDocument();
    expect(bank.readQuestionBank).toHaveBeenCalledWith("school", "grade");
  });
  it("requires explicit replacement confirmation before applying a random selection", async () => {
    const apply = vi.fn(),
      confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(
      <QuestionBankPanel
        dojoId="school"
        gradeId="grade"
        questions={draft}
        disabled={false}
        onApply={apply}
      />,
    );
    await open();
    await screen.findByText(record.text);
    fireEvent.change(
      screen.getByLabelText("Cantidad para la selección aleatoria"),
      { target: { value: "1" } },
    );
    await userEvent.click(
      screen.getByRole("button", {
        name: "Generar selección aleatoria para este grado",
      }),
    );
    expect(apply).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    await userEvent.click(
      screen.getByRole("button", {
        name: "Generar selección aleatoria para este grado",
      }),
    );
    expect(bank.sampleQuestionBank).toHaveBeenLastCalledWith(
      "school",
      "grade",
      1,
    );
    expect(apply).toHaveBeenCalledWith(sample);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Preguntas copiadas al borrador",
    );
  });
  it("copies selected records with fresh identifiers without saving the questionnaire", async () => {
    const apply = vi.fn();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(
      <QuestionBankPanel
        dojoId="school"
        gradeId="grade"
        questions={[]}
        disabled={false}
        onApply={apply}
      />,
    );
    await open();
    await userEvent.click(await screen.findByLabelText(record.text));
    await userEvent.click(
      screen.getByRole("button", { name: "Copiar selección al borrador (1)" }),
    );
    expect(apply).toHaveBeenCalledWith([
      expect.objectContaining({
        text: record.text,
        correctIndex: 0,
        id: expect.not.stringMatching(/^bank-1$/),
      }),
    ]);
    expect(bank.createBankQuestion).not.toHaveBeenCalled();
  });
  it("saves current draft questions to the school bank and reports duplicates", async () => {
    render(
      <QuestionBankPanel
        dojoId="school"
        gradeId="grade"
        questions={draft}
        disabled={false}
        onApply={vi.fn()}
      />,
    );
    await open();
    await screen.findByText(record.text);
    await userEvent.click(
      screen.getByRole("button", {
        name: "Guardar preguntas del borrador en el banco",
      }),
    );
    expect(bank.saveQuestionsToBank).toHaveBeenCalledWith(
      "school",
      "grade",
      draft,
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "1 preguntas agregadas",
    );
  });
  it("creates a shared question and keeps its own answer selection", async () => {
    render(
      <QuestionBankPanel
        dojoId="school"
        gradeId="grade"
        questions={draft}
        disabled={false}
        onApply={vi.fn()}
      />,
    );
    await open();
    await screen.findByText(record.text);
    await userEvent.click(
      screen.getByRole("button", { name: "Agregar pregunta al banco" }),
    );
    fireEvent.change(screen.getByLabelText("Texto de la pregunta"), {
      target: { value: "¿Cómo se termina la clase?" },
    });
    fireEvent.change(screen.getByLabelText("Opción 1"), {
      target: { value: "Salir" },
    });
    fireEvent.change(screen.getByLabelText("Opción 2"), {
      target: { value: "Saludar" },
    });
    await userEvent.selectOptions(
      screen.getByLabelText("Respuesta correcta"),
      "1",
    );
    await userEvent.click(
      screen.getByLabelText("Disponible para todos los grados de esta escuela"),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Guardar pregunta del banco" }),
    );
    expect(bank.createBankQuestion).toHaveBeenCalledWith("school", {
      gradeId: null,
      text: "¿Cómo se termina la clase?",
      options: ["Salir", "Saludar"],
      correctIndex: 1,
    });
  });
  it("preserves local edits and passes the saved version on conflict", async () => {
    vi.mocked(bank.updateBankQuestion).mockRejectedValue({
      isAxiosError: true,
      response: { data: { message: "La pregunta cambió. Actualiza." } },
    });
    render(
      <QuestionBankPanel
        dojoId="school"
        gradeId="grade"
        questions={draft}
        disabled={false}
        onApply={vi.fn()}
      />,
    );
    await open();
    await userEvent.click(
      await screen.findByRole("button", { name: "Editar pregunta" }),
    );
    fireEvent.change(screen.getByLabelText("Texto de la pregunta"), {
      target: { value: "Cambio local" },
    });
    await userEvent.click(
      screen.getByRole("button", { name: "Guardar pregunta del banco" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "La pregunta cambió",
    );
    expect(screen.getByLabelText("Texto de la pregunta")).toHaveValue(
      "Cambio local",
    );
    expect(bank.updateBankQuestion).toHaveBeenCalledWith(
      "school",
      record.id,
      expect.objectContaining({ text: "Cambio local" }),
      record.version,
    );
  });
  it("archives only after confirmation and preserves the required version", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(
      <QuestionBankPanel
        dojoId="school"
        gradeId="grade"
        questions={draft}
        disabled={false}
        onApply={vi.fn()}
      />,
    );
    await open();
    await userEvent.click(
      await screen.findByRole("button", { name: "Archivar pregunta" }),
    );
    expect(bank.archiveBankQuestion).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    await userEvent.click(
      screen.getByRole("button", { name: "Archivar pregunta" }),
    );
    expect(bank.archiveBankQuestion).toHaveBeenCalledWith(
      "school",
      record.id,
      record.version,
    );
  });
  it("keeps every mutating action disabled for an instructor without edit permission", async () => {
    render(
      <QuestionBankPanel
        dojoId="school"
        gradeId="grade"
        questions={draft}
        disabled
        onApply={vi.fn()}
      />,
    );
    await open();
    await screen.findByText(record.text);
    expect(
      screen.getByRole("button", { name: "Agregar pregunta al banco" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", {
        name: "Generar selección aleatoria para este grado",
      }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Archivar pregunta" }),
    ).toBeDisabled();
  });
  it("does not fetch answer keys while offline", async () => {
    network.online = false;
    render(
      <QuestionBankPanel
        dojoId="school"
        gradeId="grade"
        questions={draft}
        disabled={false}
        onApply={vi.fn()}
      />,
    );
    await open();
    expect(screen.getByRole("status")).toHaveTextContent("Necesitas conexión");
    expect(bank.readQuestionBank).not.toHaveBeenCalled();
  });
  it("prevents duplicate bank writes while saving", async () => {
    let finish!: (result: { added: number; skipped: number }) => void;
    vi.mocked(bank.saveQuestionsToBank).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    render(
      <QuestionBankPanel
        dojoId="school"
        gradeId="grade"
        questions={draft}
        disabled={false}
        onApply={vi.fn()}
      />,
    );
    await open();
    await screen.findByText(record.text);
    await userEvent.click(
      screen.getByRole("button", {
        name: "Guardar preguntas del borrador en el banco",
      }),
    );
    expect(
      screen.getByRole("button", {
        name: "Guardar preguntas del borrador en el banco",
      }),
    ).toBeDisabled();
    expect(bank.saveQuestionsToBank).toHaveBeenCalledTimes(1);
    await act(async () => finish({ added: 1, skipped: 0 }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", {
          name: "Guardar preguntas del borrador en el banco",
        }),
      ).toBeEnabled(),
    );
  });
});
