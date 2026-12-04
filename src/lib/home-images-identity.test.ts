import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("home: imagens leves e identidade da Enfª Brisa", () => {
  const index = readFileSync("src/pages/Index.tsx", "utf8");

  it("supervisão técnica é da Dra. Suelen (Dr. Edilson só como fundador)", () => {
    expect(index).not.toMatch(/supervisão Dr\. Edilson/);
    expect(index).toContain("supervisão técnica Dra. Suelen Naves Rodrigues");
  });

  it("imagens da home em WebP, com largura e altura fixas", () => {
    for (const n of ["triagem-patient", "consulta-chat", "triagem-form", "testimonial-antonio"]) {
      expect(index).toContain(`@/assets/${n}.webp`);
      expect(existsSync(`src/assets/${n}.webp`), n).toBe(true);
      expect(existsSync(`src/assets/${n}.png`) || existsSync(`src/assets/${n}.jpg`), `${n} original guardado`).toBe(true);
    }
    expect(index).toContain("width={480} height={326}");
    expect(index).toMatch(/width=\{48\}\s+height=\{48\}/);
  });

  it("fotos dos médicos: WebP ao lado de cada original e regra do servidor", () => {
    const files = readdirSync("public/avatars");
    const originals = files.filter((f) => /\.(png|jpe?g)$/i.test(f));
    for (const o of originals) expect(files, o).toContain(`${o}.webp`);
    const h = readFileSync("public/.htaccess", "utf8");
    expect(h).toContain("RewriteRule ^avatars/(.+)\\.(jpe?g|png)$ /avatars/$1.$2.webp [T=image/webp,L]");
    expect(h).toContain("Header append Vary Accept");
  });
});
