"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { UploadSimple } from "@phosphor-icons/react";
import { ApiError, api } from "@/lib/api";
import type { MediaAsset, MediaKind } from "@/lib/types";
import { Button, DeleteButton, EmptyState, ErrorNote, InAppBrowserNote, Skeleton, Toast, UploadProgress, cn } from "@/components/ui";
import { VideoThumb } from "@/components/MediaPicker";
import { ACCEPT_ALL, readableSize, uploadFiles } from "@/lib/uploads";

const kinds: { value: MediaKind | "all"; label: string }[] = [
  { value: "all", label: "Everything" },
  { value: "image", label: "Images" },
  { value: "video", label: "Videos" },
  { value: "document", label: "Files" },
];

export default function MediaLibraryPage() {
  const [items, setItems] = useState<MediaAsset[] | null>(null);
  const [kind, setKind] = useState<MediaKind | "all">("all");
  const [error, setError] = useState<string | null>(null);
  /** 0 to 1 while an upload runs, null otherwise. */
  const [progress, setProgress] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  /** The video playing in its card: while hovered with a mouse, or toggled by tap or keyboard. */
  const [previewing, setPreviewing] = useState<string | null>(null);

  const load = useCallback(() => {
    api
      .get<{ items: MediaAsset[] }>(`/admin/media?limit=100${kind === "all" ? "" : `&kind=${kind}`}`)
      .then((r) => setItems(r.items))
      .catch((e: ApiError) => setError(e.message));
  }, [kind]);

  useEffect(load, [load]);

  async function upload(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []);
    // Cleared so that choosing the same file again, after an error or a cancel, still counts as a change.
    input.value = "";
    if (!files.length) return;
    const controller = (abort.current = new AbortController());
    setProgress(0);
    setError(null);
    try {
      const items = await uploadFiles(files, "media", setProgress, controller.signal);
      setToast(`${items.length} ${items.length === 1 ? "file" : "files"} uploaded.`);
      load();
    } catch (e) {
      if (controller.signal.aborted) setToast("Upload cancelled.");
      else setError((e as Error).message);
      load(); // a selection can stop partway, after some files are already in
    } finally {
      abort.current = null;
      setProgress(null);
    }
  }

  async function remove(asset: MediaAsset) {
    setItems((list) => list?.filter((a) => a._id !== asset._id) ?? null);
    try {
      await api.del(`/admin/media/${asset._id}`);
      setToast("File deleted.");
    } catch (e) {
      setError((e as ApiError).message);
      load();
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-wide uppercase">Media library</h1>
          <p className="mt-1.5 max-w-[68ch] text-sm text-muted">
            Every image, video and file on the website. Deleting a file here does not remove it from a page that still uses it, so
            replace it on the page first. Videos: MP4, WebM or MOV, up to 100MB each (the Cloudinary free plan&apos;s limit).
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-[--radius-control] bg-ink px-4 py-2 text-sm font-medium text-cream transition-colors duration-150 hover:bg-ink/90">
          <UploadSimple size={16} weight="bold" />
          {progress !== null ? `Uploading… ${Math.round(progress * 100)}%` : "Upload files"}
          <input type="file" multiple accept={ACCEPT_ALL} className="sr-only" disabled={progress !== null} onChange={(e) => upload(e.currentTarget)} />
        </label>
      </header>

      <InAppBrowserNote />

      {progress !== null && (
        <div className="flex items-center gap-3">
          <UploadProgress value={progress} />
          <Button type="button" size="sm" variant="ghost" className="shrink-0" onClick={() => abort.current?.abort()}>
            Cancel upload
          </Button>
        </div>
      )}

      {error && <ErrorNote title={error} />}

      <div className="flex gap-1 self-start rounded-[--radius-control] border border-line bg-surface p-1">
        {kinds.map((k) => (
          <button
            key={k.value}
            type="button"
            onClick={() => setKind(k.value)}
            aria-pressed={kind === k.value}
            className={cn(
              "rounded-[6px] px-3 py-1.5 text-[13px] transition-colors duration-150",
              kind === k.value ? "bg-ink text-cream" : "text-muted hover:bg-sand/35 hover:text-ink",
            )}
          >
            {k.label}
          </button>
        ))}
      </div>

      {!items && (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="aspect-[4/5]" />
          ))}
        </ul>
      )}

      {items && items.length === 0 && (
        <EmptyState title="Nothing here yet" description="Upload images, videos or a CV and they will be listed here." />
      )}

      {items && items.length > 0 && (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((asset) => (
            <li key={asset._id} className="flex flex-col overflow-hidden rounded-[--radius-panel] border border-line bg-surface">
              <div className="aspect-[4/3] bg-sand/25">
                {asset.kind === "image" ? (
                  /* eslint-disable-next-line @next/next/no-img-element -- CMS media from an arbitrary host */
                  <img src={asset.url} alt={asset.alt ?? ""} className="size-full object-cover" loading="lazy" />
                ) : asset.kind === "video" ? (
                  <button
                    type="button"
                    onClick={() => setPreviewing((current) => (current === asset._id ? null : asset._id))}
                    onPointerEnter={(e) => e.pointerType === "mouse" && setPreviewing(asset._id)}
                    onPointerLeave={(e) => e.pointerType === "mouse" && setPreviewing(null)}
                    aria-pressed={previewing === asset._id}
                    aria-label={`${previewing === asset._id ? "Stop preview of" : "Preview"} ${asset.originalName}`}
                    className="block size-full"
                  >
                    <VideoThumb url={asset.url} name={asset.originalName} playing={previewing === asset._id} className="size-full" />
                  </button>
                ) : (
                  <span className="flex size-full items-center justify-center font-mono text-[11px] text-muted">PDF</span>
                )}
              </div>
              <div className="flex flex-1 flex-col gap-1 p-3">
                <p className="truncate text-[13px] font-medium" title={asset.originalName}>
                  {asset.originalName}
                </p>
                <p className="font-mono text-[11px] text-muted">
                  {readableSize(asset.size)}
                  {asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ""}
                </p>
                <div className="mt-auto flex items-center justify-between gap-2 pt-2">
                  <a href={asset.url} target="_blank" rel="noreferrer" className="text-[12px] text-muted underline-offset-2 hover:text-ink hover:underline">
                    Open
                  </a>
                  <DeleteButton onConfirm={() => remove(asset)} />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {toast && <Toast message={toast} onDone={() => setToast(null)} />}
    </div>
  );
}
