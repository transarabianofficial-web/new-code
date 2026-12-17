import { useCallback, useEffect, useState } from "react";
import {
  Archive,
  Check,
  Clock,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FolderPlus,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Loader2,
  Rows3,
  Search,
  Sparkles,
} from "lucide-react";
import type { LibraryFile, LibraryListing } from "@opencrew/contracts";
import { Avatar, Badge, Button, Card, EmptyState, Input, Modal } from "../components/ui";
import { Section3DIcon, SubSectionIcon } from "../components/Bevel3DIcons";
import { cx, formatBytes, safeHref, timeAgo } from "../lib/format";
import { useStore } from "../lib/store";

function badgeColors(ext: string, category: LibraryFile["category"]): string {
  if (category === "spreadsheet" || ext === "XLSX" || ext === "CSV") return "bg-emerald-500 text-white";
  if (ext === "PDF") return "bg-rose-500 text-white";
  if (category === "document") return "bg-sky-500 text-white";
  if (category === "code") return "bg-amber-500 text-black";
  if (category === "media") return "bg-fuchsia-500 text-white";
  return "bg-violet-500 text-white";
}

export function LibraryView() {
  const store = useStore();
  const [listing, setListing] = useState<LibraryListing | null>(null);
  const [loading, setLoading] = useState(false);
  const [smartFilter, setSmartFilter] = useState<"all" | "recent" | "unfoldered">("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [selectedAgentId, setSelectedAgentId] = useState<string>("");
  const [query, setQuery] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "compact" | "list">("grid");
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [previewFile, setPreviewFile] = useState<LibraryFile | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");

  const activeCategory = categoryFilter !== "all" ? categoryFilter : smartFilter;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await store.request<LibraryListing>({
        type: "library.list",
        category: activeCategory,
        agentId: selectedAgentId || undefined,
        query: query || undefined,
      });
      setListing(data);
    } finally {
      setLoading(false);
    }
  }, [store, activeCategory, selectedAgentId, query]);

  useEffect(() => {
    if (store.connected) void load();
  }, [store.connected, load]);

  const openFile = async (file: LibraryFile) => {
    if (selectMode) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(file.id)) next.delete(file.id);
        else next.add(file.id);
        return next;
      });
      return;
    }
    setPreviewFile(file);
    setPreviewText(null);
    if (file.category === "document" || file.category === "code" || file.category === "spreadsheet") {
      if (file.source === "workspace" && file.ext !== "PDF" && file.ext !== "XLSX") {
        const res = await store.request<{ content: string } | null>({
          type: "workspace.read",
          agentId: file.agentId,
          path: file.path,
        }).catch(() => null);
        if (res?.content) setPreviewText(res.content);
      }
    }
  };

  const createFolder = async () => {
    const targetAgent = selectedAgentId || store.agents[0]?.id;
    if (!targetAgent || !newFolderName.trim()) return;
    await store.request({ type: "library.folder", agentId: targetAgent, name: newFolderName.trim() });
    setNewFolderName("");
    setFolderModalOpen(false);
    store.pushToast("success", "Folder created in workspace.");
    void load();
  };

  const counts = listing?.counts ?? { all: 0, recent: 0, unfoldered: 0, image: 0, document: 0, spreadsheet: 0, code: 0, media: 0, other: 0 };
  const files = listing?.files ?? [];

  const titleLabel = selectedAgentId
    ? `${store.agents.find((a) => a.id === selectedAgentId)?.name ?? "Agent"} files`
    : smartFilter === "recent"
      ? "Recent"
      : smartFilter === "unfoldered"
        ? "Not in a folder"
        : "All files";

  return (
    <div className="h-full flex min-w-0 bg-transparent">
      {/* Left Library sidebar */}
      <aside className="w-60 shrink-0 border-r bevel-panel p-3 flex flex-col gap-4">
        <div className="flex items-center gap-2.5 px-1">
          <Section3DIcon name="library" size="sm" active />
          <div>
            <h1 className="text-sm font-semibold text-ink-100">Library</h1>
            <p className="text-[11px] text-ink-400">{counts.all} workspace items</p>
          </div>
        </div>
        <div className="relative">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search library"
            className="pl-8 h-8 text-xs"
          />
        </div>

        <div className="space-y-0.5">
          <SidebarButton
            icon={<SubSectionIcon name="all" size="sm" active={!selectedAgentId && smartFilter === "all"} />}
            label="All files"
            count={counts.all}
            active={!selectedAgentId && smartFilter === "all"}
            onClick={() => { setSelectedAgentId(""); setSmartFilter("all"); setCategoryFilter("all"); }}
          />
          <SidebarButton
            icon={<SubSectionIcon name="recent" size="sm" active={!selectedAgentId && smartFilter === "recent"} />}
            label="Recent"
            count={counts.recent}
            active={!selectedAgentId && smartFilter === "recent"}
            onClick={() => { setSelectedAgentId(""); setSmartFilter("recent"); setCategoryFilter("all"); }}
          />
          <SidebarButton
            icon={<SubSectionIcon name="unfoldered" size="sm" active={!selectedAgentId && smartFilter === "unfoldered"} />}
            label="Not in a folder"
            count={counts.unfoldered}
            active={!selectedAgentId && smartFilter === "unfoldered"}
            onClick={() => { setSelectedAgentId(""); setSmartFilter("unfoldered"); setCategoryFilter("all"); }}
          />
        </div>

        <div className="flex-1 overflow-y-auto space-y-1">
          <div className="px-2 py-1 flex items-center justify-between text-[11px] font-medium text-ink-300">
            <span className="inline-flex items-center gap-1.5">
              <SubSectionIcon name="teammates" size="xs" />
              <span>Agents</span>
            </span>
            <button onClick={() => setFolderModalOpen(true)} className="hover:text-ink-100" title="New workspace folder">
              <FolderPlus size={13} />
            </button>
          </div>
          {(listing?.byAgent ?? []).map((entry) => (
            <button
              key={entry.agentId}
              onClick={() => { setSelectedAgentId(entry.agentId); setSmartFilter("all"); }}
              className={cx(
                "w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs transition-colors",
                selectedAgentId === entry.agentId ? "bg-ink-800 text-ink-100" : "text-ink-300 hover:bg-ink-800/50",
              )}
            >
              <Avatar value={entry.avatar} size={20} color={entry.color} />
              <span className="flex-1 text-left truncate">{entry.name}</span>
              <span className="text-[11px] text-ink-500">{entry.count}</span>
            </button>
          ))}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 shrink-0 px-6 flex items-center justify-between border-b border-ink-800">
          <div className="flex items-center gap-2.5">
            <h1 className="text-base font-semibold text-ink-100">{titleLabel}</h1>
            {loading && <Loader2 size={14} className="animate-spin text-ink-400" />}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setFolderModalOpen(true)}
              className="h-8 w-8 rounded-lg border border-ink-800 bg-ink-900 hover:bg-ink-800 flex items-center justify-center text-ink-300"
              title="New folder"
            >
              <FolderPlus size={14} />
            </button>
            <div className="inline-flex rounded-lg border border-ink-800 bg-ink-900 p-0.5">
              <button
                onClick={() => setViewMode("grid")}
                className={cx("h-7 w-7 rounded flex items-center justify-center", viewMode === "grid" ? "bg-ink-800 text-ink-100" : "text-ink-400")}
                title="Grid view"
              >
                <LayoutGrid size={13} />
              </button>
              <button
                onClick={() => setViewMode("compact")}
                className={cx("h-7 w-7 rounded flex items-center justify-center", viewMode === "compact" ? "bg-ink-800 text-ink-100" : "text-ink-400")}
                title="Compact view"
              >
                <Rows3 size={13} />
              </button>
              <button
                onClick={() => setViewMode("list")}
                className={cx("h-7 w-7 rounded flex items-center justify-center", viewMode === "list" ? "bg-ink-800 text-ink-100" : "text-ink-400")}
                title="List view"
              >
                <List size={13} />
              </button>
            </div>
            <Button
              size="sm"
              variant={selectMode ? "primary" : "secondary"}
              onClick={() => {
                setSelectMode((v) => !v);
                setSelectedIds(new Set());
              }}
            >
              {selectMode ? `Done (${selectedIds.size})` : "Select"}
            </Button>
          </div>
        </header>

        {/* Category Filter Tabs matching Page 5 */}
        <div className="px-6 py-3 flex items-center gap-2 border-b border-ink-800/60 overflow-x-auto">
          {[
            { id: "all", label: "All", icon: "all" as const, count: counts.all },
            { id: "image", label: "Images", icon: "image" as const, count: counts.image },
            { id: "document", label: "Documents", icon: "document" as const, count: counts.document },
            { id: "spreadsheet", label: "Spreadsheets", icon: "spreadsheet" as const, count: counts.spreadsheet },
            { id: "code", label: "Code", icon: "code" as const, count: counts.code },
            { id: "media", label: "Media", icon: "media" as const, count: counts.media },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setCategoryFilter(tab.id)}
              className={cx(
                "px-2.5 h-7 rounded-full text-xs flex items-center gap-1.5 transition-colors shrink-0",
                categoryFilter === tab.id ? "bg-ink-800 text-ink-100 font-medium" : "text-ink-400 hover:text-ink-200 hover:bg-ink-900",
              )}
            >
              <SubSectionIcon name={tab.icon} size="xs" active={categoryFilter === tab.id} />
              <span>{tab.label}</span>
              <span className="text-[11px] text-ink-500">{tab.count}</span>
            </button>
          ))}
        </div>

        {/* File Grid / List */}
        <div className="flex-1 overflow-y-auto p-6">
          {files.length === 0 ? (
            <EmptyState
              icon={<Section3DIcon name="library" size="lg" active />}
              title="No files here yet"
              body="Files and images created or attached in agent workspaces appear in your Library automatically."
            />
          ) : viewMode === "list" ? (
            <Card className="divide-y divide-ink-800/70">
              {files.map((file) => (
                <button
                  key={file.id}
                  onClick={() => void openFile(file)}
                  className="w-full px-4 py-2.5 flex items-center gap-3 text-left hover:bg-ink-800/40"
                >
                  {selectMode && (
                    <span className={cx("h-4 w-4 rounded border flex items-center justify-center", selectedIds.has(file.id) ? "bg-[var(--color-accent)] border-[var(--color-accent)] text-white" : "border-ink-600")}>
                      {selectedIds.has(file.id) && <Check size={11} />}
                    </span>
                  )}
                  <span className={cx("px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wider", badgeColors(file.ext, file.category))}>
                    {file.ext}
                  </span>
                  <span className="flex-1 text-sm text-ink-100 truncate">{file.name}</span>
                  <span className="text-xs text-ink-400">{file.agentName}</span>
                  <span className="text-xs text-ink-500 font-mono w-20 text-right">{formatBytes(file.size)}</span>
                  <span className="text-xs text-ink-500 w-24 text-right">{timeAgo(file.modifiedAt)}</span>
                </button>
              ))}
            </Card>
          ) : (
            <div className={cx("grid gap-4", viewMode === "compact" ? "grid-cols-2 sm:grid-cols-3 md:grid-cols-5" : "grid-cols-2 sm:grid-cols-3 md:grid-cols-4")}>
              {files.map((file) => {
                const selected = selectedIds.has(file.id);
                const previewHref = safeHref(file.previewUrl);
                return (
                  <button
                    key={file.id}
                    onClick={() => void openFile(file)}
                    className={cx(
                      "group text-left rounded-xl border bg-ink-900 overflow-hidden transition-colors flex flex-col",
                      selected ? "border-[var(--color-accent)] ring-1 ring-[var(--color-accent)]/40" : "border-ink-800 hover:border-ink-600",
                    )}
                  >
                    <div className={cx("relative w-full bg-ink-800/60 flex items-center justify-center overflow-hidden", viewMode === "compact" ? "h-28" : "h-36")}>
                      {file.category === "image" && previewHref ? (
                        <img src={previewHref} alt={file.name} className="w-full h-full object-cover" loading="lazy" />
                      ) : (
                        <div className="flex flex-col items-center gap-2">
                          <span className={cx("px-2.5 py-1 rounded-md text-xs font-bold tracking-wider shadow-sm", badgeColors(file.ext, file.category))}>
                            {file.ext}
                          </span>
                          <span className="text-[11px] text-ink-400">{formatBytes(file.size)}</span>
                        </div>
                      )}
                      {selectMode && (
                        <span className={cx("absolute top-2 right-2 h-5 w-5 rounded-full border flex items-center justify-center", selected ? "bg-[var(--color-accent)] border-[var(--color-accent)] text-white" : "bg-ink-950/80 border-ink-600")}>
                          {selected && <Check size={12} />}
                        </span>
                      )}
                    </div>
                    <div className="p-3 space-y-1">
                      <div className="text-xs font-medium text-ink-100 truncate">{file.name}</div>
                      <div className="flex items-center gap-1.5 text-[11px] text-ink-400">
                        <span className="truncate">{file.agentName}</span>
                        {file.folder && <span className="text-ink-500 truncate">· {file.folder}</span>}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Preview Modal */}
      <Modal open={Boolean(previewFile)} onClose={() => setPreviewFile(null)} title={previewFile?.name ?? "File preview"} width="max-w-2xl">
        {previewFile && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs text-ink-400">
              <div className="flex items-center gap-2">
                <Avatar value={previewFile.agentAvatar} size={20} color={previewFile.agentColor} />
                <span>{previewFile.agentName}</span>
                <span>·</span>
                <span className="font-mono">{previewFile.path}</span>
              </div>
              {safeHref(previewFile.previewUrl) && (
                <a
                  href={safeHref(previewFile.previewUrl)}
                  download={previewFile.name}
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1.5 px-3 h-7 rounded-lg bg-ink-800 hover:bg-ink-700 text-ink-100"
                >
                  <Download size={12} /> Download
                </a>
              )}
            </div>

            {previewFile.category === "image" && safeHref(previewFile.previewUrl) && (
              <div className="rounded-xl overflow-hidden border border-ink-800 bg-ink-950 flex items-center justify-center max-h-[60vh]">
                <img src={safeHref(previewFile.previewUrl)} alt={previewFile.name} className="max-w-full max-h-[60vh] object-contain" />
              </div>
            )}

            {previewFile.category === "media" && safeHref(previewFile.previewUrl) && (
              previewFile.mime.startsWith("audio/") ? (
                <audio controls src={safeHref(previewFile.previewUrl)} className="w-full" />
              ) : (
                <video controls src={safeHref(previewFile.previewUrl)} className="w-full rounded-xl max-h-[55vh]" />
              )
            )}

            {previewText !== null && (
              <pre className="p-4 rounded-xl bg-ink-950 border border-ink-800 text-xs font-mono text-ink-200 max-h-[55vh] overflow-auto whitespace-pre-wrap">
                {previewText}
              </pre>
            )}

            {previewFile.category !== "image" && previewFile.category !== "media" && previewText === null && (
              <div className="py-10 text-center text-xs text-ink-400 border border-dashed border-ink-800 rounded-xl">
                {previewFile.ext} file ({formatBytes(previewFile.size)}). Click Download to open locally.
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* New folder modal */}
      <Modal open={folderModalOpen} onClose={() => setFolderModalOpen(false)} title="New workspace folder" width="max-w-sm">
        <div className="space-y-4">
          <div>
            <label className="text-xs font-medium text-ink-300">Folder name</label>
            <Input
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="reports"
              className="mt-1.5"
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setFolderModalOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => void createFolder()} disabled={!newFolderName.trim()}>
              Create
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function SidebarButton({
  icon,
  label,
  count,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cx(
        "w-full flex items-center gap-2.5 px-2 h-8 rounded-lg text-xs transition-colors",
        active ? "bg-ink-800 text-ink-100 font-medium" : "text-ink-300 hover:bg-ink-800/50",
      )}
    >
      {icon}
      <span className="flex-1 text-left">{label}</span>
      <span className="text-[11px] text-ink-500">{count}</span>
    </button>
  );
}
