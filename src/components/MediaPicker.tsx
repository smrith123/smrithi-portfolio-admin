"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Play, Trash, UploadSimple, VideoCamera, X } from "@phosphor-icons/react";
import { ApiError, api } from "@/lib/api";
import type { MediaAsset, MediaKind } from "@/lib/types";
import { Button, EmptyState, ErrorNote, InAppBrowserNote, Skeleton, UploadProgress, cn } from "./ui";
import { ACCEPT, playableVideo, readableSize, uploadFiles, videoPoster } from "@/lib/uploads";

/**
 * One dialog for picking a file: upload a new one, reuse something already in
 * the library, or delete one from it. Native <dialog> gives focus trapping,
 * Escape-to-close and the backdrop for free.
 */
export function MediaPicker({
  open,
  kind = "image",
  folder = "media",
  onClose,
  onSelect,
}: {
  open: boolean;
  kind?: MediaKind;
  folder?: string;
  onClose: () => void;
  onSelect: (asset: MediaAsset) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [assets, setAssets] = useState<MediaAsset[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** 0 to 1 while an upload runs, null otherwise. */
  const [progress, setProgress] = useState<number | null>(null);
  const uploading = progress !== null;
  const abort = useRef<AbortController | null>(null);
  /** The file waiting for delete confirmation, shown in the footer. */
  const [confirming, setConfirming] = useState<MediaAsset | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /** The video playing in its card: one at a time, while hovered, focused or toggled on touch. */
  const [previewing, setPreviewing] = useState<string | null>(null);

  const load = useCallback(() => {
    setAssets(null);
    setError(null);
    setNotice(null);
    setConfirming(null);
    setPreviewing(null);
    api
      .get<{ items: MediaAsset[] }>(`/admin/media?kind=${kind}&limit=100`)
      .then((r) => setAssets(r.items))
      .catch((e: ApiError) => setError(e.message));
  }, [kind]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      load();
    }
    if (!open && dialog.open) dialog.close();
  }, [open, load]);

  async function upload(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []);
    // Cleared so that choosing the same file again, after an error or a cancel, still counts as a change.
    input.value = "";
    if (!files.length) return;
    const controller = (abort.current = new AbortController());
    setProgress(0);
    setError(null);
    setNotice(null);
    try {
      const items = await uploadFiles(files, folder, setProgress, controller.signal);
      if (items[0]) onSelect(items[0]);
      onClose();
    } catch (e) {
      if (controller.signal.aborted) setNotice("Upload cancelled.");
      else setError((e as Error).message);
    } finally {
      abort.current = null;
      setProgress(null);
    }
  }

  async function remove(asset: MediaAsset) {
    setDeleting(true);
    setError(null);
    try {
      await api.del(`/admin/media/${asset._id}`);
      setAssets((list) => list?.filter((a) => a._id !== asset._id) ?? list);
      setNotice(`Deleted ${asset.originalName}.`);
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setDeleting(false);
      setConfirming(null);
    }
  }

  const accept = ACCEPT[kind];

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      // Escape backs out of a pending delete first, and only then closes the dialog.
      onCancel={(e) => {
        if (confirming) {
          e.preventDefault();
          setConfirming(null);
        }
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[min(880px,92vw)] rounded-[--radius-panel] border border-line bg-cream p-0 text-ink backdrop:bg-ink/40"
    >
      <header className="flex items-center justify-between border-b border-line px-5 py-3.5">
        <h2 className="font-display text-[15px] font-bold tracking-wide uppercase">
          {kind === "document" ? "Choose a file" : `Choose ${kind === "video" ? "a video" : "an image"}`}
        </h2>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 text-muted transition-colors hover:text-ink">
          <X size={18} weight="bold" />
        </button>
      </header>

      <div className="flex flex-col gap-4 p-5">
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-[--radius-control] border border-dashed border-line bg-surface px-4 py-6 text-sm font-medium text-ink transition-colors duration-150 hover:border-ink/40 hover:bg-sand/25">
          <UploadSimple size={17} weight="bold" />
          {progress !== null ? `Uploading… ${Math.round(progress * 100)}%` : "Upload a new file"}
          <input type="file" accept={accept} className="sr-only" disabled={uploading} onChange={(e) => upload(e.currentTarget)} />
        </label>
        {progress !== null && (
          <div className="flex items-center gap-3">
            <UploadProgress value={progress} />
            <Button type="button" size="sm" variant="ghost" className="shrink-0" onClick={() => abort.current?.abort()}>
              Cancel upload
            </Button>
          </div>
        )}
        <InAppBrowserNote />
        {kind === "video" && !uploading && (
          <p className="-mt-2 text-[12px] text-muted">MP4, WebM or MOV, up to 100MB each (the Cloudinary free plan&apos;s limit).</p>
        )}

        {error && <ErrorNote title={error} />}
        {notice && !error && <p className="rounded-[--radius-control] bg-mint px-3 py-2 text-[13px]">{notice}</p>}

        <div className="max-h-[46vh] overflow-y-auto">
          {!assets && (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="aspect-square" />
              ))}
            </div>
          )}

          {assets && assets.length === 0 && (
            <EmptyState title="Nothing here yet" description="Upload your first file and it will appear in this library." />
          )}

          {assets && assets.length > 0 && (
            <ul className={cn("grid gap-3", kind === "video" ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-3 sm:grid-cols-4")}>
              {assets.map((asset) => (
                <li
                  key={asset._id}
                  className="group relative"
                  // Mouse hover only: a tap also fires pointer events, and would start and stop at once with the Preview toggle.
                  onPointerEnter={(e) => asset.kind === "video" && e.pointerType === "mouse" && setPreviewing(asset._id)}
                  onPointerLeave={(e) => asset.kind === "video" && e.pointerType === "mouse" && setPreviewing(null)}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(asset);
                      onClose();
                    }}
                    onFocus={() => asset.kind === "video" && setPreviewing(asset._id)}
                    onBlur={() => asset.kind === "video" && setPreviewing(null)}
                    title={asset.originalName}
                    className={cn(
                      "relative block w-full overflow-hidden rounded-[--radius-control] border bg-surface",
                      asset.kind === "video" ? "text-left" : "aspect-square",
                      "transition-[border-color,opacity] duration-150",
                      confirming?._id === asset._id ? "border-brick opacity-60" : "border-line hover:border-ink",
                    )}
                  >
                    {asset.kind === "image" ? (
                      /* eslint-disable-next-line @next/next/no-img-element -- library thumbnails, arbitrary remote hosts */
                      <img src={asset.url} alt="" className="size-full object-cover" loading="lazy" />
                    ) : asset.kind === "video" ? (
                      <VideoTile asset={asset} playing={open && previewing === asset._id} />
                    ) : (
                      <span className="flex size-full items-center justify-center px-2 text-center font-mono text-[11px] break-all text-muted">
                        {asset.originalName}
                      </span>
                    )}
                  </button>
                  {/* Touch screens have no hover, so they get a toggle instead. A sibling of the select button: buttons can't nest. */}
                  {asset.kind === "video" && (
                    <button
                      type="button"
                      onClick={() => setPreviewing((current) => (current === asset._id ? null : asset._id))}
                      aria-pressed={previewing === asset._id}
                      aria-label={`${previewing === asset._id ? "Stop preview of" : "Preview"} ${asset.originalName}`}
                      className="absolute top-2 left-2 hidden items-center rounded-[--radius-control] border border-line bg-surface/95 px-2 py-1 text-[11px] font-medium text-ink [@media(hover:none)]:flex"
                    >
                      {previewing === asset._id ? "Stop" : "Preview"}
                    </button>
                  )}
                  {/* A sibling, not a child, of the select button: buttons can't nest. Shown on hover or
                      focus with a pointer, always on touch screens, which have no hover. */}
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setNotice(null);
                      setConfirming(asset);
                    }}
                    aria-label={`Delete ${asset.originalName}`}
                    title="Delete from the library"
                    disabled={deleting}
                    className={cn(
                      "absolute top-2 right-2 flex size-8 items-center justify-center rounded-[--radius-control] border border-line bg-surface/95 text-muted",
                      "transition-[color,opacity] duration-150 hover:text-brick focus-visible:opacity-100",
                      "opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100",
                      confirming?._id === asset._id && "text-brick opacity-100",
                    )}
                  >
                    <Trash size={15} weight="bold" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {confirming ? (
        <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-line px-5 py-3">
          <p role="alert" className="min-w-0 text-[13px] text-ink">
            Delete <span className="font-mono break-all">{confirming.originalName}</span>? It is removed for good.
          </p>
          <div className="ml-auto flex shrink-0 gap-2">
            <Button type="button" variant="ghost" onClick={() => setConfirming(null)} disabled={deleting}>
              Keep it
            </Button>
            <Button type="button" variant="danger" onClick={() => remove(confirming)} busy={deleting}>
              {deleting ? "Deleting" : "Delete"}
            </Button>
          </div>
        </footer>
      ) : (
        <footer className="flex justify-end border-t border-line px-5 py-3">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </footer>
      )}
    </dialog>
  );
}

/**
 * A video's Cloudinary poster frame, with the video itself, muted and looping, laid over
 * it while `playing`: it only loads then. An icon and the name stand in when there is no poster.
 * The poster stays mounted and the video ignores the pointer: swapping out the element under
 * the mouse leaves Chrome without a hover target, and the parent's pointerleave never fires.
 */
export function VideoThumb({ url, name, playing, className = "aspect-[5/3]" }: { url: string; name: string; playing: boolean; className?: string }) {
  const poster = videoPoster(url);
  const playable = playableVideo(url);
  const [posterFailed, setPosterFailed] = useState(false);

  return (
    <span className={cn("relative block bg-sand/30", className)}>
      {playing && (
        <video
          poster={poster ?? undefined}
          preload="none"
          autoPlay
          muted
          loop
          playsInline
          className="pointer-events-none absolute inset-0 z-10 size-full object-cover"
        >
          {/* The H.264 copy plays in every browser; the original stands in until Cloudinary has made it. */}
          {playable !== url && <source src={playable} type="video/mp4" />}
          <source src={url} />
        </video>
      )}
      {poster && !posterFailed ? (
        /* eslint-disable-next-line @next/next/no-img-element -- a still made by Cloudinary, not a Next-optimised image */
        <img src={poster} alt="" loading="lazy" onError={() => setPosterFailed(true)} className="size-full object-cover" />
      ) : (
        <span className="flex size-full flex-col items-center justify-center gap-1.5 px-3 text-muted">
          <VideoCamera size={22} weight="duotone" />
          <span className="line-clamp-2 text-center font-mono text-[11px] break-all">{name}</span>
        </span>
      )}
      {!playing && (
        <span aria-hidden className="absolute bottom-2 left-2 flex size-6 items-center justify-center rounded-full bg-ink/65 text-cream">
          <Play size={11} weight="fill" />
        </span>
      )}
    </span>
  );
}

/** A library video in the picker: its poster (playing while previewed), name and size. */
function VideoTile({ asset, playing }: { asset: MediaAsset; playing: boolean }) {
  return (
    <>
      <VideoThumb url={asset.url} name={asset.originalName} playing={playing} />
      <span className="block px-2.5 py-2">
        <span className="block truncate text-[12px] font-medium text-ink">{asset.originalName}</span>
        <span className="block font-mono text-[11px] text-muted">
          {readableSize(asset.size)}
          {asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ""}
        </span>
      </span>
    </>
  );
}
