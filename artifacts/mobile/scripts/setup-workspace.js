#!/usr/bin/env node
/**
 * EAS build öncesi eas.json'daki EXPO_PUBLIC_API_URL'i günceller.
 *
 * Kullanım:
 *   pnpm run setup-workspace                          → dev domain kullanır ($REPLIT_DEV_DOMAIN)
 *   pnpm run setup-workspace -- --url https://...    → manuel URL girer (production deployment URL'i için)
 *
 * Örnekler:
 *   pnpm run setup-workspace
 *   pnpm run setup-workspace -- --url https://workspace-brsait.replit.app
 */

const fs = require("fs");
const path = require("path");

const args = process.argv.slice(2);
const urlFlagIdx = args.indexOf("--url");

let apiUrl;

if (urlFlagIdx !== -1 && args[urlFlagIdx + 1]) {
  apiUrl = args[urlFlagIdx + 1].replace(/\/+$/, "");
  console.log(`Manuel URL kullanılıyor: ${apiUrl}`);
} else {
  const domain = process.env.REPLIT_DEV_DOMAIN;
  if (!domain) {
    console.error(
      "Hata: REPLIT_DEV_DOMAIN ortam değişkeni bulunamadı.\n" +
      "Bu script Replit ortamında çalıştırılmalıdır.\n" +
      "Veya --url ile manuel URL girebilirsiniz:\n" +
      "  pnpm run setup-workspace -- --url https://your-app.replit.app"
    );
    process.exit(1);
  }
  apiUrl = `https://${domain}`;
  console.log(`REPLIT_DEV_DOMAIN'den alındı: ${apiUrl}`);
}

const easPath = path.resolve(__dirname, "..", "eas.json");

let eas;
try {
  eas = JSON.parse(fs.readFileSync(easPath, "utf8"));
} catch (err) {
  console.error("eas.json okunamadı:", err.message);
  process.exit(1);
}

function setApiUrl(profile) {
  if (!eas.build[profile]) return;
  eas.build[profile].env = eas.build[profile].env || {};
  eas.build[profile].env.EXPO_PUBLIC_API_URL = apiUrl;
}

setApiUrl("preview");
setApiUrl("production");

fs.writeFileSync(easPath, JSON.stringify(eas, null, 2) + "\n");

console.log(`\neas.json güncellendi:`);
console.log(`  EXPO_PUBLIC_API_URL = ${apiUrl}`);
console.log(`  Profiller: preview, production`);
