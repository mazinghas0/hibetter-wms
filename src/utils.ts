import type {
  ImportPreviewGroup,
  ImportRow,
  InventoryItem,
  LocationCode,
  LocationRecord,
} from "./types";

export const LEVELS = [1, 2, 3, 4, 5];
export const BAYS = Array.from({ length: 29 }, (_, index) =>
  `${index + 1}`.padStart(2, "0"),
);
export const ALL_COLUMNS = Array.from({ length: 34 }, (_, index) =>
  `P${index + 1}`.padStart(3, "0"),
);
export const DISPLAY_ITEM_LIMIT = 3;

export const nowIso = () => new Date().toISOString();

export const makeId = () =>
  `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

export function normalizeLocationCode(displayCode: string): LocationCode {
  const trimmed = displayCode.trim().toUpperCase();
  const match = trimmed.match(/^P-(\d{2})-(\d{2})-(\d{2})$/);
  if (!match) {
    throw new Error(`로케이션 형식이 올바르지 않습니다: ${displayCode}`);
  }

  const [, column, bay, level] = match;
  return `P${column}${bay}${level}`;
}

export function denormalizeLocationCode(locationCode: LocationCode): string {
  const match = locationCode.match(/^P(\d{2})(\d{2})(\d{2})$/);
  if (!match) {
    return locationCode;
  }

  const [, column, bay, level] = match;
  return `P-${column}-${bay}-${level}`;
}

export function getColumnCode(locationCode: LocationCode): string {
  const match = locationCode.match(/^P(\d{2})\d{2}\d{2}$/);
  return match ? `P${match[1]}` : "";
}

export function buildGridLocationCodes(activeColumns: string[]): LocationCode[] {
  return activeColumns.flatMap((column) =>
    BAYS.flatMap((bay) => LEVELS.map((level) => `${column}${bay}${level}`)),
  );
}

export function formatQty(value: number): string {
  return new Intl.NumberFormat("ko-KR").format(value);
}

export function summarizeGroup(rows: ImportRow[]): ImportPreviewGroup {
  const first = rows[0];
  return {
    locationCode: first.locationCode,
    displayLocationCode: first.locationDisplayCode,
    itemCount: rows.length,
    totalQty: rows.reduce((sum, row) => sum + row.stockQty, 0),
    items: rows,
  };
}

export function groupByLocation(rows: ImportRow[]): ImportPreviewGroup[] {
  const grouped = new Map<LocationCode, ImportRow[]>();

  rows.forEach((row) => {
    const bucket = grouped.get(row.locationCode) ?? [];
    bucket.push(row);
    grouped.set(row.locationCode, bucket);
  });

  return [...grouped.values()]
    .map(summarizeGroup)
    .sort((left, right) =>
      left.locationCode.localeCompare(right.locationCode, "en"),
    );
}

export function toInventoryItem(row: ImportRow): InventoryItem {
  return {
    itemId: makeId(),
    productCode: row.productCode,
    productName: row.productName,
    productBarcode: row.productBarcode,
    boxBarcode: row.boxBarcode,
    lot: row.lot,
    stockQty: row.stockQty,
    availableQty: row.availableQty,
    allocatedQty: row.allocatedQty,
    allocatable: row.allocatable,
    vendorInCode: row.vendorInCode,
    vendorInName: row.vendorInName,
    vendorOutCode: row.vendorOutCode,
    vendorOutName: row.vendorOutName,
    origin: row.origin,
    brandCode: row.brandCode,
    brandName: row.brandName,
    grade: row.grade,
    gradeName: row.gradeName,
    updatedAt: nowIso(),
  };
}

export function createLocationRecord(
  locationCode: LocationCode,
  displayLocationCode: string,
  items: InventoryItem[],
): LocationRecord {
  return {
    locationCode,
    displayLocationCode,
    items,
    updatedAt: nowIso(),
  };
}

export function safeNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string") {
    const cleaned = value.replace(/,/g, "").trim();
    if (!cleaned) {
      return 0;
    }
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  return 0;
}

export function safeText(value: unknown): string {
  return typeof value === "string" ? value.trim() : String(value ?? "").trim();
}

export function locationMatchesSearch(
  location: LocationRecord | undefined,
  query: string,
): boolean {
  if (!location) return false;
  const normalized = query.trim().toLowerCase();
  if (!normalized) return false;

  return location.items.some((item) =>
    [item.productCode, item.productName].some((text) =>
      text.toLowerCase().includes(normalized),
    ),
  );
}

export function cloneLocation(location?: LocationRecord): LocationRecord | undefined {
  if (!location) return undefined;
  return JSON.parse(JSON.stringify(location)) as LocationRecord;
}
