import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { db, hasFirebaseConfig } from "./firebase";
import {
  defaultLayoutSettings,
  defaultZoneSettings,
  mockLocations,
  mockMoveLogs,
  mockMoveSession,
} from "./mockData";
import type {
  ImportPreviewGroup,
  InventoryItem,
  LayoutSettings,
  LocationRecord,
  MoveLog,
  MoveSession,
  ZoneSettings,
} from "./types";
import {
  cloneLocation,
  createLocationRecord,
  denormalizeLocationCode,
  getColumnCode,
  makeId,
  nowIso,
  toInventoryItem,
} from "./utils";

type Snapshot = {
  locations: Record<string, LocationRecord>;
  layoutSettings: LayoutSettings;
  zoneSettings: ZoneSettings;
  currentMoveSession: MoveSession;
  moveLogs: MoveLog[];
};

const STORAGE_KEY = "highbetter-wms-snapshot";

function createInitialSnapshot(): Snapshot {
  return {
    locations: Object.fromEntries(
      mockLocations.map((location) => [location.locationCode, location]),
    ),
    layoutSettings: defaultLayoutSettings,
    zoneSettings: defaultZoneSettings,
    currentMoveSession: mockMoveSession,
    moveLogs: mockMoveLogs,
  };
}

function loadLocalSnapshot(): Snapshot {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    const snapshot = createInitialSnapshot();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    return snapshot;
  }

  try {
    return JSON.parse(raw) as Snapshot;
  } catch {
    const snapshot = createInitialSnapshot();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    return snapshot;
  }
}

function saveLocalSnapshot(snapshot: Snapshot) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
}

async function fetchFirebaseSnapshot(): Promise<Snapshot> {
  if (!db) {
    throw new Error("Firebase가 초기화되지 않았습니다.");
  }

  const locationsQuery = await getDocs(collection(db, "locations"));
  const locations = Object.fromEntries(
    locationsQuery.docs.map((locationDoc) => [
      locationDoc.id,
      locationDoc.data() as LocationRecord,
    ]),
  );

  const [layoutDoc, zoneDoc, currentSessionDoc] = await Promise.all([
    getDoc(doc(db, "settings", "layout")),
    getDoc(doc(db, "settings", "zones")),
    getDoc(doc(db, "moveSessions", "current")),
  ]);

  const currentMoveSession =
    (currentSessionDoc.data() as MoveSession | undefined) ?? {
      id: makeId(),
      createdAt: nowIso(),
      status: "open",
      moveCount: 0,
    };

  const movesQuery = await getDocs(
    collection(db, "moveSessions", "current", "moves"),
  );

  return {
    locations,
    layoutSettings:
      (layoutDoc.data() as LayoutSettings | undefined) ?? defaultLayoutSettings,
    zoneSettings:
      (zoneDoc.data() as ZoneSettings | undefined) ?? defaultZoneSettings,
    currentMoveSession,
    moveLogs: movesQuery.docs.map((moveDoc) => moveDoc.data() as MoveLog),
  };
}

export async function loadSnapshot(): Promise<Snapshot> {
  if (!hasFirebaseConfig) {
    return loadLocalSnapshot();
  }

  return fetchFirebaseSnapshot();
}

export async function persistImportGroups(groups: ImportPreviewGroup[]) {
  if (!hasFirebaseConfig) {
    const snapshot = loadLocalSnapshot();
    groups.forEach((group) => {
      snapshot.locations[group.locationCode] = createLocationRecord(
        group.locationCode,
        group.displayLocationCode,
        group.items.map(toInventoryItem),
      );
    });
    saveLocalSnapshot(snapshot);
    return;
  }

  if (!db) {
    throw new Error("Firebase가 초기화되지 않았습니다.");
  }
  const firestore = db;

  await Promise.all(
    groups.map((group) =>
      setDoc(doc(firestore, "locations", group.locationCode), {
        locationCode: group.locationCode,
        displayLocationCode: group.displayLocationCode,
        items: group.items.map(toInventoryItem),
        updatedAt: nowIso(),
      } satisfies LocationRecord),
    ),
  );
}

export async function persistLayoutSettings(activeColumns: string[]) {
  if (!hasFirebaseConfig) {
    const snapshot = loadLocalSnapshot();
    snapshot.layoutSettings = { activeColumns };
    saveLocalSnapshot(snapshot);
    return;
  }

  if (!db) {
    throw new Error("Firebase가 초기화되지 않았습니다.");
  }
  await setDoc(doc(db, "settings", "layout"), { activeColumns });
}

export async function persistZoneSettings(zoneMappings: Record<string, string>) {
  if (!hasFirebaseConfig) {
    const snapshot = loadLocalSnapshot();
    snapshot.zoneSettings = { zoneMappings };
    saveLocalSnapshot(snapshot);
    return;
  }

  if (!db) {
    throw new Error("Firebase가 초기화되지 않았습니다.");
  }
  await setDoc(doc(db, "settings", "zones"), { zoneMappings });
}

export async function moveInventoryItem(params: {
  itemId: string;
  fromLocationCode: string;
  toLocationCode: string;
  quantity: number;
  remark?: string;
  zoneMappings: Record<string, string>;
}) {
  const {
    itemId,
    fromLocationCode,
    toLocationCode,
    quantity,
    remark,
    zoneMappings,
  } = params;

  if (!zoneMappings[getColumnCode(fromLocationCode)]) {
    throw new Error("FROM 존 매핑이 없습니다.");
  }
  if (!zoneMappings[getColumnCode(toLocationCode)]) {
    throw new Error("TO 존 매핑이 없습니다.");
  }

  if (!hasFirebaseConfig) {
    const snapshot = loadLocalSnapshot();
    const fromLocation = cloneLocation(snapshot.locations[fromLocationCode]);
    const toLocation =
      cloneLocation(snapshot.locations[toLocationCode]) ??
      createLocationRecord(toLocationCode, denormalizeLocationCode(toLocationCode), []);

    if (!fromLocation) {
      throw new Error("원본 로케이션을 찾을 수 없습니다.");
    }

    const item = fromLocation.items.find((candidate) => candidate.itemId === itemId);
    if (!item) {
      throw new Error("이동할 상품을 찾을 수 없습니다.");
    }

    if (quantity <= 0 || quantity > item.stockQty) {
      throw new Error("이동 수량이 올바르지 않습니다.");
    }

    const remainingQty = item.stockQty - quantity;
    fromLocation.items = fromLocation.items.filter((candidate) => candidate.itemId !== itemId);

    if (remainingQty > 0) {
      fromLocation.items.push({
        ...item,
        itemId: makeId(),
        stockQty: remainingQty,
        availableQty: Math.max(item.availableQty - quantity, 0),
        updatedAt: nowIso(),
      });
    }

    toLocation.items.push({
      ...item,
      itemId: makeId(),
      stockQty: quantity,
      availableQty: Math.min(quantity, item.availableQty),
      updatedAt: nowIso(),
    });

    if (fromLocation.items.length) {
      snapshot.locations[fromLocationCode] = {
        ...fromLocation,
        updatedAt: nowIso(),
      };
    } else {
      delete snapshot.locations[fromLocationCode];
    }

    snapshot.locations[toLocationCode] = {
      ...toLocation,
      updatedAt: nowIso(),
    };

    const moveLog: MoveLog = {
      id: makeId(),
      productCode: item.productCode,
      productName: item.productName,
      quantity,
      fromLocationCode,
      fromDisplayLocationCode: fromLocation.displayLocationCode,
      fromZone: zoneMappings[getColumnCode(fromLocationCode)],
      toLocationCode,
      toDisplayLocationCode: toLocation.displayLocationCode,
      toZone: zoneMappings[getColumnCode(toLocationCode)],
      remark,
      movedAt: nowIso(),
    };

    snapshot.moveLogs.push(moveLog);
    snapshot.currentMoveSession.moveCount += 1;
    saveLocalSnapshot(snapshot);
    return moveLog;
  }

  if (!db) {
    throw new Error("Firebase가 초기화되지 않았습니다.");
  }

  const currentSessionRef = doc(db, "moveSessions", "current");
  const fromRef = doc(db, "locations", fromLocationCode);
  const toRef = doc(db, "locations", toLocationCode);
  const moveRef = doc(collection(db, "moveSessions", "current", "moves"));

  await runTransaction(db, async (transaction) => {
    const [fromSnap, toSnap, sessionSnap] = await Promise.all([
      transaction.get(fromRef),
      transaction.get(toRef),
      transaction.get(currentSessionRef),
    ]);

    const fromLocation = fromSnap.data() as LocationRecord | undefined;
    const toLocation =
      (toSnap.data() as LocationRecord | undefined) ??
      createLocationRecord(toLocationCode, denormalizeLocationCode(toLocationCode), []);
    const currentSession =
      (sessionSnap.data() as MoveSession | undefined) ?? {
        id: "current",
        createdAt: nowIso(),
        status: "open",
        moveCount: 0,
      };

    if (!fromLocation) {
      throw new Error("원본 로케이션을 찾을 수 없습니다.");
    }

    const item = fromLocation.items.find((candidate) => candidate.itemId === itemId);
    if (!item) {
      throw new Error("이동할 상품을 찾을 수 없습니다.");
    }

    if (quantity <= 0 || quantity > item.stockQty) {
      throw new Error("이동 수량이 올바르지 않습니다.");
    }

    const remainingQty = item.stockQty - quantity;
    const nextFromItems = fromLocation.items.filter(
      (candidate) => candidate.itemId !== itemId,
    );

    if (remainingQty > 0) {
      nextFromItems.push({
        ...item,
        itemId: makeId(),
        stockQty: remainingQty,
        availableQty: Math.max(item.availableQty - quantity, 0),
        updatedAt: nowIso(),
      });
    }

    const nextToItems = [
      ...toLocation.items,
      {
        ...item,
        itemId: makeId(),
        stockQty: quantity,
        availableQty: Math.min(quantity, item.availableQty),
        updatedAt: nowIso(),
      },
    ];

    if (nextFromItems.length) {
      transaction.set(fromRef, {
        ...fromLocation,
        items: nextFromItems,
        updatedAt: nowIso(),
      });
    } else {
      transaction.delete(fromRef);
    }

    transaction.set(toRef, {
      ...toLocation,
      items: nextToItems,
      updatedAt: nowIso(),
    });

    const moveLog: MoveLog = {
      id: moveRef.id,
      productCode: item.productCode,
      productName: item.productName,
      quantity,
      fromLocationCode,
      fromDisplayLocationCode: fromLocation.displayLocationCode,
      fromZone: zoneMappings[getColumnCode(fromLocationCode)],
      toLocationCode,
      toDisplayLocationCode: toLocation.displayLocationCode,
      toZone: zoneMappings[getColumnCode(toLocationCode)],
      remark,
      movedAt: nowIso(),
    };

    transaction.set(moveRef, moveLog);
    transaction.set(currentSessionRef, {
      ...currentSession,
      id: "current",
      moveCount: currentSession.moveCount + 1,
    });
  });
}

export async function updateLocationItem(
  locationCode: string,
  item: InventoryItem,
) {
  if (!hasFirebaseConfig) {
    const snapshot = loadLocalSnapshot();
    const location = snapshot.locations[locationCode];
    if (!location) return;
    location.items = location.items.map((candidate) =>
      candidate.itemId === item.itemId ? item : candidate,
    );
    location.updatedAt = nowIso();
    saveLocalSnapshot(snapshot);
    return;
  }

  if (!db) {
    throw new Error("Firebase가 초기화되지 않았습니다.");
  }
  const locationRef = doc(db, "locations", locationCode);
  const snap = await getDoc(locationRef);
  const location = snap.data() as LocationRecord | undefined;
  if (!location) return;
  await updateDoc(locationRef, {
    items: location.items.map((candidate) =>
      candidate.itemId === item.itemId ? item : candidate,
    ),
    updatedAt: nowIso(),
  });
}

export async function deleteLocationItem(locationCode: string, itemId: string) {
  if (!hasFirebaseConfig) {
    const snapshot = loadLocalSnapshot();
    const location = snapshot.locations[locationCode];
    if (!location) return;
    location.items = location.items.filter((candidate) => candidate.itemId !== itemId);
    if (location.items.length) {
      location.updatedAt = nowIso();
    } else {
      delete snapshot.locations[locationCode];
    }
    saveLocalSnapshot(snapshot);
    return;
  }

  if (!db) {
    throw new Error("Firebase가 초기화되지 않았습니다.");
  }
  const locationRef = doc(db, "locations", locationCode);
  const snap = await getDoc(locationRef);
  const location = snap.data() as LocationRecord | undefined;
  if (!location) return;
  const items = location.items.filter((candidate) => candidate.itemId !== itemId);
  if (items.length) {
    await updateDoc(locationRef, { items, updatedAt: nowIso() });
  } else {
    await deleteDoc(locationRef);
  }
}

export async function addLocationItem(
  locationCode: string,
  item: InventoryItem,
) {
  const displayLocationCode = denormalizeLocationCode(locationCode);
  if (!hasFirebaseConfig) {
    const snapshot = loadLocalSnapshot();
    const location =
      snapshot.locations[locationCode] ??
      createLocationRecord(locationCode, displayLocationCode, []);
    location.items.push(item);
    location.updatedAt = nowIso();
    snapshot.locations[locationCode] = location;
    saveLocalSnapshot(snapshot);
    return;
  }

  if (!db) {
    throw new Error("Firebase가 초기화되지 않았습니다.");
  }
  const locationRef = doc(db, "locations", locationCode);
  const snap = await getDoc(locationRef);
  const location =
    (snap.data() as LocationRecord | undefined) ??
    createLocationRecord(locationCode, displayLocationCode, []);
  await setDoc(locationRef, {
    ...location,
    items: [...location.items, item],
    updatedAt: nowIso(),
  });
}

export async function markCurrentSessionExported() {
  if (!hasFirebaseConfig) {
    const snapshot = loadLocalSnapshot();
    snapshot.currentMoveSession.exportedAt = nowIso();
    saveLocalSnapshot(snapshot);
    return;
  }

  if (!db) {
    throw new Error("Firebase가 초기화되지 않았습니다.");
  }
  await updateDoc(doc(db, "moveSessions", "current"), { exportedAt: nowIso() });
}
