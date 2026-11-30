import { GLYPHS, ICON_PATHS } from "../icons.js";
import { safeColor, sameGroupName } from "./core.js";
import { el } from "./store.js";

let toastTimer = null;
function hideToast() {
  const node = el("toast");
  node.hidden = true;
  node.textContent = "";
}
export function toast(text, title = "") {
  const node = el("toast");
  node.textContent = title ? title + " — " + text : text;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 3200);
}
export function toastUndo(text, label, onUndo, ms = 8000) {
  const node = el("toast");
  node.textContent = "";
  const span = document.createElement("span");
  span.textContent = text;
  const button = document.createElement("button");
  button.className = "toastUndo";
  button.textContent = label;
  button.addEventListener("click", () => { hideToast(); onUndo(); }, { once: true });
  node.append(span, button);
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, ms);
}

export function iconVisual(service, px = 28) {
  const span = document.createElement("span");
  const color = safeColor(service.iconColor, "#ffffff");
  if (service.img) {
    const img = document.createElement("img");
    img.src = service.img;
    img.alt = "";
    img.className = "svcImg";
    img.style.filter = service.hue ? "hue-rotate(" + Number(service.hue) + "deg)" : "";
    span.appendChild(img);
    return span;
  }
  if (service.glyph && GLYPHS[service.glyph]) {
    span.innerHTML = '<svg viewBox="0 0 24 24" width="' + px + '" height="' + px +
      '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      GLYPHS[service.glyph] + "</svg>";
  } else if (service.brand && ICON_PATHS[service.brand]) {
    span.innerHTML = '<svg viewBox="0 0 24 24" width="' + px + '" height="' + px +
      '" fill="' + color + '" aria-hidden="true"><path d="' + ICON_PATHS[service.brand] + '"/></svg>';
  } else {
    span.textContent = (service.icon || service.name || "?").slice(0, 2);
  }
  return span;
}

export function tile(service, onClick) {
  const button = document.createElement("button");
  button.className = "tile";
  button.dataset.service = service.id;
  button.appendChild(iconVisual(service, 26));
  const label = document.createElement("span");
  label.textContent = service.name;
  button.appendChild(label);
  button.addEventListener("click", onClick);
  return button;
}

export function emptyState(glyph, title, text) {
  const box = document.createElement("div");
  box.className = "empty";
  const icon = document.createElement("div");
  icon.className = "glyph";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = glyph;
  const strong = document.createElement("strong");
  strong.textContent = title;
  const span = document.createElement("span");
  span.textContent = text;
  box.append(icon, strong, span);
  return box;
}

export function uniqueGroups(services) {
  const names = [];
  for (const s of services) {
    const name = String(s.group || "").trim();
    if (name && !names.some((n) => sameGroupName(n, name))) names.push(name);
  }
  return names;
}
