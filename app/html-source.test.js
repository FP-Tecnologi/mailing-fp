const assert = require("node:assert/strict");
const test = require("node:test");
const { replaceImageSource } = require("./html-source");

test("replaces only the selected image source and preserves its other attributes", () => {
  const html = '<img src="first.png" alt="first"><img src=\'second.jpg\' width="40">';
  const result = replaceImageSource(html, 1, "data:image/png;base64,AA==");

  assert.equal(result, '<img src="first.png" alt="first"><img src="data:image/png;base64,AA==" width="40">');
});

test("adds a source to the selected image when it has none", () => {
  assert.equal(replaceImageSource("<img alt='new'/>", 0, "data:image/gif;base64,AA=="), '<img alt=\'new\' src="data:image/gif;base64,AA=="/>');
});

test("does not mistake a data-src attribute for the image source", () => {
  assert.equal(replaceImageSource('<img data-src="lazy.png">', 0, "data:image/png;base64,AA=="), '<img data-src="lazy.png" src="data:image/png;base64,AA==">');
});

test("does not change the HTML for an image index that is not present", () => {
  const html = '<img src="only.png">';
  assert.equal(replaceImageSource(html, 3, "data:image/png;base64,AA=="), html);
});
