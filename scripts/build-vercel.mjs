// Vercel dağıtımı için:
//   1. public/ içeriğini dist/ altına kopyalar (admin/login HTML hariç)
//   2. yönetim ve giriş HTML'lerini fonksiyonların okuyabileceği modüle gömer
//   3. ayarlar.json'daki güncel değerleri ilk kurulum varsayılanı yapar

import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const root = process.cwd();
const publicDir = join(root, "public");
const distDir = join(root, "dist");
const libDir = join(root, "lib");

function escapeTemplate(value) {
  return String(value)
    .replace(/\\/g, "\\\\")
    .replace(/`/g, "\\`")
    .replace(/\$\{/g, "\\${");
}

async function readJson(path, fallback) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return fallback;
  }
}

await mkdir(libDir, { recursive: true });
await rm(distDir, { recursive: true, force: true });
await mkdir(distDir, { recursive: true });

await cp(publicDir, distDir, {
  recursive: true,
  filter: (source) => {
    if (source === publicDir) return true;

    const relative = source
      .slice(publicDir.length + 1)
      .replace(/\\/g, "/");

    return relative !== "admin.html" && relative !== "login.html";
  },
});

const [adminHtml, loginHtml, settings] = await Promise.all([
  readFile(join(publicDir, "admin.html"), "utf8"),
  readFile(join(publicDir, "login.html"), "utf8"),
  readJson(join(root, "ayarlar.json"), {
    title: "FİYAT EKRANI",
    hasBidOffset: 0,
    hasAskOffset: 0,
    margins: {},
  }),
]);

const pagesModule = `// Otomatik üretildi: scripts/build-vercel.mjs
// Bu dosyayı elle düzenlemeyin.

export const adminHtml = \`${escapeTemplate(adminHtml)}\`;

export const loginHtml = \`${escapeTemplate(loginHtml)}\`;
`;

await writeFile(join(libDir, "pages.generated.mjs"), pagesModule, "utf8");

const settingsModule = `// Otomatik üretildi: scripts/build-vercel.mjs
// Kaynak: ayarlar.json

const defaultSettings = ${JSON.stringify(settings, null, 2)};

export default defaultSettings;
`;

await writeFile(
  join(libDir, "default-settings.mjs"),
  settingsModule,
  "utf8"
);

console.log("Vercel build hazır:");
console.log("  dist/");
console.log("  lib/pages.generated.mjs");
console.log("  lib/default-settings.mjs");
