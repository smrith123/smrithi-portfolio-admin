import assert from "node:assert/strict";
import test from "node:test";
import { ACCEPT, chunkRanges, playableVideo, uploadProblem, videoPoster, withType } from "./uploads.js";

const MB = 1024 * 1024;
const file = (name: string, mb: number, type: string) => ({ name, size: Math.round(mb * MB), type });

test("splits a video into 20MB pieces that cover every byte once", () => {
  assert.deepEqual(chunkRanges(45 * MB), [
    [0, 20 * MB],
    [20 * MB, 40 * MB],
    [40 * MB, 45 * MB],
  ]);
  assert.deepEqual(chunkRanges(20 * MB), [[0, 20 * MB]]);
  assert.deepEqual(chunkRanges(3 * MB), [[0, 3 * MB]]);
  assert.deepEqual(chunkRanges(0), []);
});

test("videos are checked against Cloudinary's 100MB cap, one by one", () => {
  // Two 60MB videos are fine: they go to Cloudinary separately, not in one API request.
  assert.equal(uploadProblem([file("a.mp4", 60, "video/mp4"), file("b.mov", 60, "video/quicktime")]), null);
  assert.match(uploadProblem([file("reel.mp4", 230, "video/mp4")])!, /reel\.mp4 is 230\.0MB; videos can be at most 100MB on the Cloudinary free plan/);
});

test("unsupported formats name what is accepted", () => {
  assert.match(uploadProblem([file("clip.mkv", 5, "video/x-matroska")])!, /Videos: MP4, WebM or MOV/);
});

test("images and PDFs keep their 10MB and 10-file caps", () => {
  assert.match(uploadProblem([file("photo.png", 12, "image/png")])!, /images can be at most 10MB/);
  const tooMany = Array.from({ length: 11 }, (_, i) => file(`p${i}.jpg`, 1, "image/jpeg"));
  assert.match(uploadProblem(tooMany)!, /at most 10 files/);
});

test("a video's poster is a Cloudinary still of the same file", () => {
  assert.equal(
    videoPoster("https://res.cloudinary.com/demo/video/upload/v1796964236/media/reel-9ed2acf3.mp4"),
    "https://res.cloudinary.com/demo/video/upload/so_auto,w_400,h_240,c_fill/v1796964236/media/reel-9ed2acf3.jpg",
  );
  assert.equal(
    videoPoster("https://res.cloudinary.com/demo/video/upload/v1/media/clip.MOV"),
    "https://res.cloudinary.com/demo/video/upload/so_auto,w_400,h_240,c_fill/v1/media/clip.jpg",
  );
  // Not a Cloudinary video: no poster, so the card shows its placeholder.
  assert.equal(videoPoster("https://res.cloudinary.com/demo/image/upload/v1/media/photo.png"), null);
  assert.equal(videoPoster("https://example.com/clip.mp4"), null);
});

test("a file with no type, or octet-stream, gets one from its extension", () => {
  const relabel = (name: string, type = "") => withType(new File(["x"], name, { type })).type;
  assert.equal(relabel("IMG_0001.HEIC"), "image/heic");
  assert.equal(relabel("photo.jpeg", "application/octet-stream"), "image/jpeg");
  assert.equal(relabel("clip.mov"), "video/quicktime");
  assert.equal(relabel("cv.pdf", "application/octet-stream"), "application/pdf");
  // A real type is kept; an unknown extension stays typeless and is refused by uploadProblem.
  assert.equal(relabel("photo.jpg", "image/png"), "image/png");
  assert.equal(relabel("notes.txt"), "");
  assert.match(uploadProblem([file("IMG_0001.heic", 3, "image/heic")]) ?? "ok", /^ok$/);
});

test("every picker offers HEIC and the extensions, for pickers that don't know a type", () => {
  for (const part of ["image/heic", "image/heif", ".heic", ".heif", ".jpg"]) assert.ok(ACCEPT.image.split(",").includes(part), part);
  assert.ok(ACCEPT.video.split(",").includes(".mov"));
});

test("videos play from the H.264 MP4 copy Cloudinary makes on upload", () => {
  assert.equal(
    playableVideo("https://res.cloudinary.com/demo/video/upload/v1/media/clip-1a2b3c4d.MOV"),
    "https://res.cloudinary.com/demo/video/upload/vc_h264/v1/media/clip-1a2b3c4d.mp4",
  );
  assert.equal(playableVideo("https://example.com/clip.mp4"), "https://example.com/clip.mp4");
});
