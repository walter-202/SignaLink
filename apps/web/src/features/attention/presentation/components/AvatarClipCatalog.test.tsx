import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { AvatarClipCatalog } from "./AvatarClipCatalog";

describe("AvatarClipCatalog", () => {
  it("does not claim provisional clips before an unknown model is inspected", () => {
    render(
      <AvatarClipCatalog
        clips={null}
        selectedClipId={null}
        onSelect={() => undefined}
        studyOnly
        bundledModelKnown={false}
      />,
    );

    expect(screen.getAllByText("Verificar modelo")).toHaveLength(24);
    expect(
      screen.getByRole("button", { name: /Letra A; Verificar modelo/ }),
    ).toBeInTheDocument();
  });

  it("reports only clips actually present in a loaded model", () => {
    render(
      <AvatarClipCatalog
        clips={["Armature|HOLA"]}
        selectedClipId={null}
        onSelect={() => undefined}
        bundledModelKnown={false}
      />,
    );

    expect(
      screen.getByRole("button", { name: /Hola; Provisional/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Chau; Sin clip/ }),
    ).toBeInTheDocument();
  });

  it("keeps moving letters and number references out of the playable clip list", async () => {
    const user = userEvent.setup();
    render(
      <AvatarClipCatalog
        clips={null}
        selectedClipId={null}
        onSelect={() => undefined}
        studyOnly
        bundledModelKnown
      />,
    );

    expect(screen.getByText("24 posturas visuales · 6 trayectorias pendientes")).toBeInTheDocument();
    const letters = screen.getByLabelText("Letras dactilológicas");
    expect(within(letters).getAllByRole("button")).toHaveLength(30);
    for (const letter of ["CH", "J", "LL", "Ñ", "RR", "Z"]) {
      expect(screen.getByRole("button", { name: `Letra ${letter}; Movimiento pendiente` })).toBeDisabled();
    }
    await user.click(screen.getByRole("button", { name: "Números" }));
    const numbers = screen.getByLabelText("Números dactilológicos");
    expect(within(numbers).getAllByRole("button")).toHaveLength(10);
    for (const number of Array.from({ length: 10 }, (_, index) => String(index + 1))) {
      expect(screen.getByRole("button", { name: `Número ${number}; Referencia pendiente` })).toBeDisabled();
    }
    expect(screen.getByRole("button", { name: /Número 1; Referencia pendiente/ })).toBeDisabled();
  });
});
