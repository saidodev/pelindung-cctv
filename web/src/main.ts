interface Camera {
  id: string;
  name: string;
  area: string;
  dinas: string;
  lat: number | null;
  lng: number | null;
  stream: string | null;
  snapshotAt?: string | null;
  mapAt?: string | null;
}

interface Payload {
  source: string;
  updatedAt: string;
  expiresAt: string;
  ttlSeconds: number;
  count: number;
  areas: { name: string; count: number }[];
  dinas: { name: string; count: number }[];
  cameras: Camera[];
  cache?: string;
  ageSeconds?: number;
}

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

const el = {
  totalCount: $("#total-count"),
  meta: $("#masthead-meta"),
  search: $<HTMLInputElement>("#search"),
  dinas: $<HTMLSelectElement>("#dinas"),
  resultMeta: $("#result-meta"),
  reset: $<HTMLButtonElement>("#reset"),
  areas: $<HTMLOListElement>("#areas"),
  loading: $("#state-loading"),
  error: $("#state-error"),
  errorDetail: $("#error-detail"),
  retry: $<HTMLButtonElement>("#retry"),
  empty: $("#state-empty"),
  emptyReset: $<HTMLButtonElement>("#empty-reset"),
  toolbar: $("#toolbar"),
  railPlate: $<HTMLButtonElement>("#rail-plate"),
  railPlateName: $("#rail-plate-name"),
  railPlateCount: $("#rail-plate-count"),
};

const collator = new Intl.Collator("id", { numeric: true, sensitivity: "base" });
const SANS = "http://www.w3.org/2000/svg";

let payload: Payload | null = null;
let query = "";
let dinasFilter = "";
const openAreas = new Set<string>();
let railAreaId: string | null = null;

function svgIcon(children: (svg: SVGSVGElement) => void, size = 18, stroke = 2.2): SVGSVGElement {
  const svg = document.createElementNS(SANS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", String(stroke));
  svg.setAttribute("aria-hidden", "true");
  children(svg);
  return svg;
}

function path(d: string, attrs: Record<string, string> = {}): SVGPathElement {
  const p = document.createElementNS(SANS, "path");
  p.setAttribute("d", d);
  for (const [k, v] of Object.entries(attrs)) p.setAttribute(k, v);
  return p;
}

function chevron(size = 20) {
  return svgIcon((s) => s.appendChild(path("m6 9 6 6 6-6")), size, 2.4);
}

function externalIcon(size = 14) {
  return svgIcon((s) => {
    s.appendChild(path("M8 16 16 8"));
    s.appendChild(path("M9 8h7v7"));
  }, size, 2.4);
}

function dinasClass(dinas: string): string {
  const k = dinas.toLowerCase();
  if (k === "diskominfo") return "tag tag--diskominfo";
  if (k === "dpkp3") return "tag tag--dpkp3";
  if (k === "dishub") return "tag tag--dishub";
  return "tag";
}

function formatUpdated(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const fmt = new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
  return fmt.format(d).replace(".", ":") + " WIB";
}

function currentFiltersActive(): boolean {
  return query.trim().length > 0 || dinasFilter !== "";
}

function matches(c: Camera): boolean {
  if (dinasFilter && c.dinas !== dinasFilter) return false;
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    c.name.toLowerCase().includes(q) ||
    c.area.toLowerCase().includes(q) ||
    c.dinas.toLowerCase().includes(q)
  );
}

function buildCameraRow(c: Camera): HTMLLIElement {
  const li = document.createElement("li");
  const details = document.createElement("details");
  details.className = "cam";
  details.dataset.id = c.id;

  const summary = document.createElement("summary");
  summary.className = "cam__row";

  const main = document.createElement("span");
  main.className = "cam__main";
  const name = document.createElement("span");
  name.className = "cam__name";
  name.textContent = c.name;
  const meta = document.createElement("span");
  meta.className = "cam__meta";
  const tag = document.createElement("span");
  tag.className = dinasClass(c.dinas);
  tag.textContent = c.dinas;
  meta.appendChild(tag);
  if (c.lat === null || c.lng === null) {
    const warn = document.createElement("span");
    warn.className = "tag tag--warn";
    warn.textContent = "Tanpa koordinat";
    meta.appendChild(warn);
  }
  main.appendChild(name);
  main.appendChild(meta);

  const chev = document.createElement("span");
  chev.className = "cam__chevron";
  chev.appendChild(chevron(17));

  summary.appendChild(main);
  summary.appendChild(chev);
  details.appendChild(summary);

  details.addEventListener("toggle", () => {
    if (!details.open) return;
    if (details.querySelector(".cam__panel")) return;
    details.appendChild(buildCameraPanel(c));
  });

  li.appendChild(details);
  return li;
}

function buildCameraPanel(c: Camera): HTMLDivElement {
  const panel = document.createElement("div");
  panel.className = "cam__panel";

  panel.appendChild(buildMediaBlock(c));

  const coords = document.createElement("p");
  coords.className = "cam__coords";
  const coordsLabel = document.createElement("b");
  coordsLabel.textContent = "Koordinat";
  coords.appendChild(coordsLabel);
  coords.appendChild(
    document.createTextNode(
      c.lat !== null && c.lng !== null
        ? `${c.lat.toFixed(6)}, ${c.lng.toFixed(6)}`
        : "Tidak tersedia untuk kamera ini"
    )
  );
  panel.appendChild(coords);

  const stream = document.createElement("p");
  stream.className = "cam__stream";
  const streamLabel = document.createElement("b");
  streamLabel.textContent = "Stream";
  stream.appendChild(streamLabel);
  stream.appendChild(document.createTextNode(c.stream ?? "Tidak ada URL stream"));
  panel.appendChild(stream);

  const actions = document.createElement("div");
  actions.className = "cam__actions";

  if (c.stream) {
    const open = document.createElement("a");
    open.className = "btn btn--primary";
    open.href = c.stream;
    open.target = "_blank";
    open.rel = "noopener";
    open.append(document.createTextNode("Buka stream"));
    open.appendChild(externalIcon(14));
    open.setAttribute("aria-label", `Buka stream ${c.name} di tab baru`);
    actions.appendChild(open);

    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "btn";
    copy.textContent = "Salin URL";
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(c.stream as string);
        copy.textContent = "Tersalin";
      } catch {
        const ta = document.createElement("textarea");
        ta.value = c.stream as string;
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand("copy");
          copy.textContent = "Tersalin";
        } catch {
          copy.textContent = "Gagal menyalin";
        }
        ta.remove();
      }
      window.setTimeout(() => {
        copy.textContent = "Salin URL";
      }, 1800);
    });
    actions.appendChild(copy);
  }

  panel.appendChild(actions);
  return panel;
}

const PLACEHOLDER_EMPTY = "Peta tidak tersedia";

function buildSnapshotSlide(c: Camera): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "cam__snapwrap";

  const showEmpty = (text: string) => {
    const empty = document.createElement("div");
    empty.className = "cam__snap-empty";
    empty.textContent = text;
    wrap.replaceChildren(empty);
  };

  const showImage = (timeIso: string) => {
    const stamp = Date.parse(timeIso);
    const url = `/api/snapshot/${encodeURIComponent(c.id)}?v=${Number.isFinite(stamp) ? stamp : Date.now()}`;
    const link = document.createElement("a");
    link.className = "cam__snap";
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener";
    link.setAttribute("aria-label", `Lihat snapshot ${c.name} di tab baru`);

    const img = document.createElement("img");
    img.src = url;
    img.alt = `Snapshot CCTV ${c.name}`;
    img.loading = "lazy";
    img.decoding = "async";
    img.width = 640;
    img.height = 360;
    img.addEventListener(
      "error",
      () => showEmpty("Belum ada snapshot untuk kamera ini"),
      { once: true }
    );
    link.appendChild(img);

    const note = document.createElement("p");
    note.className = "cam__snap-note";
    note.textContent = `Snapshot ${formatUpdated(timeIso)} · klik untuk lihat penuh`;

    wrap.replaceChildren(link, note);
  };

  if (c.snapshotAt) {
    showImage(c.snapshotAt);
    return wrap;
  }

  showEmpty("Belum ada snapshot · mencoba mengambil di belakang…");
  void triggerSnapshot(c.id, wrap, showImage, showEmpty);
  return wrap;
}

function buildMapSlide(c: Camera): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "cam__snapwrap";

  const showEmpty = () => {
    const empty = document.createElement("div");
    empty.className = "cam__snap-empty cam__snap-empty--map";
    empty.textContent = PLACEHOLDER_EMPTY;
    wrap.replaceChildren(empty);
  };

  const hasCoords = c.lat !== null && c.lng !== null;
  if (!hasCoords) {
    showEmpty();
    return wrap;
  }

  const stamp = Date.parse(c.mapAt);
  const url = `/api/map/${encodeURIComponent(c.id)}?v=${Number.isFinite(stamp) ? stamp : Date.now()}`;
  const link = document.createElement("a");
  link.className = "cam__snap cam__snap--map";
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener";
  link.setAttribute("aria-label", `Lihat peta lokasi ${c.name} di tab baru`);

  const img = document.createElement("img");
  img.src = url;
  img.alt = `Peta lokasi CCTV ${c.name}`;
  img.loading = "lazy";
  img.decoding = "async";
  img.width = 640;
  img.height = 360;
  img.addEventListener("error", () => showEmpty(), { once: true });
  link.appendChild(img);

  const note = document.createElement("p");
  note.className = "cam__snap-note";
  note.textContent = "© OpenStreetMap contributors · klik untuk lihat penuh";

  wrap.replaceChildren(link, note);
  return wrap;
}

function buildMediaBlock(c: Camera): HTMLElement {
  const media = document.createElement("div");
  media.className = "cam__media";

  const hasMap = c.lat !== null && c.lng !== null;
  const defaultIndex = c.snapshotAt ? 0 : hasMap ? 1 : 0;

  const tablist = document.createElement("div");
  tablist.className = "cam__tabs";
  tablist.setAttribute("role", "tablist");
  tablist.setAttribute("aria-label", "Media kamera");

  const track = document.createElement("div");
  track.className = "cam__slides";
  track.setAttribute("role", "group");
  track.setAttribute("aria-roledescription", "carousel");
  track.setAttribute("aria-label", `Snapshot dan peta ${c.name} — geser ke samping`);
  track.tabIndex = 0;

  const snapSlide = document.createElement("div");
  snapSlide.className = "cam__slide";
  snapSlide.id = `slide-snap-${c.id}`;
  snapSlide.setAttribute("role", "tabpanel");
  snapSlide.setAttribute("aria-roledescription", "slide");
  snapSlide.setAttribute("aria-label", "1 dari 2: Snapshot");
  snapSlide.appendChild(buildSnapshotSlide(c));

  const mapSlide = document.createElement("div");
  mapSlide.className = "cam__slide";
  mapSlide.id = `slide-map-${c.id}`;
  mapSlide.setAttribute("role", "tabpanel");
  mapSlide.setAttribute("aria-roledescription", "slide");
  mapSlide.setAttribute("aria-label", "2 dari 2: Peta");
  mapSlide.appendChild(buildMapSlide(c));

  track.append(snapSlide, mapSlide);

  const tabs: HTMLButtonElement[] = [];
  const labels = ["Snapshot", "Peta"] as const;
  const slideIds = [snapSlide.id, mapSlide.id];

  const syncTabs = (index: number) => {
    tabs.forEach((tab, i) => {
      const active = i === index;
      tab.setAttribute("aria-selected", active ? "true" : "false");
      tab.tabIndex = active ? 0 : -1;
      tab.classList.toggle("cam__tab--active", active);
    });
  };

  const goTo = (index: number, smooth = true) => {
    const clamped = Math.max(0, Math.min(1, index));
    const left = clamped * track.clientWidth;
    if (smooth && typeof track.scrollTo === "function") {
      track.scrollTo({ left, behavior: "smooth" });
    } else {
      track.scrollLeft = left;
    }
    syncTabs(clamped);
  };

  labels.forEach((label, i) => {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = "cam__tab";
    tab.textContent = label;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", slideIds[i]);
    tab.id = `tab-${i === 0 ? "snap" : "map"}-${c.id}`;
    tab.setAttribute("aria-selected", "false");
    tab.tabIndex = -1;
    tab.addEventListener("click", () => goTo(i));
    tab.addEventListener("keydown", (event) => {
      const key = event.key;
      if (key === "ArrowRight") {
        event.preventDefault();
        const next = (i + 1) % 2;
        tabs[next].focus();
        goTo(next);
      } else if (key === "ArrowLeft") {
        event.preventDefault();
        const prev = (i + 1) % 2;
        tabs[prev].focus();
        goTo(prev);
      } else if (key === "Home") {
        event.preventDefault();
        tabs[0].focus();
        goTo(0);
      } else if (key === "End") {
        event.preventDefault();
        tabs[1].focus();
        goTo(1);
      }
    });
    tabs.push(tab);
    tablist.appendChild(tab);
  });
  snapSlide.setAttribute("aria-labelledby", tabs[0].id);
  mapSlide.setAttribute("aria-labelledby", tabs[1].id);

  let scrollRaf = 0;
  track.addEventListener(
    "scroll",
    () => {
      if (scrollRaf) return;
      scrollRaf = window.requestAnimationFrame(() => {
        scrollRaf = 0;
        const w = track.clientWidth || 1;
        const index = Math.round(track.scrollLeft / w);
        syncTabs(Math.max(0, Math.min(1, index)));
      });
    },
    { passive: true }
  );

  syncTabs(defaultIndex);
  media.append(tablist, track);

  if (defaultIndex === 1) {
    window.requestAnimationFrame(() => {
      if (!track.isConnected) return;
      goTo(1, false);
    });
  }

  return media;
}

async function pollSnapshot(
  id: string,
  wrap: HTMLElement,
  showImage: (iso: string) => void
): Promise<boolean> {
  for (let i = 0; i < 6; i++) {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    if (!wrap.isConnected) return true;
    try {
      const res = await fetch(`/api/snapshot/${encodeURIComponent(id)}?t=${Date.now()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const when = res.headers.get("X-Snapshot-Time") ?? new Date().toISOString();
        showImage(when);
        return true;
      }
    } catch {
      /* coba lagi */
    }
  }
  return false;
}

async function triggerSnapshot(
  id: string,
  wrap: HTMLElement,
  showImage: (iso: string) => void,
  showEmpty: (text: string) => void
): Promise<void> {
  try {
    const res = await fetch(`/api/snapshot/${encodeURIComponent(id)}/request`, { method: "POST" });
    if (!res.ok) {
      showEmpty("Belum ada snapshot untuk kamera ini");
      return;
    }
    const data = (await res.json()) as { status?: string };
    if (data.status === "ready" || data.status === "queued") {
      const got = await pollSnapshot(id, wrap, showImage);
      if (!got && !wrap.querySelector(".cam__snap")) {
        showEmpty(
          data.status === "queued"
            ? "Snapshot belum siap — dicoba di belakang, cek lagi nanti"
            : "Belum ada snapshot untuk kamera ini"
        );
      }
      return;
    }
    showEmpty("Belum ada snapshot untuk kamera ini");
  } catch {
    showEmpty("Belum ada snapshot untuk kamera ini");
  }
}

function buildArea(name: string, cameras: Camera[]): HTMLLIElement {
  const li = document.createElement("li");
  const details = document.createElement("details");
  details.className = "area";
  details.dataset.area = name;
  details.open = openAreas.has(name) || currentFiltersActive();

  const summary = document.createElement("summary");
  const count = document.createElement("span");
  count.className = "area__count";
  count.textContent = String(cameras.length);
  const label = document.createElement("span");
  label.className = "area__name";
  const b = document.createElement("b");
  b.textContent = name;
  label.appendChild(b);
  const chev = document.createElement("span");
  chev.className = "area__chevron";
  chev.appendChild(chevron(20));
  summary.append(count, label, chev);
  details.appendChild(summary);

  const body = document.createElement("div");
  body.className = "area__body";
  const list = document.createElement("ul");
  list.className = "cams";
  for (const c of cameras) list.appendChild(buildCameraRow(c));
  body.appendChild(list);
  details.appendChild(body);

  details.addEventListener("toggle", () => {
    if (details.open) openAreas.add(name);
    else openAreas.delete(name);
    scheduleRailUpdate();
  });

  li.appendChild(details);
  return li;
}

function render() {
  if (!payload) return;
  const active = currentFiltersActive();
  const filtered = payload.cameras.filter(matches);

  const groups = new Map<string, Camera[]>();
  for (const c of filtered) {
    const arr = groups.get(c.area);
    if (arr) arr.push(c);
    else groups.set(c.area, [c]);
  }
  const areaNames = [...groups.keys()].sort((a, b) => collator.compare(a, b));

  el.areas.replaceChildren();
  for (const name of areaNames) {
    const cams = (groups.get(name) as Camera[]).slice().sort((a, b) => collator.compare(a.name, b.name));
    el.areas.appendChild(buildArea(name, cams));
  }

  const total = payload.count;
  el.resultMeta.textContent =
    areaNames.length === 0
      ? "Tidak ada hasil"
      : active
        ? `${filtered.length} kamera · ${areaNames.length} kecamatan (dari ${total})`
        : `${total} kamera · ${areaNames.length} kecamatan`;

  el.empty.hidden = filtered.length > 0;
  el.reset.hidden = !active;
  scheduleRailUpdate();
}

function populateDinasFilter(data: Payload) {
  for (const d of data.dinas) {
    const opt = document.createElement("option");
    opt.value = d.name;
    opt.textContent = `${d.name} · ${d.count}`;
    el.dinas.appendChild(opt);
  }
}

function fillMasthead(data: Payload) {
  el.totalCount.textContent = String(data.count);
  let meta = `Diperbarui ${formatUpdated(data.updatedAt)} · data di-cache ${Math.round(
    data.ttlSeconds / 3600
  )} jam`;
  if (data.cache === "stale") meta += " · salinan terakhir";
  el.meta.textContent = meta;
}

function showError(message: string) {
  el.loading.hidden = true;
  el.error.hidden = false;
  el.empty.hidden = true;
  el.errorDetail.textContent = message || "Periksa koneksi Anda, lalu coba lagi.";
}

async function load() {
  el.loading.hidden = false;
  el.error.hidden = true;
  el.empty.hidden = true;
  el.areas.replaceChildren();
  try {
    const res = await fetch("/api/cctvs", { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as Payload;
    if (!Array.isArray(data.cameras)) throw new Error("Format data tidak dikenal");
    payload = data;
    el.dinas.replaceChildren();
    const optAll = document.createElement("option");
    optAll.value = "";
    optAll.textContent = "Semua dinas";
    el.dinas.appendChild(optAll);
    populateDinasFilter(data);
    fillMasthead(data);
    el.loading.hidden = true;
    render();
  } catch (err) {
    showError(err instanceof Error ? err.message : "");
  }
}

/* ── Papan area mengambang: tanda area yang sedang dibaca ───── */
function scheduleRailUpdate() {
  window.requestAnimationFrame(updateRailPlate);
}

function updateRailPlate() {
  const toolbarBottom = el.toolbar.getBoundingClientRect().bottom;
  let activeArea: HTMLElement | null = null;
  const open = el.areas.querySelectorAll<HTMLDetailsElement>("details.area[open]");
  for (const d of open) {
    const summary = d.querySelector("summary");
    const body = d.querySelector(".area__body");
    if (!summary || !body) continue;
    const sr = summary.getBoundingClientRect();
    const br = body.getBoundingClientRect();
    if (sr.top < toolbarBottom && br.bottom > toolbarBottom + 48) {
      activeArea = d;
    }
  }
  if (!activeArea) {
    el.railPlate.hidden = true;
    railAreaId = null;
    return;
  }
  el.railPlate.hidden = false;
  const areaName = activeArea.dataset.area ?? "";
  const countEl = activeArea.querySelector(".area__count");
  el.railPlateName.textContent = areaName;
  el.railPlateCount.textContent = countEl ? countEl.textContent ?? "" : "";
  railAreaId = areaName;
}

/* ── Events ────────────────────────────────────────────────── */
function scrollToResults() {
  const toolbarH = el.toolbar.getBoundingClientRect().height;
  const top = el.areas.getBoundingClientRect().top + window.scrollY - toolbarH - 10;
  window.scrollTo({ top: Math.max(0, top) });
}

let searchTimer: number | undefined;
el.search.addEventListener("input", () => {
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    query = el.search.value;
    render();
    scrollToResults();
  }, 110);
});

el.dinas.addEventListener("change", () => {
  dinasFilter = el.dinas.value;
  render();
  scrollToResults();
});

const clearFilters = () => {
  query = "";
  dinasFilter = "";
  el.search.value = "";
  el.dinas.value = "";
  render();
  scrollToResults();
  el.search.focus({ preventScroll: true });
};
el.reset.addEventListener("click", clearFilters);
el.emptyReset.addEventListener("click", clearFilters);
el.retry.addEventListener("click", load);

el.railPlate.addEventListener("click", () => {
  if (!railAreaId) return;
  const target = el.areas.querySelector<HTMLElement>(
    `details.area[data-area="${CSS.escape(railAreaId)}"]`
  );
  if (target) {
    target.scrollIntoView({ behavior: "smooth", block: "start" });
  }
});

window.addEventListener("scroll", scheduleRailUpdate, { passive: true });
window.addEventListener("resize", scheduleRailUpdate);

load();
