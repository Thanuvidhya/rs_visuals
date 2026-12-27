const $ = id => document.getElementById(id);
const cloud = `https://res.cloudinary.com/${CLOUD_NAME}/image`;
const params = new URLSearchParams(location.search);
const say = text => $("status").textContent = text;
let folders = [], current;
const deleteTokens = new Map();
const watermarkPhone = "93636 22158";
let watermarkedDownloadUrl = null;
let watermarkedFilename = "";
let downloadPreparation = 0;
try { folders = JSON.parse(localStorage.getItem("folders")) || []; } catch {}
const store = () => { try { localStorage.setItem("folders", JSON.stringify(folders)); } catch {} };

function button(text, onClick, className = "") {
  const b = document.createElement("button");
  b.textContent = text;
  b.className = className;
  b.onclick = onClick;
  return b;
}

function clearWatermarkedDownload() {
  downloadPreparation++;
  if (watermarkedDownloadUrl) URL.revokeObjectURL(watermarkedDownloadUrl);
  watermarkedDownloadUrl = null;
  watermarkedFilename = "";
}

function loadImage(src, crossOrigin = false) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    if (crossOrigin) image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not load the photo or watermark logo."));
    image.src = src;
  });
}

async function prepareWatermarkedDownload(path) {
  clearWatermarkedDownload();
  const preparation = downloadPreparation;
  const save = $("save");
  const saveStatus = $("saveStatus");
  save.disabled = true;
  save.textContent = "Preparing download…";
  saveStatus.textContent = "Adding your logo and phone number…";

  try {
    const [photo, logo] = await Promise.all([
      loadImage(`${cloud}/upload/${path}`, true),
      loadImage(new URL("images/watermark-logo.png", location.href).href)
    ]);
    if (preparation !== downloadPreparation) return;

    const canvas = document.createElement("canvas");
    canvas.width = photo.naturalWidth;
    canvas.height = photo.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser cannot create the watermarked image.");

    context.drawImage(photo, 0, 0);
    const minDimension = Math.min(canvas.width, canvas.height);
    const margin = Math.max(10, Math.round(minDimension * 0.02));
    const padding = Math.max(10, Math.round(minDimension * 0.012));
    const maxPanelWidth = canvas.width - margin * 2;
    const maxTextWidth = maxPanelWidth - padding * 2;
    let fontSize = Math.max(10, Math.round(minDimension * 0.025));
    context.font = `600 ${fontSize}px Arial, sans-serif`;
    while (context.measureText(watermarkPhone).width > maxTextWidth && fontSize > 10) {
      fontSize--;
      context.font = `600 ${fontSize}px Arial, sans-serif`;
    }
    const textWidth = context.measureText(watermarkPhone).width;
    if (textWidth > maxTextWidth) throw new Error("This photo is too narrow to fit the watermark.");

    const logoSize = Math.min(Math.round(minDimension * 0.075), maxPanelWidth - padding * 2);
    const gap = Math.max(8, Math.round(minDimension * 0.01));
    const panelWidth = Math.max(logoSize, textWidth) + padding * 2;
    const panelHeight = logoSize + gap + Math.round(fontSize * 1.3) + padding * 2;
    const panelX = canvas.width - margin - panelWidth;
    const panelY = canvas.height - margin - panelHeight;

    context.drawImage(logo, panelX + (panelWidth - logoSize) / 2, panelY + padding, logoSize, logoSize);
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = "#fff0bd";
    context.lineJoin = "round";
    context.lineWidth = Math.max(1, Math.round(fontSize * 0.035));
    context.strokeStyle = "rgba(0, 0, 0, 0.65)";
    context.strokeText(
      watermarkPhone,
      panelX + panelWidth / 2,
      panelY + padding + logoSize + gap + fontSize * 0.65
    );
    context.fillText(
      watermarkPhone,
      panelX + panelWidth / 2,
      panelY + padding + logoSize + gap + fontSize * 0.65
    );

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        result => result ? resolve(result) : reject(new Error("Could not create the watermarked image.")),
        "image/jpeg",
        0.94
      );
    });
    if (preparation !== downloadPreparation) return;

    watermarkedDownloadUrl = URL.createObjectURL(blob);
    watermarkedFilename = `${path.split("/").pop().replace(/\.[^.]+$/, "")}-watermarked.jpg`;
    save.disabled = false;
    save.textContent = "Save photo";
    saveStatus.textContent = "Your logo and phone number will appear on the photo at the bottom-right.";
  } catch (error) {
    if (preparation !== downloadPreparation) return;
    saveStatus.textContent = "Could not prepare the watermarked download: " + error.message;
    save.textContent = "Download unavailable";
  }
}

async function deletePhoto(photo, session) {
  if (session.expiresAt <= Date.now()) {
    deleteTokens.delete(photo.public_id);
    if (await showPhotos(current.id)) {
      say("The delete option expired. Delete tokens are available for a limited time after upload.");
    }
    return;
  }
  if (!confirm(`Delete "${photo.public_id}" from Cloudinary? This cannot be undone.`)) return;

  try {
    const data = new FormData();
    data.append("token", session.token);
    const response = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/delete_by_token`, {
      method: "POST",
      body: data
    });
    const result = await response.json();
    if (!response.ok || result.result !== "ok") {
      throw new Error(result.error?.message || "Cloudinary could not delete this photo.");
    }
    deleteTokens.delete(photo.public_id);
    if (await showPhotos(current.id)) say("Photo deleted.");
  } catch (err) {
    say("Could not delete photo: " + err.message);
  }
}

function listFolders() {
  $("folders").innerHTML = folders.length ? "" : "<p>No albums yet. Name one above to start.</p>";
  for (const f of folders) {
    const card = document.createElement("div");
    card.className = "card";
    card.append(button(f.name, () => openAlbum(f)), button("Remove from list", () => {
      if (!confirm(`Remove "${f.name}" from your list? Photos stay in Cloudinary.`)) return;
      folders = folders.filter(x => x.id !== f.id);
      store();
      listFolders();
    }, "remove"));
    $("folders").append(card);
  }
}

async function showPhotos(id) {
  $("gallery").innerHTML = "";
  say("Loading photos…");
  try {
    const res = await fetch(`${cloud}/list/${encodeURIComponent(id)}.json?t=${Date.now()}`);
    if (id !== current.id) return;
    if (res.status === 404) {
      say("No photos in this album yet.");
      return true;
    }
    if (res.status === 401) return say("Cloudinary blocks photo listings. Allow the Resource list delivery type in your Cloudinary security settings.");
    if (!res.ok) throw new Error();
    for (const p of (await res.json()).resources) {
      const path = `v${p.version}/${p.public_id}.${p.format}`;
      const img = new Image();
      img.src = `${cloud}/upload/f_auto,q_auto,w_600,c_limit/${path}`;
      img.alt = "Album photo";
      img.loading = "lazy";
      const tile = document.createElement("div");
      tile.className = "photo";
      const preview = button("", () => {
        $("big").src = `${cloud}/upload/f_auto,q_auto,w_1600,c_limit/${path}`;
        $("saveStatus").textContent = "";
        $("viewer").showModal();
        prepareWatermarkedDownload(path);
      }, "photo-preview");
      preview.append(img);
      tile.append(preview);
      const session = deleteTokens.get(p.public_id);
      if (!params.get("folder") && session) {
        tile.append(button("Delete photo", () => deletePhoto(p, session), "photo-delete"));
      }
      $("gallery").append(tile);
    }
    say("");
    return true;
  } catch {
    say("Photos could not load. Please try again.");
    return false;
  }
}

function openAlbum(folder) {
  current = folder;
  $("home").hidden = true;
  $("album").hidden = false;
  $("title").textContent = folder.name;
  showPhotos(folder.id);
}

$("create").onclick = () => {
  const name = $("name").value.trim();
  if (!name) return $("name").focus();
  const folder = { name, id: "f-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) };
  folders.push(folder);
  store();
  $("name").value = "";
  listFolders();
  openAlbum(folder);
};

$("back").onclick = () => {
  $("album").hidden = true;
  $("home").hidden = false;
};

const picked = () => {
  const n = $("file").files.length;
  $("picked").textContent = n ? `${n} photo(s) selected` : "Images up to 10 MB each";
};
$("file").onchange = picked;
const drop = document.querySelector(".drop");
drop.ondragover = e => { e.preventDefault(); drop.classList.add("over"); };
drop.ondragleave = () => drop.classList.remove("over");
drop.ondrop = e => {
  e.preventDefault();
  drop.classList.remove("over");
  $("file").files = e.dataTransfer.files;
  picked();
};

$("upload").onclick = async () => {
  const files = [...$("file").files], folder = current;
  if (!files.length) return say("Choose your photos first.");
  if (CLOUD_NAME.startsWith("YOUR_")) return say("Add your Cloudinary details in js/config.js first.");
  if (files.some(f => !f.type.startsWith("image/") || f.size > 10 * 1024 * 1024))
    return say("Use only images, each under 10 MB.");
  $("upload").disabled = $("back").disabled = true;
  let missingDeleteToken = false;
  try {
    for (const [i, file] of files.entries()) {
      say(`Uploading ${i + 1} of ${files.length}…`);
      const data = new FormData();
      data.append("file", file);
      data.append("upload_preset", UPLOAD_PRESET);
      data.append("tags", folder.id);
      const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`, { method: "POST", body: data });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error?.message || "Upload failed");
      if (result.delete_token && result.public_id) {
        deleteTokens.set(result.public_id, {
          token: result.delete_token,
          expiresAt: Date.now() + 10 * 60 * 1000
        });
      } else {
        missingDeleteToken = true;
      }
    }
    $("file").value = "";
    picked();
    await showPhotos(folder.id);
    if (missingDeleteToken) say("Uploaded, but Cloudinary did not provide a temporary delete token for every photo.");
    else say("Photos uploaded. Delete them from this page within 10 minutes.");
  } catch (err) {
    say("Could not upload: " + err.message);
  } finally {
    $("upload").disabled = $("back").disabled = false;
  }
};

$("make").onclick = () => {
  const url = `${location.origin}${location.pathname}?folder=${current.id}&name=${encodeURIComponent(current.name)}`;
  $("qr").innerHTML = "";
  new QRCode($("qr"), { text: url, width: 260, height: 260, correctLevel: QRCode.CorrectLevel.M });
  const out = document.createElement("canvas");
  out.width = out.height = 300;
  const ctx = out.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 300, 300);
  ctx.drawImage($("qr").querySelector("canvas"), 20, 20);
  $("download").href = out.toDataURL("image/png");
  $("download").download = current.name + "-qr.png";
  $("copy").textContent = "Copy link";
  $("copy").onclick = async () => {
    try { await navigator.clipboard.writeText(url); $("copy").textContent = "Link copied"; }
    catch { prompt("Copy this link", url); }
  };
  $("qrBox").showModal();
};

document.querySelectorAll(".close").forEach(b => b.onclick = () => b.closest("dialog").close());
$("viewer").addEventListener("close", clearWatermarkedDownload);
$("save").onclick = () => {
  if (!watermarkedDownloadUrl) return;
  const link = document.createElement("a");
  link.href = watermarkedDownloadUrl;
  link.download = watermarkedFilename;
  document.body.append(link);
  link.click();
  link.remove();
};

// Visitors from a QR code see only the photos
if (params.get("folder")) {
  document.querySelectorAll(".owner").forEach(el => el.hidden = true);
  openAlbum({ id: params.get("folder"), name: params.get("name") || "Photos" });
} else {
  const defaultAlbum = folders.find(folder => folder.name.trim().toLowerCase() === "rs");
  if (defaultAlbum) openAlbum(defaultAlbum);
  else listFolders();
}
