import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Button, Disclaimer, LiveRegion, Slider, Toggle } from "../src/index";

afterEach(() => cleanup());

describe("ui components are accessible", () => {
  it("slider is labelled and reports value text", () => {
    const onChange = vi.fn();
    render(
      <Slider
        label="Signing speed"
        value={1}
        min={0.5}
        max={1.5}
        step={0.1}
        onChange={onChange}
        format={(v) => `${v}×`}
      />,
    );
    const input = screen.getByLabelText(/Signing speed/);
    expect(input.getAttribute("aria-valuetext")).toBe("1×");
    fireEvent.change(input, { target: { value: "1.2" } });
    expect(onChange).toHaveBeenCalledWith(1.2);
  });

  it("toggle is a labelled switch", () => {
    const onChange = vi.fn();
    render(
      <Toggle label="Highlight hands" checked={false} onChange={onChange} description="Outline" />,
    );
    const sw = screen.getByRole("switch", { name: "Highlight hands" });
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("button exposes pressed state", () => {
    render(<Button pressed>T-pose</Button>);
    expect(screen.getByRole("button", { name: "T-pose" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
  });

  it("live region and disclaimer use proper roles", () => {
    render(
      <>
        <LiveRegion message="Avatar ready" />
        <Disclaimer>Machine-generated</Disclaimer>
      </>,
    );
    expect(screen.getByRole("status").textContent).toBe("Avatar ready");
    expect(screen.getByRole("note").textContent).toContain("Machine-generated");
  });
});
