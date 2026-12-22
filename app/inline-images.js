const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");
const https = require("https");

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_BYTES = 15 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif"]);
const EXTENSION_TYPES = new Map([
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".png", "image/png"],
  [".gif", "image/gif"]
]);

function contentId(buffer) {
  return `${crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 24)}@fp-mailing.local`;
}

function readHttpsImage(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { headers: { "User-Agent": "FP-Mailing/1.0" } }, (response) => {
      if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
        response.resume();
        if (redirects >= 3 || !response.headers.location) {
          reject(new Error("La imagen excede el límite de redirecciones."));
          return;
        }
        let next;
        try {
          next = new URL(response.headers.location, url);
        } catch {
          reject(new Error("La URL de redirección de una imagen no es válida."));
          return;
        }
        if (next.protocol !== "https:") {
          reject(new Error("Las imágenes externas deben usar HTTPS para poder incrustarse."));
          return;
        }
        resolve(readHttpsImage(next, redirects + 1));
        return;
      }

      if (response.statusCode !== 200) {
        response.resume();
        reject(new Error(`No se pudo descargar una imagen del HTML (HTTP ${response.statusCode}).`));
        return;
      }

      const type = String(response.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
      if (!IMAGE_TYPES.has(type)) {
        response.resume();
        reject(new Error(`Formato de imagen no compatible para incrustar: ${type || "desconocido"}. Usa JPG, PNG o GIF.`));
        return;
      }

      const declaredSize = Number(response.headers["content-length"] || 0);
      if (declaredSize > MAX_IMAGE_BYTES) {
        response.resume();
        reject(new Error("Una imagen supera el límite de 8 MB para incrustarse."));
        return;
      }

      const chunks = [];
      let size = 0;
      response.on("data", (chunk) => {
        size += chunk.length;
        if (size > MAX_IMAGE_BYTES) {
          request.destroy(new Error("Una imagen supera el límite de 8 MB para incrustarse."));
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => resolve({ content: Buffer.concat(chunks), contentType: type }));
      response.on("error", reject);
    });

    request.setTimeout(15000, () => request.destroy(new Error("Se agotó el tiempo al descargar una imagen del HTML.")));
    request.on("error", reject);
  });
}

async function readLocalImage(source, baseDir) {
  if (!baseDir) {
    throw new Error(`La imagen local "${source}" no tiene una carpeta base. Carga el HTML desde un archivo para incrustar imágenes locales.`);
  }

  const cleanSource = decodeURIComponent(source.split(/[?#]/, 1)[0]);
  const root = await fs.realpath(baseDir);
  const filePath = await fs.realpath(path.resolve(root, cleanSource));
  const relative = path.relative(root, filePath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("Una imagen local está fuera de la carpeta del HTML y no se puede incrustar.");
  }

  const contentType = EXTENSION_TYPES.get(path.extname(filePath).toLowerCase());
  if (!contentType) {
    throw new Error(`Formato de imagen local no compatible: ${path.extname(filePath) || "sin extensión"}. Usa JPG, PNG o GIF.`);
  }

  const content = await fs.readFile(filePath);
  if (content.length > MAX_IMAGE_BYTES) {
    throw new Error("Una imagen supera el límite de 8 MB para incrustarse.");
  }
  return { content, contentType, filename: path.basename(filePath) };
}

function readDataImage(source) {
  const match = source.match(/^data:(image\/(?:jpeg|png|gif));base64,([a-z\d+/=\s]+)$/i);
  if (!match) {
    throw new Error("El HTML contiene una imagen data URI no compatible. Usa JPG, PNG o GIF en base64.");
  }
  const content = Buffer.from(match[2].replace(/\s/g, ""), "base64");
  if (!content.length || content.length > MAX_IMAGE_BYTES) {
    throw new Error("Una imagen incrustada en base64 está vacía o supera el límite de 8 MB.");
  }
  return { content, contentType: match[1].toLowerCase() };
}

function filenameFromUrl(source, contentType) {
  try {
    const name = path.posix.basename(new URL(source).pathname);
    if (/\.(jpe?g|png|gif)$/i.test(name)) return name;
  } catch {
    // Use a MIME-derived name for data URLs or malformed paths.
  }
  return `mailing-image.${contentType.split("/")[1] === "jpeg" ? "jpg" : contentType.split("/")[1]}`;
}

async function inlineHtmlImages(html, baseDir) {
  const imageTag = /<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>/gi;
  const matches = [...html.matchAll(imageTag)];
  const attachments = [];
  const bySource = new Map();
  let totalBytes = 0;

  for (const match of matches) {
    const source = match[1] ?? match[2] ?? match[3] ?? "";
    if (!source || /^(?:cid:|https?:\/\/outlook\.office\.com\/owa\/service\.svc)/i.test(source)) continue;
    if (bySource.has(source)) continue;

    let image;
    if (/^data:/i.test(source)) {
      image = readDataImage(source);
    } else if (/^https:/i.test(source)) {
      image = await readHttpsImage(source);
    } else if (/^http:/i.test(source)) {
      throw new Error("Una imagen usa HTTP sin cifrado. Cambia la URL a HTTPS para incrustarla.");
    } else {
      image = await readLocalImage(source, baseDir);
    }

    totalBytes += image.content.length;
    if (totalBytes > MAX_TOTAL_BYTES) {
      throw new Error("Las imágenes del correo superan en conjunto el límite de 15 MB.");
    }

    const cid = contentId(image.content);
    bySource.set(source, cid);
    attachments.push({
      filename: image.filename || filenameFromUrl(source, image.contentType),
      content: image.content,
      contentType: image.contentType,
      contentDisposition: "inline",
      cid
    });
  }

  const rewrittenHtml = html.replace(imageTag, (tag, doubleQuoted, singleQuoted, unquoted) => {
    const source = doubleQuoted ?? singleQuoted ?? unquoted ?? "";
    const cid = bySource.get(source);
    if (!cid) return tag;
    const replacement = `cid:${cid}`;
    return tag.replace(source, replacement);
  });

  return { html: rewrittenHtml, attachments, imageCount: attachments.length };
}

module.exports = { inlineHtmlImages };
