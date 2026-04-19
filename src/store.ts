import { create } from "zustand";
import { parseInventoryFile } from "./excel";
import {
  addLocationItem,
  deleteLocationItem,
  loadSnapshot,
  markCurrentSessionExported,
  moveInventoryItem,
  persistImportGroups,
  persistLayoutSettings,
  persistZoneSettings,
  updateLocationItem,
} from "./dataService";
import { hasFirebaseConfig } from "./firebase";
import type {
  AppStats,
  ImportPreviewGroup,
  InventoryItem,
  LayoutSettings,
  LocationRecord,
  MoveLog,
  MoveSession,
  ZoneSettings,
} from "./types";
import {
  ALL_COLUMNS,
  buildGridLocationCodes,
  createLocationRecord,
  denormalizeLocationCode,
  getColumnCode,
  locationMatchesSearch,
  makeId,
  nowIso,
} from "./utils";

type WmsState = {
  loading: boolean;
  saving: boolean;
  error?: string;
  envWarning?: string;
  locations: Record<string, LocationRecord>;
  layoutSettings: LayoutSettings;
  zoneSettings: ZoneSettings;
  currentMoveSession: MoveSession | null;
  moveLogs: MoveLog[];
  selectedLocationCode: string | null;
  selectedItemId: string | null;
  searchQuery: string;
  highlightedLocationCodes: string[];
  uploadPreviewGroups: ImportPreviewGroup[];
  uploadErrors: string[];
  initialize: () => Promise<void>;
  setSelectedLocationCode: (locationCode: string | null) => void;
  setSelectedItemId: (itemId: string | null) => void;
  setSearchQuery: (query: string) => void;
  importLocationsFromExcel: (file: File) => Promise<void>;
  commitImport: () => Promise<void>;
  clearImportPreview: () => void;
  updateActiveColumns: (columns: string[]) => Promise<void>;
  updateZoneMappings: (zoneMappings: Record<string, string>) => Promise<void>;
  addItemToLocation: (locationCode: string, item: Partial<InventoryItem>) => Promise<void>;
  updateLocationItem: (locationCode: string, item: InventoryItem) => Promise<void>;
  deleteLocationItem: (locationCode: string, itemId: string) => Promise<void>;
  moveLocationItem: (params: {
    itemId: string;
    fromLocationCode: string;
    toLocationCode: string;
    quantity: number;
    remark?: string;
  }) => Promise<void>;
  markSessionExported: () => Promise<void>;
  stats: () => AppStats;
  orderedLocationCodes: () => string[];
};

export const useWmsStore = create<WmsState>((set, get) => ({
  loading: true,
  saving: false,
  locations: {},
  layoutSettings: { activeColumns: ALL_COLUMNS },
  zoneSettings: { zoneMappings: {} },
  currentMoveSession: null,
  moveLogs: [],
  selectedLocationCode: null,
  selectedItemId: null,
  searchQuery: "",
  highlightedLocationCodes: [],
  uploadPreviewGroups: [],
  uploadErrors: [],

  initialize: async () => {
    set({ loading: true, error: undefined });
    try {
      const snapshot = await loadSnapshot();
      set({
        loading: false,
        locations: snapshot.locations,
        layoutSettings: snapshot.layoutSettings,
        zoneSettings: snapshot.zoneSettings,
        currentMoveSession: snapshot.currentMoveSession,
        moveLogs: snapshot.moveLogs,
        envWarning: hasFirebaseConfig
          ? undefined
          : "Firebase 환경변수가 없어 브라우저 로컬 모드로 실행 중입니다. Vercel 배포 전 .env 값을 채워 주세요.",
      });
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : "초기화에 실패했습니다.",
      });
    }
  },

  setSelectedLocationCode: (selectedLocationCode) =>
    set({
      selectedLocationCode,
      selectedItemId: null,
    }),

  setSelectedItemId: (selectedItemId) => set({ selectedItemId }),

  setSearchQuery: (searchQuery) => {
    const locations = get().locations;
    const highlightedLocationCodes = !searchQuery.trim()
      ? []
      : Object.values(locations)
          .filter((location) => locationMatchesSearch(location, searchQuery))
          .map((location) => location.locationCode);

    set({
      searchQuery,
      highlightedLocationCodes,
      selectedLocationCode: highlightedLocationCodes[0] ?? get().selectedLocationCode,
    });
  },

  importLocationsFromExcel: async (file) => {
    const activeColumns = get().layoutSettings.activeColumns;
    const { groups, errors } = await parseInventoryFile(file, activeColumns);
    set({
      uploadPreviewGroups: groups,
      uploadErrors: errors,
    });
  },

  commitImport: async () => {
    const groups = get().uploadPreviewGroups;
    if (!groups.length) return;
    set({ saving: true, error: undefined });
    try {
      await persistImportGroups(groups);
      const nextLocations = { ...get().locations };
      groups.forEach((group) => {
        nextLocations[group.locationCode] = createLocationRecord(
          group.locationCode,
          group.displayLocationCode,
          group.items.map((item) => ({
            itemId: makeId(),
            productCode: item.productCode,
            productName: item.productName,
            productBarcode: item.productBarcode,
            boxBarcode: item.boxBarcode,
            lot: item.lot,
            stockQty: item.stockQty,
            availableQty: item.availableQty,
            allocatedQty: item.allocatedQty,
            allocatable: item.allocatable,
            vendorInCode: item.vendorInCode,
            vendorInName: item.vendorInName,
            vendorOutCode: item.vendorOutCode,
            vendorOutName: item.vendorOutName,
            origin: item.origin,
            brandCode: item.brandCode,
            brandName: item.brandName,
            grade: item.grade,
            gradeName: item.gradeName,
            updatedAt: nowIso(),
          })),
        );
      });

      set({
        saving: false,
        locations: nextLocations,
        uploadPreviewGroups: [],
        uploadErrors: [],
      });
    } catch (error) {
      set({
        saving: false,
        error: error instanceof Error ? error.message : "업로드 반영에 실패했습니다.",
      });
    }
  },

  clearImportPreview: () => set({ uploadPreviewGroups: [], uploadErrors: [] }),

  updateActiveColumns: async (activeColumns) => {
    set({ saving: true, error: undefined });
    try {
      await persistLayoutSettings(activeColumns);
      set({
        saving: false,
        layoutSettings: { activeColumns },
      });
    } catch (error) {
      set({
        saving: false,
        error: error instanceof Error ? error.message : "열 설정 저장에 실패했습니다.",
      });
    }
  },

  updateZoneMappings: async (zoneMappings) => {
    set({ saving: true, error: undefined });
    try {
      await persistZoneSettings(zoneMappings);
      set({
        saving: false,
        zoneSettings: { zoneMappings },
      });
    } catch (error) {
      set({
        saving: false,
        error: error instanceof Error ? error.message : "존 설정 저장에 실패했습니다.",
      });
    }
  },

  addItemToLocation: async (locationCode, item) => {
    const nextItem: InventoryItem = {
      itemId: makeId(),
      productCode: item.productCode ?? "",
      productName: item.productName ?? "",
      stockQty: item.stockQty ?? 0,
      availableQty: item.availableQty ?? item.stockQty ?? 0,
      allocatedQty: item.allocatedQty ?? 0,
      allocatable: item.allocatable ?? true,
      productBarcode: item.productBarcode,
      boxBarcode: item.boxBarcode,
      lot: item.lot,
      vendorInCode: item.vendorInCode,
      vendorInName: item.vendorInName,
      vendorOutCode: item.vendorOutCode,
      vendorOutName: item.vendorOutName,
      origin: item.origin,
      brandCode: item.brandCode,
      brandName: item.brandName,
      grade: item.grade,
      gradeName: item.gradeName,
      updatedAt: nowIso(),
    };

    await addLocationItem(locationCode, nextItem);
    const locations = { ...get().locations };
    const location =
      locations[locationCode] ??
      createLocationRecord(locationCode, denormalizeLocationCode(locationCode), []);
    location.items = [...location.items, nextItem];
    location.updatedAt = nowIso();
    locations[locationCode] = location;
    set({ locations });
  },

  updateLocationItem: async (locationCode, item) => {
    await updateLocationItem(locationCode, item);
    const locations = { ...get().locations };
    const location = locations[locationCode];
    if (!location) return;
    location.items = location.items.map((candidate) =>
      candidate.itemId === item.itemId ? item : candidate,
    );
    location.updatedAt = nowIso();
    set({ locations });
  },

  deleteLocationItem: async (locationCode, itemId) => {
    await deleteLocationItem(locationCode, itemId);
    const locations = { ...get().locations };
    const location = locations[locationCode];
    if (!location) return;
    location.items = location.items.filter((candidate) => candidate.itemId !== itemId);
    if (location.items.length) {
      location.updatedAt = nowIso();
      locations[locationCode] = location;
    } else {
      delete locations[locationCode];
    }
    set({ locations, selectedItemId: null });
  },

  moveLocationItem: async ({ itemId, fromLocationCode, toLocationCode, quantity, remark }) => {
    set({ saving: true, error: undefined });
    try {
      await moveInventoryItem({
        itemId,
        fromLocationCode,
        toLocationCode,
        quantity,
        remark,
        zoneMappings: get().zoneSettings.zoneMappings,
      });

      const fromLocation = get().locations[fromLocationCode];
      const item = fromLocation?.items.find((candidate) => candidate.itemId === itemId);
      if (!fromLocation || !item) {
        throw new Error("이동한 상품을 찾을 수 없습니다.");
      }

      const locations = { ...get().locations };
      const nextFrom = { ...fromLocation, items: [...fromLocation.items] };
      nextFrom.items = nextFrom.items.filter((candidate) => candidate.itemId !== itemId);
      if (item.stockQty > quantity) {
        nextFrom.items.push({
          ...item,
          itemId: makeId(),
          stockQty: item.stockQty - quantity,
          availableQty: Math.max(item.availableQty - quantity, 0),
          updatedAt: nowIso(),
        });
      }

      const nextTo =
        locations[toLocationCode] ??
        createLocationRecord(toLocationCode, denormalizeLocationCode(toLocationCode), []);
      nextTo.items = [
        ...nextTo.items,
        {
          ...item,
          itemId: makeId(),
          stockQty: quantity,
          availableQty: Math.min(quantity, item.availableQty),
          updatedAt: nowIso(),
        },
      ];
      nextTo.updatedAt = nowIso();

      if (nextFrom.items.length) {
        nextFrom.updatedAt = nowIso();
        locations[fromLocationCode] = nextFrom;
      } else {
        delete locations[fromLocationCode];
      }
      locations[toLocationCode] = nextTo;

      const moveLog: MoveLog = {
        id: makeId(),
        productCode: item.productCode,
        productName: item.productName,
        quantity,
        fromLocationCode,
        fromDisplayLocationCode: fromLocation.displayLocationCode,
        fromZone: get().zoneSettings.zoneMappings[getColumnCode(fromLocationCode)],
        toLocationCode,
        toDisplayLocationCode: nextTo.displayLocationCode,
        toZone: get().zoneSettings.zoneMappings[getColumnCode(toLocationCode)],
        remark,
        movedAt: nowIso(),
      };

      set({
        saving: false,
        locations,
        moveLogs: [...get().moveLogs, moveLog],
        currentMoveSession: get().currentMoveSession
          ? {
              ...get().currentMoveSession!,
              moveCount: get().currentMoveSession!.moveCount + 1,
            }
          : {
              id: "current",
              createdAt: nowIso(),
              status: "open",
              moveCount: 1,
            },
      });
    } catch (error) {
      set({
        saving: false,
        error: error instanceof Error ? error.message : "상품 이동에 실패했습니다.",
      });
    }
  },

  markSessionExported: async () => {
    await markCurrentSessionExported();
    const session = get().currentMoveSession;
    if (!session) return;
    set({
      currentMoveSession: {
        ...session,
        exportedAt: nowIso(),
      },
    });
  },

  stats: () => {
    const { activeColumns } = get().layoutSettings;
    const totalLocations = buildGridLocationCodes(activeColumns).length;
    const visibleLocations = Object.values(get().locations).filter((location) =>
      activeColumns.includes(getColumnCode(location.locationCode)),
    );
    const usedLocations = visibleLocations.length;
    return {
      totalLocations,
      usedLocations,
      emptyLocations: totalLocations - usedLocations,
      totalSkuCount: visibleLocations.reduce(
        (sum, location) => sum + location.items.length,
        0,
      ),
      currentSessionMoveCount: get().currentMoveSession?.moveCount ?? 0,
    };
  },

  orderedLocationCodes: () => {
    const activeColumns = get().layoutSettings.activeColumns;
    return buildGridLocationCodes(activeColumns);
  },
}));
