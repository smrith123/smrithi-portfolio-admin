"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Image as ImageIcon, Plus, Trash } from "@phosphor-icons/react";
import { MediaPicker, VideoThumb } from "@/components/MediaPicker";
import { Button, Field, Input, Textarea, cn } from "@/components/ui";
import { linesToText, textToLines } from "@/lib/heading";
import type { Cta, HeadingLine, MediaAsset, MediaKind } from "@/lib/types";

/* ---------------------------- visibility field ----------------------------- */

/**
 * Show / hide for an optional home section. It is part of the section's own
 * content, so it saves with the Save bar like every other field.
 */
export function VisibilityField({ visible, onChange }: { visible: boolean; onChange: (visible: boolean) => void }) {
  const option = (value: boolean, label: string) => (
    <button
      type="button"
      aria-pressed={visible === value}
      onClick={() => onChange(value)}
      className={cn(
        "rounded-[--radius-control] px-4 py-1.5 text-[13px] font-medium transition-colors duration-150",
        visible === value ? "bg-ink text-cream" : "text-muted hover:bg-sand/35 hover:text-ink",
      )}
    >
      {label}
    </button>
  );

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div role="group" aria-label="Section visibility" className="inline-flex gap-1 rounded-[--radius-control] border border-line bg-cream p-1">
        {option(true, "Show")}
        {option(false, "Hide")}
      </div>
      <p className="text-[13px] text-muted">
        {visible
          ? "Shown on the home page."
          : "Hidden from the public site. Everything below is kept, so showing it again restores it as it was."}
      </p>
    </div>
  );
}

/* ------------------------------- image field ------------------------------- */

export function ImageField({
  label,
  value,
  onChange,
  hint,
  folder = "media",
  aspect = "aspect-[4/3]",
  arch = false,
}: {
  label: string;
  value: string;
  /**
   * One call per pick, with the whole asset for fields that also need its
   * dimensions. Never split this into two callbacks: inside an ItemList both
   * would update the same snapshot of the list, and the second would erase the first.
   */
  onChange: (url: string, asset: MediaAsset) => void;
  hint?: string;
  folder?: string;
  aspect?: string;
  /**
   * Preview as the website's Career arch shows it: the site's sage arch with the
   * image whole and standing on its base, so a background or a bad fit shows here too.
   */
  arch?: boolean;
}) {
  const [picking, setPicking] = useState(false);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <span className="text-[13px] font-medium text-ink">{label}</span>
      <div className="flex min-w-0 items-start gap-3">
        <div
          className={cn(
            "shrink-0",
            // #8b9e8a is the website's sage, not an admin colour. Unclipped like the site's arch,
            // so a picture's corners show over the curve here exactly as they do there.
            arch ? "aspect-[666/630] w-40 rounded-t-full bg-[#8b9e8a]" : cn("w-28 overflow-hidden rounded-[--radius-control] border border-line bg-sand/25", aspect),
          )}
        >
          {value ? (
            /* eslint-disable-next-line @next/next/no-img-element -- CMS media from an arbitrary host */
            <img src={value} alt="" className={cn("size-full", arch ? "object-contain object-bottom" : "object-cover")} />
          ) : (
            <span className="flex size-full items-center justify-center text-muted">
              <ImageIcon size={20} />
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-col items-start gap-2">
          <Button type="button" size="sm" onClick={() => setPicking(true)}>
            {value ? "Replace image" : "Choose image"}
          </Button>
          {hint && <span className="text-[12px] text-muted">{hint}</span>}
          {value && <span className="max-w-full truncate font-mono text-[11px] text-muted">{value.split("/").pop()}</span>}
        </div>
      </div>
      <MediaPicker
        open={picking}
        kind="image"
        folder={folder}
        onClose={() => setPicking(false)}
        onSelect={(asset) => onChange(asset.url, asset)}
      />
    </div>
  );
}

/* -------------------------------- file field ------------------------------- */

export function FileField({
  label,
  value,
  onChange,
  kind,
  hint,
  folder,
}: {
  label: string;
  value: string;
  onChange: (url: string) => void;
  kind: MediaKind;
  hint?: string;
  folder: string;
}) {
  const [picking, setPicking] = useState(false);
  const chosen = value && value !== "#";

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <span className="text-[13px] font-medium text-ink">{label}</span>
      {kind === "video" && chosen && <VideoPreview key={value} url={value} />}
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <Button type="button" size="sm" onClick={() => setPicking(true)}>
          {chosen ? "Replace file" : "Upload file"}
        </Button>
        {chosen ? (
          <a href={value} target="_blank" rel="noreferrer" className="max-w-full truncate font-mono text-[12px] text-muted underline hover:text-ink">
            {value.split("/").pop()}
          </a>
        ) : (
          <span className="text-[12px] text-muted">No file yet</span>
        )}
        {chosen && (
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange("#")}>
            Remove
          </Button>
        )}
      </div>
      {hint && <span className="text-[12px] text-muted">{hint}</span>}
      <MediaPicker open={picking} kind={kind} folder={folder} onClose={() => setPicking(false)} onSelect={(a) => onChange(a.url)} />
    </div>
  );
}

/** The chosen video's poster: hovering plays it in place; the button does the same on touch screens and keyboards. */
function VideoPreview({ url }: { url: string }) {
  const [playing, setPlaying] = useState(false);

  return (
    <div className="flex flex-wrap items-end gap-3">
      <span
        className="block w-48 overflow-hidden rounded-[--radius-control] border border-line"
        onPointerEnter={(e) => e.pointerType === "mouse" && setPlaying(true)}
        onPointerLeave={(e) => e.pointerType === "mouse" && setPlaying(false)}
      >
        <VideoThumb url={url} name={url.split("/").pop() ?? "video"} playing={playing} />
      </span>
      <Button type="button" size="sm" variant="ghost" aria-pressed={playing} onClick={() => setPlaying((p) => !p)}>
        {playing ? "Stop preview" : "Play preview"}
      </Button>
    </div>
  );
}

/* ------------------------------ heading field ------------------------------ */

export function HeadingField({
  label = "Heading",
  value,
  onChange,
  rows = 3,
  error,
}: {
  label?: string;
  value: HeadingLine[];
  onChange: (lines: HeadingLine[]) => void;
  rows?: number;
  error?: string;
}) {
  return (
    <Field label={label} hint="One line per row. Wrap words in *asterisks* to colour them pink." error={error}>
      <Textarea rows={rows} value={linesToText(value)} onChange={(e) => onChange(textToLines(e.target.value))} spellCheck={false} />
    </Field>
  );
}

/* -------------------------------- cta field -------------------------------- */

export function CtaField({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: Cta;
  onChange: (cta: Cta) => void;
  hint?: string;
}) {
  return (
    <fieldset className="flex flex-col gap-3 rounded-[--radius-control] border border-line p-4">
      <legend className="px-1 text-[13px] font-medium">{label}</legend>
      <Field label="Button text">
        <Input value={value.label} onChange={(e) => onChange({ ...value, label: e.target.value })} />
      </Field>
      <Field label="Link" hint={hint ?? "A full https:// address, or an anchor such as #contact"}>
        <Input value={value.href} onChange={(e) => onChange({ ...value, href: e.target.value })} />
      </Field>
    </fieldset>
  );
}

/* --------------------------------- list ----------------------------------- */

/** Add / reorder / remove for any array of content items. */
export function ItemList<T>({
  items,
  onChange,
  renderItem,
  itemTitle,
  create,
  addLabel = "Add item",
  min = 1,
  max,
  removable = true,
}: {
  items: T[];
  onChange: (items: T[]) => void;
  renderItem: (item: T, update: (patch: Partial<T>) => void, index: number) => React.ReactNode;
  itemTitle: (item: T, index: number) => string;
  create?: () => T;
  addLabel?: string;
  min?: number;
  max?: number;
  /** False for lists with a fixed set of items (no Add either: leave out `create`). */
  removable?: boolean;
}) {
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-4">
        {items.map((item, i) => (
          <li key={i} className="rounded-[--radius-control] border border-line bg-cream/60">
            <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
              <h3 className="truncate text-[13px] font-medium">{itemTitle(item, i)}</h3>
              <div className="flex shrink-0 items-center gap-1">
                <IconButton label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)}>
                  <ArrowUp size={14} weight="bold" />
                </IconButton>
                <IconButton label="Move down" disabled={i === items.length - 1} onClick={() => move(i, i + 1)}>
                  <ArrowDown size={14} weight="bold" />
                </IconButton>
                {removable && (
                  <IconButton
                    label="Remove"
                    danger
                    disabled={items.length <= min}
                    onClick={() => onChange(items.filter((_, j) => j !== i))}
                  >
                    <Trash size={14} weight="bold" />
                  </IconButton>
                )}
              </div>
            </header>
            <div className="flex flex-col gap-4 p-4">
              {renderItem(item, (patch) => onChange(items.map((it, j) => (j === i ? { ...it, ...patch } : it))), i)}
            </div>
          </li>
        ))}
      </ul>

      {create && (!max || items.length < max) && (
        <Button type="button" onClick={() => onChange([...items, create()])} className="self-start">
          <Plus size={14} weight="bold" />
          {addLabel}
        </Button>
      )}
    </div>
  );
}

function IconButton({
  label,
  children,
  danger,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; danger?: boolean }) {
  return (
    <button
      {...rest}
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "rounded p-1.5 transition-colors duration-150 disabled:opacity-30",
        danger ? "text-brick hover:bg-brick/10" : "text-muted hover:bg-sand/40 hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}
