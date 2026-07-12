/**
 * Site Template Yardımcı Fonksiyonları
 *
 * Blok/kat/daire konfigürasyonundan unitKey string listesi üretir.
 * Saf fonksiyonlar — yan etki yok, test edilmesi kolay.
 *
 * v2 notu: generatedUnitKeys → Unit tablosuna migrate edildiğinde
 *   bu fonksiyon aynı mantıkla Unit kayıtları oluşturmaya devam eder.
 *
 * Örnek config:
 *   {
 *     blocks: [
 *       { label: "A", floors: 10, unitsPerFloor: 4 },
 *       { label: "B", floors: 6,  unitsPerFloor: 4 }
 *     ],
 *     naming: "block-floor-unit"
 *   }
 *
 * Üretilen keyler: ["A-01-01", "A-01-02", ..., "B-06-04"]
 */

export interface BlockConfig {
  label: string;
  floors: number;
  unitsPerFloor: number;
}

export interface TemplateConfig {
  blocks: BlockConfig[];
  naming?: "block-floor-unit"; // v2'de farklı naming desenleri eklenebilir
}

/** Sayıyı 2 basamaklı string'e çevirir: 1 → "01", 10 → "10" */
function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * TemplateConfig'den unitKey string listesi üretir.
 *
 * Kural: block.label + "-" + pad(floor) + "-" + pad(unit)
 * Örnek: "A-01-01", "A-01-02", "B-10-04"
 *
 * @param config - Blok/kat/daire konfigürasyonu
 * @returns unitKey string listesi (sıralı)
 * @throws Error — geçersiz konfigürasyon
 */
export function generateUnitKeys(config: TemplateConfig): string[] {
  if (!config.blocks || config.blocks.length === 0) {
    throw new Error("En az bir blok tanımlanmalıdır.");
  }

  const keys: string[] = [];

  for (const block of config.blocks) {
    if (!block.label || block.label.trim() === "") {
      throw new Error("Blok etiketi boş olamaz.");
    }
    if (block.floors < 1 || block.floors > 200) {
      throw new Error(`Blok "${block.label}": kat sayısı 1-200 arasında olmalıdır.`);
    }
    if (block.unitsPerFloor < 1 || block.unitsPerFloor > 100) {
      throw new Error(`Blok "${block.label}": kat başına daire sayısı 1-100 arasında olmalıdır.`);
    }

    for (let floor = 1; floor <= block.floors; floor++) {
      for (let unit = 1; unit <= block.unitsPerFloor; unit++) {
        keys.push(`${block.label.trim()}-${pad(floor)}-${pad(unit)}`);
      }
    }
  }

  return keys;
}

/**
 * Toplam daire sayısını hesaplar (DB sorgusu yapmadan önce validasyon için).
 */
export function countUnits(config: TemplateConfig): number {
  return config.blocks.reduce((sum, b) => sum + b.floors * b.unitsPerFloor, 0);
}
