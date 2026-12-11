import { api } from "./api";
import type { MediaAsset } from "./types";

/**
 * Mirrors what the API and Cloudinary accept, so a file that would be rejected is
 * refused before it is sent instead of after a long upload. Images and PDFs go through
 * the API in one request (backend src/middleware/upload.ts: 10 files, 100MB), which
 * 10 files of at most 10MB always fit; videos go straight from the browser to
 * Cloudinary. The per-file caps are Cloudinary's free plan: raise them if the plan is
 * upgraded (and the API's MAX_UPLOAD_MB with the image cap).
 */
const MB = 1024 * 1024;
const MAX_FILES = 10;
const CAP_MB = { image: 10, video: 100, document: 10 } as const;
/** Cloudinary takes a large file in pieces; each piece but the last must be at least 5MB. */
const CHUNK_BYTES = 20 * MB;
/** A piece that fails is sent again this many times; one that goes this long without progress counts as failed. */
const RETRIES = 3;
const STALL_MS = 60_000;
/** How long Cloudinary may take to answer once a piece is sent: the last one's answer waits for the whole video. */
const REPLY_MS = 180_000;
/** A photo over the cap is scaled down to this long edge, and under iOS Safari's ~16.7 megapixel canvas limit. */
const MAX_EDGE = 4000;
const MAX_PIXELS = 16_000_000;

/** Every format each kind takes, by extension. */
const TYPES: Record<"image" | "video" | "document", Record<string, string>> = {
  image: {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    avif: "image/avif",
    gif: "image/gif",
    svg: "image/svg+xml",
    heic: "image/heic",
    heif: "image/heif",
  },
  video: { mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime" },
  document: { pdf: "application/pdf" },
};
const KINDS = Object.keys(TYPES) as (keyof typeof TYPES)[];

/** For <input accept>: the types, plus the extensions for pickers that grey out a file whose type they don't know. */
export const ACCEPT = Object.fromEntries(
  KINDS.map((k) => [k, [...new Set(Object.values(TYPES[k])), ...Object.keys(TYPES[k]).map((ext) => `.${ext}`)].join(",")]),
) as Record<keyof typeof TYPES, string>;
export const ACCEPT_ALL = Object.values(ACCEPT).join(",");

const kindOf = (file: Pick<File, "type">) => KINDS.find((k) => Object.values(TYPES[k]).includes(file.type));

/** Some phones and in-app browsers give a file no type, or the generic octet-stream: go by its extension then. */
export function withType(file: File): File {
  if (file.type && file.type !== "application/octet-stream") return file;
  const ext = file.name.split(".").pop()!.toLowerCase();
  const type = KINDS.map((k) => TYPES[k][ext]).find(Boolean);
  return type ? new File([file], file.name, { type, lastModified: file.lastModified }) : file;
}

/**
 * A photo over the image cap, scaled down in the browser instead of refused: a JPEG, or WebP when it may
 * be transparent (PNG where Safari can't make WebP), made smaller until it fits. A file this browser
 * can't decode (HEIC outside Safari) comes back as it was, for uploadProblem to explain.
 */
export async function shrinkImage(file: File): Promise<File> {
  const cap = CAP_MB.image * MB;
  if (file.size <= cap || !/^image\/(jpeg|png|webp|avif|heic|heif)$/.test(file.type)) return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const transparent = /png|webp|avif/.test(file.type);
  let scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height), Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)));
  try {
    for (let tries = 0; tries < 5; tries++, scale *= 0.75) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, transparent ? "image/webp" : "image/jpeg", 0.85));
      canvas.width = canvas.height = 0; // iOS holds a canvas's memory until it is resized
      if (blob && blob.size <= cap) {
        const name = `${file.name.replace(/\.[^.]+$/, "")}.${blob.type.split("/")[1].replace("jpeg", "jpg")}`;
        return new File([blob], name, { type: blob.type, lastModified: file.lastModified });
      }
    }
  } finally {
    bitmap.close();
  }
  return file;
}

/** A message to show instead of uploading, or null when the selection is fine. */
export function uploadProblem(files: Pick<File, "name" | "size" | "type">[]): string | null {
  if (files.length > MAX_FILES) return `Upload at most ${MAX_FILES} files at a time.`;
  for (const file of files) {
    const kind = kindOf(file);
    if (!kind) {
      return `${file.name} can't be uploaded. Images: JPG, PNG, WebP, AVIF, GIF, SVG or HEIC. Videos: MP4, WebM or MOV. Files: PDF.`;
    }
    if (file.size === 0) return `${file.name} is empty.`;
    if (file.size > CAP_MB[kind] * MB) {
      const size = `${file.name} is ${(file.size / MB).toFixed(1)}MB`;
      if (kind === "video") {
        return `${size}; videos can be at most ${CAP_MB.video}MB on the Cloudinary free plan. Compress or shorten it, then try again.`;
      }
      return `${size}; ${kind === "document" ? "PDFs" : "images"} can be at most ${CAP_MB[kind]}MB.`;
    }
  }
  return null;
}

export const readableSize = (bytes: number) =>
  bytes > MB ? `${(bytes / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/**
 * A 400×240 still of a Cloudinary video, made by Cloudinary on first request and cached:
 * `so_auto` picks a representative frame, and the .jpg extension asks for an image.
 * Null for a URL that is not a Cloudinary video.
 */
export function videoPoster(url: string): string | null {
  if (!url.includes("/video/upload/")) return null;
  return url.replace("/video/upload/", "/video/upload/so_auto,w_400,h_240,c_fill/").replace(/\.[a-z0-9]+$/i, ".jpg");
}

/** The H.264 MP4 copy of a Cloudinary video (the backend's PLAYABLE_VIDEO, made on upload); any other URL as it is. */
export const playableVideo = (url: string) =>
  url.includes("/video/upload/") ? url.replace("/video/upload/", "/video/upload/vc_h264/").replace(/\.[a-z0-9]+$/i, ".mp4") : url;

/** [start, end) byte ranges covering a file in pieces of at most `chunk` bytes. */
export function chunkRanges(size: number, chunk = CHUNK_BYTES): [number, number][] {
  const ranges: [number, number][] = [];
  for (let start = 0; start < size; start += chunk) ranges.push([start, Math.min(start + chunk, size)]);
  return ranges;
}

/** The parts of Cloudinary's upload response used here. */
type CloudinaryReply = { public_id?: string; error?: { message?: string } };

const cancelled = () => new DOMException("Upload cancelled", "AbortError");
/** `retry`: worth sending again (the connection dropped or stalled, or Cloudinary had a passing problem). */
const failure = (message: string, retry: boolean) => Object.assign(new Error(message), { retry });

function pause(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => (clearTimeout(timer), reject(cancelled())), { once: true });
  });
}

/** One POST that reports how much of the body has been sent (fetch can't report upload progress). */
function postWithProgress(url: string, body: FormData, headers: Record<string, string>, onSent: (bytes: number) => void, signal?: AbortSignal) {
  return new Promise<CloudinaryReply>((resolve, reject) => {
    if (signal?.aborted) return reject(cancelled());
    const xhr = new XMLHttpRequest();
    // A mobile connection that drops often never errors: no progress for a while counts as a failure.
    let stalled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watch = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => ((stalled = true), xhr.abort()), ms);
    };
    const abort = () => xhr.abort();
    const settle = () => (clearTimeout(timer), signal?.removeEventListener("abort", abort));
    signal?.addEventListener("abort", abort);

    xhr.open("POST", url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (e) => (watch(STALL_MS), onSent(e.loaded));
    xhr.upload.onload = () => watch(REPLY_MS);
    xhr.onload = () => {
      settle();
      let json: CloudinaryReply = {};
      try {
        json = JSON.parse(xhr.responseText);
      } catch {
        // Not JSON (a proxy error page): fall through to the status code.
      }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(json);
      const message = json.error?.message ? `Cloudinary refused the video: ${json.error.message}` : `The upload failed (${xhr.status}).`;
      reject(failure(message, xhr.status >= 500 || xhr.status === 429));
    };
    xhr.onerror = () => (settle(), reject(failure("The upload was interrupted. Check your connection and try again.", true)));
    xhr.onabort = () => (settle(), reject(stalled ? failure("The upload stalled. Check your connection and try again.", true) : cancelled()));
    watch(STALL_MS);
    xhr.send(body);
  });
}

/** Signs with the API, uploads straight to Cloudinary in pieces, then has the API record it. */
async function uploadVideo(file: File, folder: string, onSent: (bytes: number) => void, signal?: AbortSignal): Promise<MediaAsset> {
  const { uploadUrl, params } = await api.post<{ uploadUrl: string; params: Record<string, string> }>(
    "/admin/media/sign",
    { filename: file.name, folder },
    signal,
  );
  // Every piece carries the same id and its byte range; the last one's response is the finished upload.
  const uploadId = crypto.randomUUID();
  let result: CloudinaryReply = {};
  for (const [start, end] of chunkRanges(file.size)) {
    // Read into memory first, so a retry re-sends these bytes: some browsers can't re-read part of a file
    // on disk when a send has to start over (WebKit: "rewinding of the data stream failed").
    const piece = new Blob([await file.slice(start, end).arrayBuffer()]);
    const form = new FormData();
    for (const [name, value] of Object.entries(params)) form.append(name, value);
    form.append("file", piece, file.name);
    const headers = { "X-Unique-Upload-Id": uploadId, "Content-Range": `bytes ${start}-${end - 1}/${file.size}` };
    // A failed piece is sent again under the same id, so Cloudinary carries on from it.
    for (let attempt = 1; ; attempt++) {
      try {
        // The body is a little larger than the piece (the other form fields), so cap what it reports.
        result = await postWithProgress(uploadUrl, form, headers, (sent) => onSent(start + Math.min(sent, end - start)), signal);
        break;
      } catch (e) {
        if (!(e as { retry?: boolean }).retry || attempt > RETRIES) throw e;
        onSent(start);
        await pause(attempt * 2000, signal);
      }
    }
  }
  if (!result.public_id) throw new Error("Cloudinary didn't finish the upload. Try again.");
  const { item } = await api.post<{ item: MediaAsset }>(
    "/admin/media/confirm",
    { publicId: result.public_id, originalName: file.name, folder },
    signal,
  );
  return item;
}

/**
 * Uploads a selection and returns the new library items. Typeless files get their type from the extension
 * and large photos are scaled down first; a selection the API or Cloudinary would refuse throws the
 * message to show (see uploadProblem). `onProgress` gets 0 to 1 across the selection, by bytes sent.
 */
export async function uploadFiles(
  picked: File[],
  folder: string,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<MediaAsset[]> {
  const files: File[] = [];
  // One at a time: decoding several large photos at once can run iOS Safari out of memory.
  for (const file of picked) files.push(await shrinkImage(withType(file)));
  const problem = uploadProblem(files);
  if (problem) throw new Error(problem);
  signal?.throwIfAborted();

  const total = files.reduce((sum, f) => sum + f.size, 0);
  const videos = files.filter((f) => kindOf(f) === "video");
  const others = files.filter((f) => kindOf(f) !== "video");
  const items: MediaAsset[] = [];
  let done = 0;

  if (others.length) {
    const form = new FormData();
    form.append("folder", folder);
    for (const file of others) form.append("files", file);
    items.push(...(await api.post<{ items: MediaAsset[] }>("/admin/media", form, signal)).items);
    done += others.reduce((sum, f) => sum + f.size, 0);
    onProgress(done / total);
  }
  for (const video of videos) {
    items.push(await uploadVideo(video, folder, (sent) => onProgress((done + sent) / total), signal));
    done += video.size;
  }
  return items;
}
