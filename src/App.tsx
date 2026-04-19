import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import { exportMoveLogsToWorkbook, triggerWorkbookDownload } from "./excel";
import { useWmsStore } from "./store";
import type { InventoryItem, LocationRecord } from "./types";
import {
  ALL_COLUMNS,
  DISPLAY_ITEM_LIMIT,
  denormalizeLocationCode,
  formatQty,
  getColumnCode,
  normalizeLocationCode,
} from "./utils";

type EditorState = {
  productCode: string;
  productName: string;
  stockQty: string;
};

const emptyEditor: EditorState = {
  productCode: "",
  productName: "",
  stockQty: "",
};

export default function App() {
  const {
    initialize,
    loading,
    saving,
    error,
    envWarning,
    layoutSettings,
    zoneSettings,
    locations,
    selectedLocationCode,
    selectedItemId,
    searchQuery,
    highlightedLocationCodes,
    uploadPreviewGroups,
    uploadErrors,
    moveLogs,
    currentMoveSession,
    setSelectedLocationCode,
    setSelectedItemId,
    setSearchQuery,
    importLocationsFromExcel,
    commitImport,
    clearImportPreview,
    updateActiveColumns,
    updateZoneMappings,
    addItemToLocation,
    updateLocationItem,
    deleteLocationItem,
    moveLocationItem,
    markSessionExported,
    stats,
    orderedLocationCodes,
  } = useWmsStore();

  const [editor, setEditor] = useState<EditorState>(emptyEditor);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [moveTarget, setMoveTarget] = useState("");
  const [moveQuantity, setMoveQuantity] = useState("");
  const [moveRemark, setMoveRemark] = useState("");
  const [zoneDraft, setZoneDraft] = useState<Record<string, string>>({});
  const cellRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    void initialize();
  }, [initialize]);

  useEffect(() => {
    setZoneDraft(zoneSettings.zoneMappings);
  }, [zoneSettings.zoneMappings]);

  useEffect(() => {
    if (!selectedLocationCode) {
      setEditor(emptyEditor);
      setEditingItemId(null);
      return;
    }

    const location = locations[selectedLocationCode];
    if (!location) {
      setEditor(emptyEditor);
      setEditingItemId(null);
      return;
    }

    const selectedItem =
      location.items.find((item) => item.itemId === selectedItemId) ??
      location.items[0];
    if (selectedItem) {
      setSelectedItemId(selectedItem.itemId);
      setEditor({
        productCode: selectedItem.productCode,
        productName: selectedItem.productName,
        stockQty: String(selectedItem.stockQty),
      });
    } else {
      setEditor(emptyEditor);
      setSelectedItemId(null);
    }
    setEditingItemId(null);
  }, [locations, selectedItemId, selectedLocationCode, setSelectedItemId]);

  useEffect(() => {
    if (!selectedLocationCode) return;
    const element = cellRefs.current[selectedLocationCode];
    element?.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
  }, [selectedLocationCode]);

  const metrics = stats();
  const selectedLocation = selectedLocationCode
    ? locations[selectedLocationCode]
    : undefined;

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    void importLocationsFromExcel(file);
    event.target.value = "";
  }

  function toggleColumn(column: string) {
    const active = layoutSettings.activeColumns.includes(column);
    const nextColumns = active
      ? layoutSettings.activeColumns.filter((item) => item !== column)
      : [...layoutSettings.activeColumns, column].sort((left, right) =>
          left.localeCompare(right, "en"),
        );
    void updateActiveColumns(nextColumns);
  }

  function startEdit(item: InventoryItem) {
    setEditingItemId(item.itemId);
    setSelectedItemId(item.itemId);
    setEditor({
      productCode: item.productCode,
      productName: item.productName,
      stockQty: String(item.stockQty),
    });
  }

  async function handleSaveItem(event: FormEvent) {
    event.preventDefault();
    if (!selectedLocationCode) return;

    if (editingItemId) {
      const location = locations[selectedLocationCode];
      const original = location?.items.find((item) => item.itemId === editingItemId);
      if (!original) return;
      await updateLocationItem(selectedLocationCode, {
        ...original,
        productCode: editor.productCode.trim(),
        productName: editor.productName.trim(),
        stockQty: Number(editor.stockQty || "0"),
        availableQty: Number(editor.stockQty || "0"),
      });
      setEditingItemId(null);
      return;
    }

    await addItemToLocation(selectedLocationCode, {
      productCode: editor.productCode.trim(),
      productName: editor.productName.trim(),
      stockQty: Number(editor.stockQty || "0"),
      availableQty: Number(editor.stockQty || "0"),
      allocatedQty: 0,
      allocatable: true,
    });
    setEditor(emptyEditor);
  }

  async function handleMoveSelectedItem(item: InventoryItem) {
    if (!selectedLocationCode) return;
    const targetCode = normalizeLocationCode(moveTarget);
    await moveLocationItem({
      itemId: item.itemId,
      fromLocationCode: selectedLocationCode,
      toLocationCode: targetCode,
      quantity: Number(moveQuantity || item.stockQty),
      remark: moveRemark.trim() || undefined,
    });
    setMoveTarget("");
    setMoveQuantity("");
    setMoveRemark("");
  }

  async function handleExportMoves() {
    if (!moveLogs.length) return;
    const missingZone = moveLogs.some((move) => !move.fromZone || !move.toZone);
    if (missingZone) {
      alert("존 매핑이 없는 이동 내역이 있어 내보낼 수 없습니다.");
      return;
    }
    const buffer = exportMoveLogsToWorkbook(moveLogs);
    triggerWorkbookDownload(buffer, "재고이동양식_내보내기.xlsx");
    await markSessionExported();
  }

  async function handleZoneSave() {
    const filtered = Object.fromEntries(
      Object.entries(zoneDraft).filter(([, value]) => value.trim()),
    );
    await updateZoneMappings(filtered);
  }

  const orderedCodes = orderedLocationCodes();

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100">
      <div className="mx-auto flex max-w-[1800px] flex-col gap-6 px-4 py-5 lg:px-6">
        <header className="rounded-[28px] border border-white/10 bg-[radial-gradient(circle_at_top_left,_rgba(14,165,233,0.25),_transparent_35%),linear-gradient(135deg,_rgba(28,25,23,0.95),_rgba(12,10,9,0.95))] p-5 shadow-2xl shadow-black/20">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.35em] text-cyan-300/80">
                Highbetter Warehouse Control
              </p>
              <h1 className="mt-2 text-3xl font-semibold text-white">
                하이베러 WMS 재고 이동 시뮬레이터
              </h1>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-stone-300">
                재고 업로드, SKU 단위 이동, 현재 세션 이동양식 다운로드까지 한 번에
                처리합니다.
              </p>
              {envWarning ? <p className="mt-3 text-sm text-amber-300">{envWarning}</p> : null}
              {error ? <p className="mt-3 text-sm text-rose-300">{error}</p> : null}
            </div>
            <div className="grid min-w-[320px] grid-cols-2 gap-3 md:grid-cols-5">
              <StatCard label="총 로케이션" value={formatQty(metrics.totalLocations)} />
              <StatCard label="사용중" value={formatQty(metrics.usedLocations)} />
              <StatCard label="비어있음" value={formatQty(metrics.emptyLocations)} />
              <StatCard label="총 SKU" value={formatQty(metrics.totalSkuCount)} />
              <StatCard
                label="현재 세션 이동"
                value={formatQty(metrics.currentSessionMoveCount)}
              />
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-3 rounded-[24px] border border-white/10 bg-black/20 p-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center justify-center rounded-full bg-cyan-400 px-4 py-2 text-sm font-semibold text-stone-950 transition hover:bg-cyan-300">
                  재고 업로드
                  <input
                    className="hidden"
                    type="file"
                    accept=".xlsx"
                    onChange={handleFileChange}
                  />
                </label>
                <button
                  className="rounded-full border border-white/15 px-4 py-2 text-sm font-medium text-white transition hover:border-cyan-300 hover:text-cyan-200 disabled:cursor-not-allowed disabled:opacity-40"
                  disabled={!uploadPreviewGroups.length || saving}
                  onClick={() => void commitImport()}
                >
                  업로드 반영
                </button>
                <button
                  className="rounded-full border border-white/15 px-4 py-2 text-sm font-medium text-white transition hover:border-white/35 disabled:cursor-not-allowed disabled:opacity-40"
                  disabled={!uploadPreviewGroups.length}
                  onClick={clearImportPreview}
                >
                  미리보기 닫기
                </button>
                <button
                  className="rounded-full bg-emerald-400 px-4 py-2 text-sm font-semibold text-stone-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-40"
                  disabled={!moveLogs.length}
                  onClick={() => void handleExportMoves()}
                >
                  재고이동양식 내보내기
                </button>
              </div>
              <div className="flex items-center gap-3">
                <input
                  className="w-full rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white outline-none ring-0 placeholder:text-stone-500 focus:border-cyan-300 lg:w-80"
                  placeholder="상품명 또는 상품코드 검색"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                />
                <span className="text-xs text-stone-400">
                  세션: {currentMoveSession?.id ?? "current"}
                </span>
              </div>
            </div>

            {uploadErrors.length ? (
              <div className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-200">
                {uploadErrors.map((message) => (
                  <p key={message}>{message}</p>
                ))}
              </div>
            ) : null}

            {uploadPreviewGroups.length ? (
              <div className="rounded-2xl border border-cyan-300/20 bg-cyan-400/5 p-3">
                <p className="mb-3 text-sm text-cyan-100">
                  업로드 미리보기 {uploadPreviewGroups.length}개 로케이션
                </p>
                <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
                  {uploadPreviewGroups.slice(0, 8).map((group) => (
                    <div
                      key={group.locationCode}
                      className="rounded-2xl border border-white/10 bg-black/20 p-3 text-sm"
                    >
                      <p className="font-semibold text-white">{group.displayLocationCode}</p>
                      <p className="mt-1 text-stone-300">
                        {group.itemCount} SKU / 총 {formatQty(group.totalQty)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </header>

        <section className="grid gap-6 xl:grid-cols-[280px_minmax(0,1fr)_380px]">
          <aside className="rounded-[28px] border border-white/10 bg-stone-900/80 p-4">
            <PanelTitle title="열 표시" subtitle="사용 열만 도면에 표시합니다." />
            <div className="mt-3 grid grid-cols-3 gap-2">
              {ALL_COLUMNS.map((column) => {
                const active = layoutSettings.activeColumns.includes(column);
                return (
                  <button
                    key={column}
                    className={`rounded-2xl px-3 py-2 text-sm font-medium transition ${
                      active
                        ? "bg-cyan-400 text-stone-950"
                        : "border border-white/10 bg-white/5 text-stone-300 hover:border-white/25"
                    }`}
                    onClick={() => toggleColumn(column)}
                  >
                    {column}
                  </button>
                );
              })}
            </div>

            <PanelTitle
              title="존 매핑"
              subtitle="이동양식의 FROM/TO 존을 여기서 관리합니다."
              className="mt-6"
            />
            <div className="mt-3 space-y-2">
              {layoutSettings.activeColumns.map((column) => (
                <label key={column} className="flex items-center gap-2 text-sm">
                  <span className="w-12 text-stone-400">{column}</span>
                  <input
                    className="flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-white placeholder:text-stone-500 focus:border-cyan-300 focus:outline-none"
                    placeholder="예: A존"
                    value={zoneDraft[column] ?? ""}
                    onChange={(event) =>
                      setZoneDraft((current) => ({
                        ...current,
                        [column]: event.target.value,
                      }))
                    }
                  />
                </label>
              ))}
            </div>
            <button
              className="mt-4 w-full rounded-2xl bg-white px-4 py-3 text-sm font-semibold text-stone-950 transition hover:bg-stone-200"
              onClick={() => void handleZoneSave()}
            >
              존 매핑 저장
            </button>

            <PanelTitle
              title="열 네비게이터"
              subtitle="클릭하면 해당 열의 첫 로케이션으로 이동합니다."
              className="mt-6"
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {layoutSettings.activeColumns.map((column) => (
                <button
                  key={column}
                  className="rounded-full border border-white/10 px-3 py-1.5 text-xs text-stone-200 transition hover:border-cyan-300 hover:text-cyan-200"
                  onClick={() => setSelectedLocationCode(`${column}0101`)}
                >
                  {column}
                </button>
              ))}
            </div>
          </aside>

          <main className="rounded-[28px] border border-white/10 bg-stone-900/80 p-4">
            <PanelTitle
              title="랙 도면"
              subtitle="빈칸은 로케이션 코드만, 점유칸은 SKU별 코드/상품명/수량을 표시합니다."
            />
            {loading ? (
              <div className="py-20 text-center text-stone-400">데이터를 불러오는 중입니다.</div>
            ) : (
              <div className="mt-4 overflow-auto">
                <div className="grid min-w-[1100px] gap-3">
                  {layoutSettings.activeColumns.map((column) => (
                    <section key={column} className="rounded-[24px] border border-white/10 bg-black/20 p-3">
                      <div className="mb-3 flex items-center justify-between">
                        <h2 className="text-lg font-semibold text-white">{column}</h2>
                        <p className="text-xs uppercase tracking-[0.28em] text-stone-500">
                          29 bays x 5 levels
                        </p>
                      </div>
                      <div className="grid grid-cols-5 gap-2">
                        {orderedCodes
                          .filter((locationCode) => getColumnCode(locationCode) === column)
                          .map((locationCode) => {
                            const location = locations[locationCode];
                            const highlighted = highlightedLocationCodes.includes(locationCode);
                            const selected = selectedLocationCode === locationCode;
                            return (
                              <button
                                key={locationCode}
                                ref={(element) => {
                                  cellRefs.current[locationCode] = element;
                                }}
                                className={`min-h-36 rounded-[22px] border p-3 text-left transition ${
                                  selected
                                    ? "border-cyan-300 bg-cyan-400/15 shadow-lg shadow-cyan-950/50"
                                    : highlighted
                                      ? "border-amber-300 bg-amber-300/10"
                                      : location
                                        ? "border-sky-500/40 bg-sky-500/10 hover:border-sky-300"
                                        : "border-white/8 bg-white/[0.03] hover:border-white/25"
                                }`}
                                onClick={() => setSelectedLocationCode(locationCode)}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <p className="text-xs font-semibold tracking-[0.2em] text-stone-300">
                                    {location?.displayLocationCode ?? denormalizeLocationCode(locationCode)}
                                  </p>
                                  <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-stone-400">
                                    {location?.items.length ?? 0} SKU
                                  </span>
                                </div>

                                {location ? (
                                  <div className="mt-3 space-y-2">
                                    {location.items.slice(0, DISPLAY_ITEM_LIMIT).map((item) => (
                                      <div
                                        key={item.itemId}
                                        className="rounded-2xl bg-black/25 px-2 py-2"
                                      >
                                        <p className="truncate text-[11px] font-semibold text-cyan-100">
                                          {item.productCode}
                                        </p>
                                        <p className="mt-1 line-clamp-2 text-[11px] text-stone-200">
                                          {item.productName}
                                        </p>
                                        <p className="mt-1 text-[11px] text-stone-400">
                                          수량 {formatQty(item.stockQty)}
                                        </p>
                                      </div>
                                    ))}
                                    {location.items.length > DISPLAY_ITEM_LIMIT ? (
                                      <p className="text-xs text-stone-400">
                                        +{location.items.length - DISPLAY_ITEM_LIMIT} more
                                      </p>
                                    ) : null}
                                  </div>
                                ) : (
                                  <div className="mt-6 rounded-2xl border border-dashed border-white/10 px-3 py-5 text-center text-sm text-stone-500">
                                    빈 로케이션
                                  </div>
                                )}
                              </button>
                            );
                          })}
                      </div>
                    </section>
                  ))}
                </div>
              </div>
            )}
          </main>

          <aside className="rounded-[28px] border border-white/10 bg-stone-900/80 p-4">
            <PanelTitle
              title="상세 패널"
              subtitle="SKU 추가, 수정, 삭제, 선택 상품 이동을 처리합니다."
            />
            {selectedLocation ? (
              <LocationDetail
                location={selectedLocation}
                selectedItemId={selectedItemId}
                editingItemId={editingItemId}
                editor={editor}
                moveTarget={moveTarget}
                moveQuantity={moveQuantity}
                moveRemark={moveRemark}
                onEditorChange={setEditor}
                onMoveTargetChange={setMoveTarget}
                onMoveQuantityChange={setMoveQuantity}
                onMoveRemarkChange={setMoveRemark}
                onSelectItem={setSelectedItemId}
                onStartEdit={startEdit}
                onCancelEdit={() => {
                  setEditingItemId(null);
                  setEditor(emptyEditor);
                }}
                onSave={handleSaveItem}
                onDelete={(itemId) => void deleteLocationItem(selectedLocation.locationCode, itemId)}
                onMove={(item) => void handleMoveSelectedItem(item)}
              />
            ) : (
              <div className="rounded-[24px] border border-dashed border-white/10 px-4 py-12 text-center text-sm text-stone-500">
                그리드에서 로케이션을 선택해 주세요.
              </div>
            )}
          </aside>
        </section>
      </div>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[22px] border border-white/10 bg-white/5 p-3">
      <p className="text-xs text-stone-400">{label}</p>
      <p className="mt-2 text-xl font-semibold text-white">{value}</p>
    </div>
  );
}

function PanelTitle({
  title,
  subtitle,
  className = "",
}: {
  title: string;
  subtitle: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <h3 className="text-lg font-semibold text-white">{title}</h3>
      <p className="mt-1 text-sm text-stone-400">{subtitle}</p>
    </div>
  );
}

function LocationDetail(props: {
  location: LocationRecord;
  selectedItemId: string | null;
  editingItemId: string | null;
  editor: EditorState;
  moveTarget: string;
  moveQuantity: string;
  moveRemark: string;
  onEditorChange: (value: EditorState) => void;
  onMoveTargetChange: (value: string) => void;
  onMoveQuantityChange: (value: string) => void;
  onMoveRemarkChange: (value: string) => void;
  onSelectItem: (itemId: string | null) => void;
  onStartEdit: (item: InventoryItem) => void;
  onCancelEdit: () => void;
  onSave: (event: FormEvent) => void;
  onDelete: (itemId: string) => void;
  onMove: (item: InventoryItem) => void;
}) {
  const {
    location,
    selectedItemId,
    editingItemId,
    editor,
    moveTarget,
    moveQuantity,
    moveRemark,
    onEditorChange,
    onMoveTargetChange,
    onMoveQuantityChange,
    onMoveRemarkChange,
    onSelectItem,
    onStartEdit,
    onCancelEdit,
    onSave,
    onDelete,
    onMove,
  } = props;

  const selectedItem =
    location.items.find((item) => item.itemId === selectedItemId) ?? location.items[0];

  return (
    <div className="space-y-4">
      <div className="rounded-[24px] border border-white/10 bg-black/20 p-4">
        <p className="text-xs uppercase tracking-[0.25em] text-stone-400">Location</p>
        <h2 className="mt-2 text-2xl font-semibold text-white">{location.displayLocationCode}</h2>
        <p className="mt-2 text-sm text-stone-400">{location.items.length} SKU 적재 중</p>
      </div>

      <div className="rounded-[24px] border border-white/10 bg-black/20 p-4">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-semibold text-white">SKU 목록</p>
          <p className="text-xs text-stone-500">선택 후 수정 또는 이동</p>
        </div>
        <div className="space-y-2">
          {location.items.map((item) => {
            const selected = selectedItem?.itemId === item.itemId;
            return (
              <button
                key={item.itemId}
                className={`w-full rounded-2xl border px-3 py-3 text-left transition ${
                  selected
                    ? "border-cyan-300 bg-cyan-400/10"
                    : "border-white/10 bg-white/[0.03] hover:border-white/25"
                }`}
                onClick={() => onSelectItem(item.itemId)}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-white">{item.productCode}</p>
                    <p className="mt-1 text-sm text-stone-300">{item.productName}</p>
                  </div>
                  <span className="rounded-full border border-white/10 px-2 py-1 text-xs text-stone-300">
                    {formatQty(item.stockQty)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <form className="rounded-[24px] border border-white/10 bg-black/20 p-4" onSubmit={onSave}>
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-semibold text-white">
            {editingItemId ? "SKU 수정" : "새 SKU 추가"}
          </p>
          {editingItemId ? (
            <button
              className="text-xs text-stone-400 transition hover:text-white"
              type="button"
              onClick={onCancelEdit}
            >
              편집 취소
            </button>
          ) : null}
        </div>
        <div className="space-y-3">
          <input
            className="w-full rounded-2xl border border-white/10 bg-white/5 px-3 py-3 text-sm text-white placeholder:text-stone-500 focus:border-cyan-300 focus:outline-none"
            placeholder="상품코드"
            value={editor.productCode}
            onChange={(event) =>
              onEditorChange({
                ...editor,
                productCode: event.target.value,
              })
            }
          />
          <input
            className="w-full rounded-2xl border border-white/10 bg-white/5 px-3 py-3 text-sm text-white placeholder:text-stone-500 focus:border-cyan-300 focus:outline-none"
            placeholder="상품명"
            value={editor.productName}
            onChange={(event) =>
              onEditorChange({
                ...editor,
                productName: event.target.value,
              })
            }
          />
          <input
            className="w-full rounded-2xl border border-white/10 bg-white/5 px-3 py-3 text-sm text-white placeholder:text-stone-500 focus:border-cyan-300 focus:outline-none"
            placeholder="수량"
            type="number"
            min={0}
            value={editor.stockQty}
            onChange={(event) =>
              onEditorChange({
                ...editor,
                stockQty: event.target.value,
              })
            }
          />
        </div>
        <button className="mt-4 w-full rounded-2xl bg-cyan-400 px-4 py-3 text-sm font-semibold text-stone-950 transition hover:bg-cyan-300">
          {editingItemId ? "수정 저장" : "SKU 추가"}
        </button>
      </form>

      {selectedItem ? (
        <div className="rounded-[24px] border border-white/10 bg-black/20 p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm font-semibold text-white">선택 SKU 작업</p>
            <div className="flex items-center gap-2">
              <button
                className="rounded-full border border-white/10 px-3 py-1 text-xs text-white transition hover:border-cyan-300 hover:text-cyan-200"
                type="button"
                onClick={() => onStartEdit(selectedItem)}
              >
                수정
              </button>
              <button
                className="rounded-full border border-rose-400/30 px-3 py-1 text-xs text-rose-200 transition hover:border-rose-300 hover:text-white"
                type="button"
                onClick={() => onDelete(selectedItem.itemId)}
              >
                삭제
              </button>
            </div>
          </div>

          <div className="space-y-3">
            <input
              className="w-full rounded-2xl border border-white/10 bg-white/5 px-3 py-3 text-sm text-white placeholder:text-stone-500 focus:border-cyan-300 focus:outline-none"
              placeholder="TO 로케이션 예: P-10-01-02"
              value={moveTarget}
              onChange={(event) => onMoveTargetChange(event.target.value.toUpperCase())}
            />
            <input
              className="w-full rounded-2xl border border-white/10 bg-white/5 px-3 py-3 text-sm text-white placeholder:text-stone-500 focus:border-cyan-300 focus:outline-none"
              placeholder={`이동수량 (기본 ${selectedItem.stockQty})`}
              type="number"
              min={1}
              max={selectedItem.stockQty}
              value={moveQuantity}
              onChange={(event) => onMoveQuantityChange(event.target.value)}
            />
            <input
              className="w-full rounded-2xl border border-white/10 bg-white/5 px-3 py-3 text-sm text-white placeholder:text-stone-500 focus:border-cyan-300 focus:outline-none"
              placeholder="비고"
              value={moveRemark}
              onChange={(event) => onMoveRemarkChange(event.target.value)}
            />
          </div>

          <button
            className="mt-4 w-full rounded-2xl bg-emerald-400 px-4 py-3 text-sm font-semibold text-stone-950 transition hover:bg-emerald-300"
            type="button"
            onClick={() => onMove(selectedItem)}
          >
            선택 SKU 이동
          </button>
        </div>
      ) : null}
    </div>
  );
}
