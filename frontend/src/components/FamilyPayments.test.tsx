import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import FamilyPayments from "./FamilyPayments";
import { readFamily } from "../services/family-operations.service";
import { api } from "../api/axios";
vi.mock("../services/family-operations.service", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../services/family-operations.service")
  >()),
  readFamily: vi.fn(),
}));
vi.mock("../api/axios", () => ({ api: { post: vi.fn() } }));
describe("Pago conjunto familiar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(readFamily).mockResolvedValue({
      balance: 60000,
      children: ["Tomás", "Martina"].map((name, i) => ({
        id: String(i),
        name,
        balance: 30000,
        paymentResponsible: true,
        charges: [
          {
            id: `c${i}`,
            title: `Mensualidad ${name}`,
            period: null,
            status: "PENDING",
            amountCents: 30000,
            paidCents: 0,
            discountCents: 0,
            canAdjust: false,
            canPayOnline: true,
            history: [],
          },
        ],
      })),
    });
  });
  it("suma los cobros seleccionados y conserva la selección ante error sin duplicar solicitudes", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("sin conexión"));
    render(<FamilyPayments dojoId="dojo" />);
    fireEvent.click(
      await screen.findByRole("checkbox", { name: /Mensualidad Tomás/ }),
    );
    fireEvent.click(
      screen.getByRole("checkbox", { name: /Mensualidad Martina/ }),
    );
    expect(screen.getByText(/2 cobros seleccionados/)).toHaveTextContent(
      "60.000",
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Pagar selección con Mercado Pago" }),
    );
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith("/payments/families/dojo/checkout", {
      entryIds: ["c0", "c1"],
    });
    expect(
      screen.getByRole("checkbox", { name: /Mensualidad Tomás/ }),
    ).toBeChecked();
  });
  it("no ofrece pagar los cobros de otro responsable", async () => {
    vi.mocked(readFamily).mockResolvedValue({
      balance: 30000,
      children: [
        {
          id: "kid",
          name: "Hijo",
          balance: 30000,
          paymentResponsible: false,
          charges: [
            {
              id: "c",
              title: "Cobro",
              status: "PENDING",
              period: null,
              amountCents: 30000,
              paidCents: 0,
              discountCents: 0,
              canAdjust: false,
              canPayOnline: true,
              history: [],
            },
          ],
        },
      ],
    });
    render(<FamilyPayments dojoId="dojo" />);
    await screen.findByText(/Otro adulto gestiona/);
    expect(screen.getByText(/Pagos de solo consulta/)).toBeInTheDocument();
    expect(screen.queryByText(/Selecciona los cobros disponibles/)).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Pagar selección/ }),
    ).not.toBeInTheDocument();
  });
});
