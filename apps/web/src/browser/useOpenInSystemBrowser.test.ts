import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import { externallyForwardedUrl } from "./useOpenInSystemBrowser";

const forwarded = EnvironmentId.make("environment-forwarded");
const other = EnvironmentId.make("environment-other");

describe("externallyForwardedUrl", () => {
  it("opens a listed environment's loopback URL as is", () => {
    expect(externallyForwardedUrl("http://localhost:5173/app?x=1", forwarded, [forwarded])).toBe(
      "http://localhost:5173/app?x=1",
    );
  });

  it("opens wildcard and IPv6 loopback hosts on localhost", () => {
    for (const host of ["0.0.0.0", "[::]", "[::1]", "127.0.0.1"]) {
      expect(externallyForwardedUrl(`http://${host}:3000/`, forwarded, [forwarded])).toBe(
        "http://localhost:3000/",
      );
    }
  });

  it("leaves an unlisted environment to the desktop forward", () => {
    expect(externallyForwardedUrl("http://localhost:5173/", other, [forwarded])).toBeNull();
    expect(externallyForwardedUrl("http://localhost:5173/", null, [forwarded])).toBeNull();
  });

  it("leaves non-loopback URLs alone", () => {
    expect(externallyForwardedUrl("https://example.com/", forwarded, [forwarded])).toBeNull();
    expect(externallyForwardedUrl("http://100.64.0.1:5173/", forwarded, [forwarded])).toBeNull();
  });
});
