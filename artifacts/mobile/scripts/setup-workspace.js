#!/usr/bin/env node
/**
 * Yeni bir Replit workspace'inde çalıştırın:
 *   pnpm run setup-workspace
 *
 * REPLIT_DEV_DOMAIN'i okuyarak eas.json'daki EXPO_PUBLIC_API_URL'i günceller.
 * Her workspace fork'unda domain farklı olduğu için EAS build öncesi çalıştırılmalıdır.
 */

const fs = require("fs");
const path = require("path");

const domain = process.env.REPLIT_DEV_DOMAIN;

if (!domain) {
  console.error(
    "Hata: REPLIT_DEV_DOMAIN ortam değişkeni bulunamadı.\n" +
    "Bu script yalnızca Replit ortamında çalışır."
  );
  process.exit(1);
}

const apiUrl = `https://${domain}`;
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

console.log(`eas.json güncellendi:`);
console.log(`  EXPO_PUBLIC_API_URL = ${apiUrl}`);
console.log(`  Profiller: preview, production`);
console.log(`\nBu URL EAS build öncesi çalışan workspace'in domain'ine bağlıdır.`);
console.log(`Domain değişirse bu scripti tekrar çalıştırın.`);
