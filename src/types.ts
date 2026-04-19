export type LocationCode = string;

export interface InventoryItem {
  itemId: string;
  productCode: string;
  productName: string;
  productBarcode?: string;
  boxBarcode?: string;
  lot?: string;
  stockQty: number;
  availableQty: number;
  allocatedQty: number;
  allocatable: boolean;
  vendorInCode?: string;
  vendorInName?: string;
  vendorOutCode?: string;
  vendorOutName?: string;
  origin?: string;
  brandCode?: string;
  brandName?: string;
  grade?: string;
  gradeName?: string;
  updatedAt: string;
}

export interface LocationRecord {
  locationCode: LocationCode;
  displayLocationCode: string;
  items: InventoryItem[];
  updatedAt: string;
}

export interface LayoutSettings {
  activeColumns: string[];
}

export interface ZoneSettings {
  zoneMappings: Record<string, string>;
}

export interface MoveSession {
  id: string;
  createdAt: string;
  status: "open" | "archived";
  exportedAt?: string;
  moveCount: number;
}

export interface MoveLog {
  id: string;
  productCode: string;
  productName: string;
  quantity: number;
  fromLocationCode: LocationCode;
  fromDisplayLocationCode: string;
  fromZone: string;
  toLocationCode: LocationCode;
  toDisplayLocationCode: string;
  toZone: string;
  remark?: string;
  movedAt: string;
}

export interface ImportRow {
  locationDisplayCode: string;
  locationCode: LocationCode;
  productCode: string;
  productName: string;
  productBarcode?: string;
  boxBarcode?: string;
  lot?: string;
  stockQty: number;
  availableQty: number;
  allocatedQty: number;
  allocatable: boolean;
  vendorInCode?: string;
  vendorInName?: string;
  vendorOutCode?: string;
  vendorOutName?: string;
  origin?: string;
  brandCode?: string;
  brandName?: string;
  grade?: string;
  gradeName?: string;
}

export interface ImportPreviewGroup {
  locationCode: LocationCode;
  displayLocationCode: string;
  itemCount: number;
  totalQty: number;
  items: ImportRow[];
}

export interface ImportResult {
  groups: ImportPreviewGroup[];
  errors: string[];
}

export interface MoveDraft {
  itemId: string;
  fromLocationCode: LocationCode;
  toDisplayLocationCode: string;
  quantity: number;
  remark?: string;
}

export interface AppStats {
  totalLocations: number;
  usedLocations: number;
  emptyLocations: number;
  totalSkuCount: number;
  currentSessionMoveCount: number;
}
