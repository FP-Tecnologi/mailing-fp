function replaceImageSource(html, imageIndex, dataUrl) {
  const tagPattern = /<img\b[^>]*>/gi;
  let currentIndex = 0;
  return html.replace(tagPattern, (tag) => {
    if (currentIndex++ !== imageIndex) return tag;
    const srcPattern = /(\s+src\s*=\s*)(?:"[^"]*"|'[^']*'|[^\s>]+)/i;
    if (srcPattern.test(tag)) return tag.replace(srcPattern, (_match, prefix) => `${prefix}"${dataUrl}"`);
    return tag.replace(/\/?>$/, (closing) => ` src="${dataUrl}"${closing}`);
  });
}

module.exports = { replaceImageSource };
