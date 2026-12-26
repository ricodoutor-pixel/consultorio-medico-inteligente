import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ANDROID_APP } from "@/lib/android-app";

describe("aplicativo Android único", () => {
  it("é baixado do nosso site, com o número da versão no nome do arquivo", () => {
    const gradle = readFileSync("apps/espelho-android/app/build.gradle.kts", "utf8");
    expect(existsSync(`public${ANDROID_APP.url}`)).toBe(true);
    expect(ANDROID_APP.file).toBe(`planta-y-raiz-v${gradle.match(/versionCode = (\d+)/)![1]}.apk`);
  });

  it("o endereço do aplicativo antigo, só de espelhamento, leva a ele", () => {
    expect(readFileSync("public/.htaccess", "utf8")).toContain(`RewriteRule ^app/espelho-planta-y-raiz\\.apk$ ${ANDROID_APP.url} [R=302,L]`);
  });
});
