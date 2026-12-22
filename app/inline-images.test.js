const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { inlineHtmlImages } = require("./inline-images");

test("embeds a supported data image and rewrites the img source to CID", async () => {
  const html = '<img src="data:image/png;base64,aGVsbG8=" alt="test">';
  const result = await inlineHtmlImages(html);

  assert.equal(result.imageCount, 1);
  assert.equal(result.attachments[0].contentType, "image/png");
  assert.equal(result.attachments[0].content.toString(), "hello");
  assert.match(result.html, new RegExp(`src="cid:${result.attachments[0].cid}"`));
});

test("keeps existing CID references unchanged", async () => {
  const html = '<img src="cid:already-attached" alt="test">';
  const result = await inlineHtmlImages(html);

  assert.equal(result.imageCount, 0);
  assert.equal(result.html, html);
});

test("embeds a local image from beside a selected HTML file", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "fp-mailing-"));
  try {
    await fs.writeFile(path.join(directory, "logo.png"), Buffer.from("png-data"));
    const result = await inlineHtmlImages('<img src="logo.png">', directory);

    assert.equal(result.imageCount, 1);
    assert.equal(result.attachments[0].filename, "logo.png");
    assert.equal(result.attachments[0].content.toString(), "png-data");
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("rejects non-HTTPS external images instead of silently sending broken images", async () => {
  await assert.rejects(
    inlineHtmlImages('<img src="http://example.com/image.jpg">'),
    /URL a HTTPS/i
  );
});

test("rejects unsupported image formats", async () => {
  await assert.rejects(
    inlineHtmlImages('<img src="data:image/svg+xml;base64,PHN2Zy8+">'),
    /data URI no compatible/i
  );
});
