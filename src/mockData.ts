import type {
  LayoutSettings,
  LocationRecord,
  MoveLog,
  MoveSession,
  ZoneSettings,
} from "./types";
import { createLocationRecord, makeId, nowIso } from "./utils";

const now = nowIso();

export const defaultLayoutSettings: LayoutSettings = {
  activeColumns: ["P01", "P02", "P03", "P10", "P12"],
};

export const defaultZoneSettings: ZoneSettings = {
  zoneMappings: {
    P01: "A존",
    P02: "A존",
    P03: "A존",
    P10: "B존",
    P12: "C존",
  },
};

export const mockLocations: LocationRecord[] = [
  createLocationRecord("P010201", "P-01-02-01", [
    {
      itemId: makeId(),
      productCode: "EPFP02-048",
      productName: "완제품 - 미피 생리대 중형, 16입 (리뉴얼)",
      stockQty: 15,
      availableQty: 15,
      allocatedQty: 0,
      allocatable: true,
      brandName: "Hibe",
      updatedAt: now,
    },
    {
      itemId: makeId(),
      productCode: "EPFP02-063",
      productName: "완제품 - 블랙 리뉴얼 소형, 18입",
      stockQty: 26,
      availableQty: 26,
      allocatedQty: 0,
      allocatable: true,
      brandName: "Hibe",
      updatedAt: now,
    },
    {
      itemId: makeId(),
      productCode: "EPFP02-083",
      productName: "완제품 - 순한코튼 슬림핏 중형 생리대, 16입",
      stockQty: 127,
      availableQty: 127,
      allocatedQty: 0,
      allocatable: true,
      brandName: "Hibe",
      updatedAt: now,
    },
    {
      itemId: makeId(),
      productCode: "EPFP04-038",
      productName: "완제품 - 순한코튼 슬림핏 오버나이트, 10입",
      stockQty: 100,
      availableQty: 100,
      allocatedQty: 0,
      allocatable: true,
      brandName: "Hibe",
      updatedAt: now,
    },
  ]),
  createLocationRecord("P100102", "P-10-01-02", [
    {
      itemId: makeId(),
      productCode: "OPDA01-001",
      productName: "슈퍼대디 매직슬림 물놀이 팬티 대형3P",
      stockQty: 764,
      availableQty: 764,
      allocatedQty: 0,
      allocatable: true,
      brandName: "hibe",
      updatedAt: now,
    },
  ]),
];

export const mockMoveSession: MoveSession = {
  id: makeId(),
  createdAt: now,
  status: "open",
  moveCount: 0,
};

export const mockMoveLogs: MoveLog[] = [];
