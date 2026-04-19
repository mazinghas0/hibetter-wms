import * as XLSX from "xlsx";
import type { ImportResult, ImportRow, MoveLog } from "./types";
import {
  getColumnCode,
  groupByLocation,
  normalizeLocationCode,
  safeNumber,
  safeText,
} from "./utils";

const REQUIRED_HEADERS = ["로케이션", "상품코드", "상품명", "재고수량"] as const;

export async function parseInventoryFile(
  file: File,
  activeColumns: string[],
): Promise<ImportResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: "",
  });

  const errors: string[] = [];

  if (!rows.length) {
    return { groups: [], errors: ["업로드할 데이터가 없습니다."] };
  }

  const firstRow = rows[0];
  REQUIRED_HEADERS.forEach((header) => {
    if (!(header in firstRow)) {
      errors.push(`필수 헤더가 없습니다: ${header}`);
    }
  });

  if (errors.length) {
    return { groups: [], errors };
  }

  const parsedRows: ImportRow[] = [];

  rows.forEach((row, index) => {
    const locationDisplayCode = safeText(row["로케이션"]);
    if (!locationDisplayCode) {
      errors.push(`${index + 2}행: 로케이션이 비어 있습니다.`);
      return;
    }

    try {
      const locationCode = normalizeLocationCode(locationDisplayCode);
      const columnCode = getColumnCode(locationCode);

      if (!activeColumns.includes(columnCode)) {
        errors.push(
          `${index + 2}행: 비활성 열(${columnCode})은 업로드할 수 없습니다.`,
        );
        return;
      }

      parsedRows.push({
        locationDisplayCode,
        locationCode,
        productCode: safeText(row["상품코드"]),
        productName: safeText(row["상품명"]),
        productBarcode: safeText(row["상품바코드"]),
        boxBarcode: safeText(row["박스바코드"]),
        lot: safeText(row["상품로트"]),
        stockQty: safeNumber(row["재고수량"]),
        availableQty: safeNumber(row["가용수량"]),
        allocatedQty: safeNumber(row["할당수량"]),
        allocatable: safeText(row["할당가능여부"]) === "할당가능",
        vendorInCode: safeText(row["입고처벤더코드"]),
        vendorInName: safeText(row["입고처벤더명"]),
        vendorOutCode: safeText(row["출고처벤더코드"]),
        vendorOutName: safeText(row["출고처벤더명"]),
        origin: safeText(row["원산지"]),
        brandCode: safeText(row["브랜드코드"]),
        brandName: safeText(row["브랜드명"]),
        grade: safeText(row["등급"]),
        gradeName: safeText(row["등급명"]),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "형식 오류";
      errors.push(`${index + 2}행: ${message}`);
    }
  });

  return { groups: groupByLocation(parsedRows), errors };
}

export function exportMoveLogsToWorkbook(moveLogs: MoveLog[]): ArrayBuffer {
  const header = [
    ["상품코드", "이동수량", "FROM 존", "FROM 로케이션", "TO 존", "TO 로케이션", "비고"],
  ];
  const body = moveLogs.map((log) => [
    log.productCode,
    log.quantity,
    log.fromZone,
    log.fromDisplayLocationCode,
    log.toZone,
    log.toDisplayLocationCode,
    log.remark ?? "",
  ]);

  const workbook = XLSX.utils.book_new();
  const worksheet = XLSX.utils.aoa_to_sheet([...header, ...body]);
  XLSX.utils.book_append_sheet(workbook, worksheet, "Sheet0");

  return XLSX.write(workbook, {
    type: "array",
    bookType: "xlsx",
  });
}

export function triggerWorkbookDownload(buffer: ArrayBuffer, filename: string) {
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
