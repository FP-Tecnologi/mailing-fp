const state = {
  recipients: [],
  html: "",
  htmlBaseDir: ""
};

const $ = (id) => document.getElementById(id);

function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 3500);
}

function updatePreview() {
  state.html = $("htmlInput").value;
  const frame = $("preview");
  frame.srcdoc = state.html;
  frame.onload = () => {
    try {
      const documentHeight = frame.contentDocument?.documentElement?.scrollHeight || 600;
      frame.style.height = `${Math.max(documentHeight + 40, 600)}px`;
    } catch {
      frame.style.height = "1400px";
    }
    try {
      frame.contentDocument.querySelectorAll("img").forEach((image, index) => {
        image.title = "Haz clic para cambiar esta imagen";
        image.style.cursor = "pointer";
        image.addEventListener("click", async (event) => {
          event.preventDefault();
          event.stopPropagation();
          await replacePreviewImage(index);
        }, true);
      });
    } catch {
      toast("No se pudo activar el cambio de imágenes en esta vista previa.");
    }
  };
}

async function replacePreviewImage(imageIndex) {
  try {
    const image = await window.mailing.pickImage();
    if (image.canceled) return;
    $("htmlInput").value = window.mailing.replaceImageSource($("htmlInput").value, imageIndex, image.dataUrl);
    updatePreview();
    $("htmlFileName").textContent = `Imagen actualizada: ${image.fileName}`;
    $("htmlFileName").title = image.filePath;
    toast("Imagen reemplazada; se incrustará al enviar");
  } catch (error) {
    toast(error.message || "No se pudo cambiar la imagen");
  }
}

function findEmail(row) {
  const key = Object.keys(row).find((name) => /correo|email|mail/i.test(name));
  return key ? String(row[key] || "").trim() : "";
}

function findName(row) {
  const key = Object.keys(row).find((name) => /nombre|name|contacto/i.test(name));
  return key ? String(row[key] || "").trim() : "";
}

function renderRecipients() {
  $("recipientCount").textContent = `${state.recipients.length} contacto${state.recipients.length === 1 ? "" : "s"} cargado${state.recipients.length === 1 ? "" : "s"}`;
  $("recipientRows").innerHTML = state.recipients.map((row, index) => `
    <tr>
      <td>${escapeHtml(findEmail(row))}</td>
      <td>${escapeHtml(findName(row))}</td>
      <td class="status" id="status-${index}">Pendiente</td>
      <td><button class="secondary" data-send="${index}" ${findEmail(row) ? "" : "disabled"}>Enviar</button></td>
    </tr>
  `).join("");
  $("sendNext").disabled = state.recipients.length === 0;
}

function escapeHtml(value) {
  const el = document.createElement("div");
  el.textContent = value;
  return el.innerHTML;
}

function personalRequest(recipient) {
  return {
    subject: $("subject").value.trim(),
    html: $("htmlInput").value,
    baseDir: state.htmlBaseDir,
    recipient,
    to: recipient ? findEmail(recipient) : ""
  };
}

async function loadConfig() {
  const config = await window.mailing.loadConfig();
  $("smtpHost").value = config.host;
  $("smtpPort").value = config.port;
  $("smtpSecure").checked = config.secure;
  $("smtpUser").value = config.user;
  $("fromName").value = config.fromName;
  $("fromEmail").value = config.fromEmail;
  if (config.passwordSet) $("smtpPassword").placeholder = "Contraseña guardada";
}

async function loadHistory() {
  const history = await window.mailing.loadHistory();
  $("history").innerHTML = history.length ? history.slice(0, 20).map((item) => `
    <div class="history-item">
      <span>${escapeHtml(item.date)}</span>
      <span>${escapeHtml(item.to)} · ${escapeHtml(item.subject)}</span>
      <strong class="status ${item.status}">${item.status === "sent" ? "Enviado" : "Error"}</strong>
    </div>
  `).join("") : "<small>Aún no hay envíos.</small>";
}

$("htmlInput").addEventListener("input", updatePreview);
$("desktopPreview").addEventListener("click", () => {
  $("preview").classList.remove("mobile");
  $("desktopPreview").classList.add("active");
  $("mobilePreview").classList.remove("active");
});
$("mobilePreview").addEventListener("click", () => {
  $("preview").classList.add("mobile");
  $("mobilePreview").classList.add("active");
  $("desktopPreview").classList.remove("active");
});

$("pickHtml").addEventListener("click", async () => {
  await pickHtmlFile();
});

$("pickHtmlInline").addEventListener("click", async () => {
  await pickHtmlFile();
});

$("htmlDropZone").addEventListener("click", async (event) => {
  if (event.target.closest("button")) return;
  await pickHtmlFile();
});

$("htmlDropZone").addEventListener("keydown", async (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    await pickHtmlFile();
  }
});

for (const eventName of ["dragenter", "dragover"]) {
  $("htmlDropZone").addEventListener(eventName, (event) => {
    event.preventDefault();
    event.stopPropagation();
    $("htmlDropZone").classList.add("dragover");
  });
}

for (const eventName of ["dragleave", "drop"]) {
  $("htmlDropZone").addEventListener(eventName, (event) => {
    event.preventDefault();
    event.stopPropagation();
    $("htmlDropZone").classList.remove("dragover");
  });
}

$("htmlDropZone").addEventListener("drop", async (event) => {
  const file = event.dataTransfer && event.dataTransfer.files[0];
  if (!file) return;
  const extension = file.name.toLowerCase().split(".").pop();
  if (!["html", "htm"].includes(extension)) {
    toast("Selecciona un archivo HTML (.html o .htm)");
    return;
  }
  await loadHtmlFile(file);
});

async function pickHtmlFile() {
  const result = await window.mailing.pickHtml();
  if (!result.canceled) {
    $("htmlInput").value = result.html;
    state.htmlBaseDir = result.baseDir || "";
    $("htmlFileName").textContent = result.filePath;
    $("htmlFileName").title = result.filePath;
    updatePreview();
    toast("HTML cargado y vista previa actualizada");
  }
}

async function loadHtmlFile(file) {
  try {
    const content = await file.text();
    const selectedPath = window.mailing.pathForFile(file) || file.name;
    $("htmlInput").value = content;
    state.htmlBaseDir = selectedPath ? selectedPath.replace(/[\\/][^\\/]+$/, "") : "";
    $("htmlFileName").textContent = selectedPath;
    $("htmlFileName").title = selectedPath;
    updatePreview();
    toast("HTML cargado y vista previa actualizada");
  } catch (error) {
    toast(error.message || "No se pudo leer el archivo");
  }
}

$("importCsv").addEventListener("click", async () => {
  const result = await window.mailing.importCsv();
  if (!result.canceled) {
    state.recipients = result.rows;
    renderRecipients();
    toast(`${result.rows.length} contactos cargados`);
  }
});

$("saveConfig").addEventListener("click", async () => {
  try {
    await window.mailing.saveConfig({
      host: $("smtpHost").value,
      port: Number($("smtpPort").value),
      secure: $("smtpSecure").checked,
      user: $("smtpUser").value,
      password: $("smtpPassword").value,
      fromName: $("fromName").value,
      fromEmail: $("fromEmail").value
    });
    $("smtpPassword").value = "";
    $("smtpPassword").placeholder = "Contraseña guardada";
    toast("Configuración SMTP guardada");
  } catch (error) {
    toast(error.message);
  }
});

$("sendTest").addEventListener("click", async () => {
  const testTo = $("testEmail").value.trim();
  if (!testTo) return toast("Ingresa el correo de prueba");
  toast("Enviando prueba...");
  const result = await window.mailing.sendTest({ ...personalRequest(null), testTo });
  if (result.status === "sent") toast(`Prueba enviada; ${result.inlineImages} imagen(es) incrustada(s)`);
  else toast(result.error || "No se pudo enviar la prueba");
  loadHistory();
});

async function sendRecipient(index) {
  const row = state.recipients[index];
  const result = await window.mailing.sendOne(personalRequest(row));
  const status = document.getElementById(`status-${index}`);
  if (status) {
    status.textContent = result.status === "sent" ? "Enviado" : "Error";
    status.className = `status ${result.status}`;
  }
  toast(result.status === "sent"
    ? `Enviado a ${findEmail(row)}; ${result.inlineImages} imagen(es) incrustada(s)`
    : (result.error || "Error al enviar"));
  loadHistory();
  return result;
}

$("recipientRows").addEventListener("click", (event) => {
  const button = event.target.closest("[data-send]");
  if (button) sendRecipient(Number(button.dataset.send));
});

$("sendNext").addEventListener("click", async () => {
  const index = state.recipients.findIndex((row, i) => {
    const status = document.getElementById(`status-${i}`);
    return findEmail(row) && (!status || status.textContent !== "Enviado");
  });
  if (index >= 0) sendRecipient(index);
  else toast("No quedan destinatarios pendientes");
});

$("exportHistory").addEventListener("click", async () => {
  const result = await window.mailing.exportHistory();
  if (!result.canceled) toast(`Historial exportado: ${result.filePath}`);
});

async function loadTemplateChoices() {
  try {
    const templates = await window.mailing.listTemplates();
    $("templateSelect").innerHTML = [
      '<option value="">Elige una plantilla...</option>',
      ...templates.map((template) => `<option value="${escapeHtml(template.file)}" title="${escapeHtml(template.description)}">${escapeHtml(template.name)}</option>`)
    ].join("");
  } catch (error) {
    $("templateSelect").innerHTML = '<option value="">No se pudieron cargar las plantillas</option>';
    toast(error.message || "No se pudieron cargar las plantillas");
  }
}

$("loadTemplate").addEventListener("click", async () => {
  const fileName = $("templateSelect").value;
  if (!fileName) return toast("Selecciona una plantilla primero");
  if ($("htmlInput").value.trim() && !window.confirm("La plantilla reemplazará el HTML actual. ¿Deseas continuar?")) return;

  try {
    const template = await window.mailing.loadTemplate(fileName);
    $("htmlInput").value = template.html;
    $("htmlFileName").textContent = `Plantilla: ${template.name}`;
    $("htmlFileName").title = template.description;
    $("subject").value = `${template.name} | FP Tecnologi`;
    state.htmlBaseDir = template.baseDir;
    updatePreview();
    toast(`${template.name} cargada; ya puedes editarla`);
  } catch (error) {
    toast(error.message || "No se pudo cargar la plantilla");
  }
});

loadTemplateChoices();
loadConfig();
loadHistory();
updatePreview();
