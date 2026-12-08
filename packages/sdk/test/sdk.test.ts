import { describe, expect, it } from "vitest";
import { registerSignBridgeElements, SignBridgeClient } from "../src/index";

describe("@signbridge/sdk", () => {
  it("constructs client and registers <signbridge-avatar> custom element", () => {
    const client = new SignBridgeClient({ apiUrl: "http://localhost:8000", signLanguage: "PSL" });
    expect(client).toBeTruthy();
    if (typeof customElements !== "undefined") {
      registerSignBridgeElements();
      expect(customElements.get("signbridge-avatar")).toBeDefined();
    }
  });
});
