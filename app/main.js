const { app, BrowserWindow, dialog, ipcMain, safeStorage } = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");
const nodemailer = require("nodemailer");
const { parse } = require("csv-parse/sync");
const { inlineHtmlImages } = require("./inline-images");

let mainWindow;
const dataDir = path.join(app.getPath("userData"), "fp-mailing");
const configPath = path.join(dataDir, "config.json");
const historyPath = path.join(dataDir, "history.json");
const templateCatalog = [
  { file: "01-invitacion-evento.html", name: "Invitación a evento", description: "Ferias, congresos, webinars y eventos." },
  { file: "02-producto-promocion.html", name: "Producto y promoción", description: "Lanzamientos, productos y campañas comerciales." },
  { file: "03-boletin-noticias.html", name: "Boletín de noticias", description: "Novedades, casos de éxito y agenda." },
  { file: "04-comunicado.html", name: "Comunicado", description: "Avisos, anuncios y mensajes institucionales." },
  { file: "05-sorteo-dinamica.html", name: "Sorteo y dinámica", description: "Sorteos, encuestas, registros y agradecimientos." }
];

function ensureDataDir() {
  fs.mkdirSync(dataDir, { recursive: true });
}

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, value) {
  ensureDataDir();
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2), "utf8");
}

function getTemplatesDir() {
  return app.isPackaged
    ? path.join(process.resourcesPath, "templates")
    : path.join(__dirname, "..", "plantillas");
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 900,
    minWidth: 980,
    minHeight: 680,
    title: "FP Mailing | FP Tecnologi & System",
    icon: path.join(__dirname, "icon.ico"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  mainWindow.loadFile(path.join(__dirname, "index.html"));
}

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

ipcMain.handle("config:load", () => {
  const config = readJson(configPath, {});
  return {
    host: config.host || "",
    port: config.port || 587,
    secure: Boolean(config.secure),
    user: config.user || "",
    fromName: config.fromName || "FP Tecnologi & System",
    fromEmail: config.fromEmail || "",
    passwordSet: Boolean(config.passwordEncrypted)
  };
});

ipcMain.handle("config:save", (_event, config) => {
  const existing = readJson(configPath, {});
  const safe = {
    host: String(config.host || "").trim(),
    port: Number(config.port || 587),
    secure: Boolean(config.secure),
    user: String(config.user || "").trim(),
    fromName: String(config.fromName || "").trim(),
    fromEmail: String(config.fromEmail || "").trim()
  };

  if (config.password) {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error("El cifrado seguro no está disponible en este equipo.");
    }
    safe.passwordEncrypted = safeStorage.encryptString(String(config.password)).toString("base64");
  } else if (existing.passwordEncrypted) {
    safe.passwordEncrypted = existing.passwordEncrypted;
  }

  writeJson(configPath, safe);
  return { ok: true };
});

function getPassword(config) {
  if (!config.passwordEncrypted) return "";
  return safeStorage.decryptString(Buffer.from(config.passwordEncrypted, "base64"));
}

function getTransport(configOverride) {
  const config = configOverride || readJson(configPath, {});
  const password = config.password || getPassword(config);
  if (!config.host || !config.user || !password) {
    throw new Error("Configura el servidor, usuario y contraseña SMTP.");
  }
  return nodemailer.createTransport({
    host: config.host,
    port: Number(config.port || 587),
    secure: Boolean(config.secure),
    auth: { user: config.user, pass: password }
  });
}

function personalize(html, recipient) {
  let output = html;
  for (const [key, value] of Object.entries(recipient || {})) {
    output = output.replaceAll(`{{${key}}}`, String(value ?? ""));
    output = output.replaceAll(`{${key}}`, String(value ?? ""));
  }
  return output;
}

function appendHistory(entry) {
  const history = readJson(historyPath, []);
  history.unshift(entry);
  writeJson(historyPath, history.slice(0, 5000));
}

function validateRequest(request) {
  if (!request.subject) throw new Error("El asunto es obligatorio.");
  if (!request.html) throw new Error("No hay contenido HTML.");
  if (!request.to) throw new Error("Ingresa un destinatario.");
}

ipcMain.handle("csv:import", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Importar contactos",
    filters: [{ name: "CSV", extensions: ["csv"] }],
    properties: ["openFile"]
  });
  if (result.canceled) return { canceled: true };

  const fileContent = fs.readFileSync(result.filePaths[0], "utf8");
  const rows = parse(fileContent, {
    columns: true,
    skip_empty_lines: true,
    bom: true,
    trim: true
  });
  return { canceled: false, filePath: result.filePaths[0], rows };
});

ipcMain.handle("html:pick", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Seleccionar HTML",
    filters: [{ name: "HTML", extensions: ["html", "htm"] }],
    properties: ["openFile"]
  });
  if (result.canceled) return { canceled: true };
  return {
    canceled: false,
    filePath: result.filePaths[0],
    baseDir: path.dirname(result.filePaths[0]),
    html: fs.readFileSync(result.filePaths[0], "utf8")
  };
});

ipcMain.handle("image:pick", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Cambiar imagen del mailing",
    filters: [{ name: "Imágenes", extensions: ["jpg", "jpeg", "png", "gif"] }],
    properties: ["openFile"]
  });
  if (result.canceled) return { canceled: true };

  const filePath = result.filePaths[0];
  const content = fs.readFileSync(filePath);
  if (content.length > 8 * 1024 * 1024) {
    throw new Error("La imagen supera el límite de 8 MB.");
  }

  const signature = content.subarray(0, 8).toString("hex");
  const contentType = signature.startsWith("ffd8ff")
    ? "image/jpeg"
    : signature === "89504e470d0a1a0a"
      ? "image/png"
      : ["474946383761", "474946383961"].includes(signature.slice(0, 12))
        ? "image/gif"
        : "";
  if (!contentType) {
    throw new Error("El archivo no parece ser un JPG, PNG o GIF válido.");
  }

  return {
    canceled: false,
    filePath,
    fileName: path.basename(filePath),
    dataUrl: `data:${contentType};base64,${content.toString("base64")}`
  };
});

ipcMain.handle("templates:list", () => templateCatalog);

ipcMain.handle("templates:load", (_event, fileName) => {
  const template = templateCatalog.find((item) => item.file === fileName);
  if (!template) throw new Error("Selecciona una plantilla válida.");
  const templatesDir = getTemplatesDir();
  return {
    ...template,
    html: fs.readFileSync(path.join(templatesDir, template.file), "utf8"),
    baseDir: templatesDir
  };
});

async function sendMail(request) {
  validateRequest(request);
  const config = readJson(configPath, {});
  const transport = getTransport(config);
  const personalizedHtml = personalize(request.html, request.recipient || {});
  const { html, attachments, imageCount } = await inlineHtmlImages(personalizedHtml, request.baseDir);
  const message = {
    from: `${config.fromName || "FP Tecnologi & System"} <${config.fromEmail || config.user}>`,
    to: request.to,
    subject: request.subject,
    html,
    attachments,
    disableFileAccess: true,
    disableUrlAccess: true
  };
  const info = await transport.sendMail(message);
  const entry = {
    date: new Date().toISOString(),
    to: request.to,
    subject: request.subject,
    status: "sent",
    providerId: info.messageId || "",
    inlineImages: imageCount
  };
  appendHistory(entry);
  return entry;
}

ipcMain.handle("mail:test", async (_event, request) => {
  try {
    return await sendMail({ ...request, subject: `[PRUEBA] ${request.subject}`, to: request.testTo });
  } catch (error) {
    const entry = {
      date: new Date().toISOString(),
      to: request.testTo || "",
      subject: request.subject || "",
      status: "failed",
      error: error.message
    };
    appendHistory(entry);
    return { ...entry, error: error.message };
  }
});

ipcMain.handle("mail:send", async (_event, request) => {
  try {
    return await sendMail(request);
  } catch (error) {
    const entry = {
      date: new Date().toISOString(),
      to: request.to || "",
      subject: request.subject || "",
      status: "failed",
      error: error.message
    };
    appendHistory(entry);
    return { ...entry, error: error.message };
  }
});

ipcMain.handle("history:load", () => readJson(historyPath, []));

ipcMain.handle("history:export", async () => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: "Exportar historial",
    defaultPath: path.join(os.homedir(), "historial-fp-mailing.csv"),
    filters: [{ name: "CSV", extensions: ["csv"] }]
  });
  if (result.canceled) return { canceled: true };
  const history = readJson(historyPath, []);
  const rows = [
    ["fecha", "destinatario", "asunto", "estado", "error", "providerId"],
    ...history.map((item) => [
      item.date,
      item.to,
      item.subject,
      item.status,
      item.error || "",
      item.providerId || ""
    ])
  ];
  const csv = rows.map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n");
  fs.writeFileSync(result.filePath, "\uFEFF" + csv, "utf8");
  return { canceled: false, filePath: result.filePath };
});
