/* OMU — mobile prototype. Plain JavaScript, no build step. */
(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const view = $("#view");
  const app = $("#app");

  /* ---------------- helpers ---------------- */
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const money = (n) => "$" + (Number.isInteger(n) ? n.toLocaleString("en-US")
    : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

  const cap = (s) => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;

  const byId = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));
  const listingsOf = (pid) => LISTINGS.filter((l) => l.pid === pid);
  const STATUS_ORDER = { Verified: 0, Unclear: 1, Incorrect: 2 };
  const MARKET_NAME = { Facebook: "Facebook Marketplace", eBay: "eBay", Craigslist: "Craigslist", Chairish: "Chairish", AptDeco: "AptDeco" };
  const MARKET_MARK = { Facebook: "f", eBay: "e", Craigslist: "CL", Chairish: "C", AptDeco: "A" };
  const CHECKED_ON = "Checked Dec 3, 2026";

  // Seller links for a product, cheapest first (same price → Verified before Unclear before Incorrect)
  const sortedListings = (pid) => listingsOf(pid).slice().sort((a, b) =>
    a.price - b.price || STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);

  /* Things kept in this browser only */
  const store = {
    getSet(key) { try { return new Set(JSON.parse(localStorage.getItem(key) || "[]")); } catch { return new Set(); } },
    setSet(key, set) { try { localStorage.setItem(key, JSON.stringify([...set])); } catch { /* storage blocked */ } },
    get(key) { try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; } },
    set(key, val) { try { val === null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(val)); } catch { /* storage blocked */ } }
  };
  let savedProducts = store.getSet("omu_saved_products");
  let savedListings = store.getSet("omu_saved_listings");
  let account = store.get("omu_account");          // { name, email } — never a password
  let noticeSeen = !!store.get("omu_notice_seen");

  /* ---------------- icons ---------------- */
  const ICON = {
    search: '<svg viewBox="0 0 24 24"><circle cx="13.5" cy="10.5" r="6"/><path d="M9.2 14.8 4.5 19.5"/></svg>',
    bell: '<svg viewBox="0 0 24 24"><path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
    arrow: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    out: '<svg viewBox="0 0 24 24"><path d="M8 16 16 8M9 8h7v7"/></svg>',
    heart: '<svg viewBox="0 0 24 24"><path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z"/></svg>',
    x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    chevron: '<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>'
  };
  // Drawings for pieces without photos
  const CAT_ICON = {
    Seating: '<svg viewBox="0 0 48 48"><path d="M15 6h18v18H15zM12 24h24v5H12zM15 29l-2 14M33 29l2 14M24 29v8"/></svg>',
    Lighting: '<svg viewBox="0 0 48 48"><path d="M24 4v8"/><path d="M12 26a12 12 0 0 1 24 0z"/><path d="M20 30a4 4 0 0 0 8 0"/></svg>',
    Tables: '<svg viewBox="0 0 48 48"><ellipse cx="24" cy="12" rx="15" ry="4"/><path d="M24 16v22M15 42h18"/></svg>',
    Desks: '<svg viewBox="0 0 48 48"><path d="M4 16h40M8 16v24M40 16v24M26 16v14h14M26 23h14"/></svg>',
    Storage: '<svg viewBox="0 0 48 48"><rect x="12" y="6" width="24" height="36" rx="10"/><path d="M12 18h24M12 30h24"/><circle cx="20" cy="12" r="1.5"/><circle cx="20" cy="24" r="1.5"/><circle cx="20" cy="36" r="1.5"/></svg>'
  };

  // Photo slot: images/P01-1.jpg … P01-8.jpg; pieces without photos show "Not available"
  const photo = (p, n = 1, extraClass = "") => p.photos
    ? `<div class="ph ${extraClass}">${CAT_ICON[p.category]}
       <img src="images/${p.id}-${n}.jpg" alt="${esc(p.name)} photo ${n}" ${n > 1 ? 'loading="lazy"' : ""} onerror="this.remove()">
     </div>`
    : `<div class="ph na ${extraClass}">${CAT_ICON[p.category]}<span class="na-label">Not available</span></div>`;

  /* ---------------- filters ---------------- */
  const PRICE_CAP = 1200;   // slider top: "$1,200+" means no upper limit
  const filters = { min: 0, max: PRICE_CAP, category: "All", area: "any" };

  const priceOk = (price, f) => price >= f.min && (f.max >= PRICE_CAP || price <= f.max);
  const priceActive = (f = filters) => f.min > 0 || f.max < PRICE_CAP;

  function priceText(f) {
    if (!priceActive(f)) return "Any price";
    if (f.min === 0) return `Up to ${money(f.max)}`;
    if (f.max >= PRICE_CAP) return `${money(f.min)}+`;
    return `${money(f.min)}–${money(f.max)}`;
  }

  // Listings that count for a product under the given filters (Incorrect never counts)
  function usableListings(pid, f = filters) {
    return listingsOf(pid).filter((l) =>
      l.status !== "Incorrect" && priceOk(l.price, f) && (f.area === "any" || l.nyPickup));
  }

  // The "from" price shown on a tile: cheapest usable link, else cheapest non-Incorrect link
  function fromPrice(pid, f = filters) {
    const usable = usableListings(pid, f);
    const pool = usable.length ? usable : listingsOf(pid).filter((l) => l.status !== "Incorrect");
    return pool.length ? Math.min(...pool.map((l) => l.price)) : null;
  }

  // Every product list is cheapest first; pieces with no seller links go last
  function byPrice(products, f = filters) {
    return products.slice().sort((a, b) => {
      const pa = fromPrice(a.id, f), pb = fromPrice(b.id, f);
      if (pa === null && pb === null) return 0;
      if (pa === null) return 1;
      if (pb === null) return -1;
      return pa - pb;
    });
  }

  function filteredProducts(f = filters) {
    const open = !priceActive(f) && f.area === "any";
    return byPrice(PRODUCTS.filter((p) =>
      (f.category === "All" || p.category === f.category) &&
      (usableListings(p.id, f).length > 0 || (open && listingsOf(p.id).length === 0))), f);
  }

  const filtersActive = () => priceActive() || filters.category !== "All" || filters.area !== "any";
  const NO_FILTER = { min: 0, max: PRICE_CAP, category: "All", area: "any" };

  /* ---------------- search ---------------- */
  const CAT_WORDS = {
    Seating: ["chair", "chairs", "seat", "seats", "seating", "stool", "stools", "의자", "스툴"],
    Lighting: ["lamp", "lamps", "lamb", "lambs", "light", "lights", "lighting", "pendant", "pendants", "조명", "램프", "전등"],
    Tables: ["table", "tables", "테이블"],
    Desks: ["desk", "desks", "책상"],
    Storage: ["storage", "shelf", "shelves", "shelving", "cabinet", "수납", "선반"]
  };
  const TYPE_PHRASES = {
    "table lamp": "table lamp", "table lamps": "table lamp",
    "desk lamp": "desk lamp", "desk lamps": "desk lamp",
    "floor lamp": "floor lamp", "floor lamps": "floor lamp",
    "side table": "side table", "side tables": "side table",
    "stool": "stool", "stools": "stool"
  };
  const categoryOf = (word) => Object.keys(CAT_WORDS).find((c) => CAT_WORDS[c].includes(word));

  function searchProducts(raw) {
    const q = raw.trim().toLowerCase().replace(/\s+/g, " ");
    if (!q) return [];
    if (q === "*") return PRODUCTS.slice();
    if (TYPE_PHRASES[q]) return PRODUCTS.filter((p) => p.type === TYPE_PHRASES[q]);
    // Every word must match: a category word matches by category only,
    // anything else must appear in the name, maker, designer or material.
    const words = q.split(" ");
    return PRODUCTS.filter((p) => {
      const text = [p.name, p.maker, p.designer, p.material, p.type].join(" ").toLowerCase();
      return words.every((w) => {
        const cat = categoryOf(w);
        return cat ? p.category === cat : text.includes(w);
      });
    });
  }

  /* ---------------- shared pieces ---------------- */
  function tile(p, f = filters) {
    const min = fromPrice(p.id, f) ?? 0;
    const links = listingsOf(p.id).length;
    const on = savedProducts.has(p.id);
    return `
      <a class="tile" href="#/p/${p.id}">
        <div style="position:relative">
          ${photo(p, p.photos ? 6 : 1)}
          <button class="heart ${on ? "on" : ""}" data-save-product="${p.id}" aria-label="Save ${esc(p.name)}">${ICON.heart}</button>
        </div>
        <div class="name">${esc(p.name)}</div>
        <div class="meta">${links ? `${money(min)} · ${links} ${links === 1 ? "listing" : "listings"}` : "No listings yet"}</div>
      </a>`;
  }

  const grid = (products, f) => products.length
    ? `<div class="grid">${products.map((p) => tile(p, f)).join("")}</div>`
    : `<p class="empty">No finds match. Try changing the filters.</p>`;

  function setTab(name, cream) {
    document.querySelectorAll(".tabbar a").forEach((a) => a.classList.toggle("on", a.dataset.tab === name));
    app.classList.toggle("cream", !!cream);
  }

  /* ---------------- picks of the month ---------------- */
  // Well-known pieces that are listed for little right now. Price and place come from the listing data.
  const PICKS = [
    { pid: "P06", title: (p) => `The Eames shell chair, from ${p}`,
      text: (l) => `Charles and Ray Eames' molded chair dates to 1950 and is still made by Herman Miller. A white DSS listed as authentic and like new is in ${l.location} now.` },
    { pid: "P01", title: (p) => `A Vitra Panton for ${p}`,
      text: (l) => `Verner Panton's one-piece cantilevered chair was designed in 1959–60. A white Vitra version, date-stamped 2006, is listed in ${l.location}.` },
    { pid: "P08", title: (p) => `Noguchi's Akari, from ${p}`,
      text: (l) => `Isamu Noguchi began his Akari light sculptures in 1951: handmade washi paper over bamboo. One bought from the Noguchi store is listed in ${l.location}.` }
  ];

  function picksHtml() {
    const cards = PICKS.map((k) => {
      const p = byId[k.pid];
      const best = sortedListings(k.pid).find((l) => l.status === "Verified");
      if (!p || !best) return "";
      return `
        <a class="pick" href="#/p/${p.id}">
          ${p.photos ? `<img src="images/${p.id}-6.jpg" alt="${esc(p.name)}" loading="lazy">` : ""}
          <div class="pick-body">
            <div class="pick-eyebrow">${esc(p.category)} · ${esc(p.designer)}</div>
            <div class="pick-title">${esc(k.title(money(best.price)))}</div>
            <p class="pick-text">${esc(k.text(best))}</p>
            <span class="pick-cta">See the listing ${ICON.arrow}</span>
          </div>
        </a>`;
    }).join("");
    return `
      <div class="row-head">
        <h3 class="section-title">Picks of the month</h3>
      </div>
      <div class="picks">${cards}</div>`;
  }

  /* ---------------- pages ---------------- */
  function renderHome() {
    setTab("home", false);
    const products = filteredProducts();
    const priceLabel = priceActive() ? priceText(filters) : "Price";
    const catLabel = filters.category === "All" ? "Category" : filters.category;
    const areaLabel = filters.area === "ny" ? "NY pickup" : "Pickup Area";

    view.innerHTML = `
      <div class="fade-in">
        <header class="brand">
          <h1>OMU</h1>
          <button class="icon-btn dark ${noticeSeen ? "" : "dot"} bell" data-open-notice aria-label="Saved find updates">${ICON.bell}</button>
        </header>
        <div class="pad">
          <button class="search-pill" id="openSearch">${ICON.search}<span>Search furniture, maker, material</span></button>
          <div class="chips">
            <button class="chip ${priceActive() ? "on" : ""}" data-open-sheet="price">${esc(priceLabel)}</button>
            <button class="chip ${filters.category !== "All" ? "on" : ""}" data-open-sheet="category">${esc(catLabel)}</button>
            <button class="chip ${filters.area !== "any" ? "on" : ""}" data-open-sheet="area">${esc(areaLabel)}</button>
          </div>
          ${filtersActive() ? "" : picksHtml()}
          <div class="row-head">
            <span>${products.length} finds${filtersActive() ? ` · <button id="clearFilters" style="text-decoration:underline">clear</button>` : ""}</span>
            <a class="muted" href="#/search?q=*">View all →</a>
          </div>
          ${grid(products)}
        </div>
      </div>`;

    $("#openSearch").addEventListener("click", () => { location.hash = "#/search"; });
    const clear = $("#clearFilters");
    if (clear) clear.addEventListener("click", () => { Object.assign(filters, NO_FILTER); renderHome(); });
  }

  function renderSearch(initial = "") {
    setTab("", true);
    view.innerHTML = `
      <div class="cream-page fade-in">
        <button class="icon-btn" data-back aria-label="Back">${ICON.back}</button>
        <h2>Search furniture</h2>
        <label class="search-box">
          ${ICON.search}
          <input id="q" type="search" inputmode="search" enterkeyhint="search"
                 placeholder="Piece, designer, material…" autocomplete="off" value="${esc(initial === "*" ? "" : initial)}">
          <button class="clear" id="qClear" aria-label="Clear" hidden>${ICON.x}</button>
        </label>
        <div id="results"></div>
      </div>`;

    const input = $("#q");
    const clearBtn = $("#qClear");
    const results = $("#results");
    const suggestions = [
      ["Cesca chair", "Cesca chair"], ["Chairs", "chairs"], ["Desks", "desk"],
      ["Lamps", "lamp"], ["Tables", "table"], ["Browse all furniture", "*"]
    ];

    function draw(q) {
      clearBtn.hidden = !q || q === "*";
      if (!q) {
        results.innerHTML = `
          <p class="label">Suggested searches</p>
          ${suggestions.map(([label, val]) =>
            `<button class="suggest" data-q="${esc(val)}">${esc(label)}${ICON.arrow}</button>`).join("")}
          <p class="hint">Try a type (chair, desk, lamp, table, storage), a maker or a material.</p>`;
        return;
      }
      const found = byPrice(searchProducts(q), NO_FILTER);
      results.innerHTML = `
        <p class="result-count"><b>${found.length}</b> ${found.length === 1 ? "find" : "finds"}${q === "*" ? "" : ` for “${esc(q)}”`}</p>
        ${found.length
          ? `<div class="grid">${found.map((p) => tile(p, NO_FILTER)).join("")}</div>`
          : `<p class="empty" style="color:var(--muted-ink)">Nothing matches “${esc(q)}”. Try chair, desk or lamp.</p>`}`;
    }

    results.addEventListener("click", (e) => {
      const s = e.target.closest("[data-q]");
      if (!s) return;
      const val = s.dataset.q;
      input.value = val === "*" ? "" : val;
      draw(val);
    });
    input.addEventListener("input", () => draw(input.value.trim()));
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") input.blur(); });
    clearBtn.addEventListener("click", (e) => { e.preventDefault(); input.value = ""; draw(""); input.focus(); });

    draw(initial);
    if (!initial) setTimeout(() => input.focus(), 60);
  }

  // Detail card: price → name·status → location·pickup → source·verification → button
  function detailCard(p, l, isLowest = false) {
    const saved = savedListings.has(l.url);
    return `
      <article class="detail" aria-live="polite">
        <div class="d-price"><b>${money(l.price)}</b>${isLowest ? '<span class="tag-lowest inline">Lowest verified</span>' : ""}${l.priceNote ? `<span>${esc(l.priceNote)}</span>` : ""}</div>

        <div class="d-name">
          <h4>${esc(p.name)}</h4>
          <span class="pill ${l.status}">${l.status}</span>
        </div>

        <div class="d-block">
          <dl class="d-rows">
            <dt>Location</dt><dd>${esc(l.location)}</dd>
            <dt>Pickup / shipping</dt><dd>${esc(l.shipping)}</dd>
          </dl>
        </div>

        <div class="d-block">
          <div class="d-source">
            <span class="logo ${l.market}">${MARKET_MARK[l.market]}</span>
            <div><div class="src-name">${esc(MARKET_NAME[l.market])}</div><div class="src-date">${CHECKED_ON}</div></div>
          </div>
          <p class="d-evidence">${esc(l.evidence)}</p>
          ${l.check ? `<p class="d-check"><b>Check:</b> ${esc(l.check)}</p>` : ""}
        </div>

        <div class="d-foot">
          <a class="visit" href="${esc(l.url)}" target="_blank" rel="noopener">Visit seller site ${ICON.out}</a>
          <button class="heart ${saved ? "on" : ""}" data-save-listing="${esc(l.url)}" aria-label="Save this listing">${ICON.heart}</button>
        </div>
      </article>`;
  }

  function renderProduct(pid, selIndex = null) {
    const p = byId[pid];
    if (!p) { location.hash = "#/"; return; }
    setTab("", false);

    const all = sortedListings(pid);
    const lowestVerified = all.find((l) => l.status === "Verified");
    const nyCount = all.filter((l) => l.nyPickup && l.status !== "Incorrect").length;
    const on = savedProducts.has(pid);
    const slides = p.photos ? [6, 2, 5, 1, 3, 4, 7, 8] : [1];   // close-up first, then the rest of the Figma set

    const nyText = nyCount === 0 ? "none with NYC pickup" : `${nyCount} with NYC pickup`;
    const summary = all.length
      ? `<div class="s1">Secondhand · ${all.length} ${all.length === 1 ? "listing" : "listings"} · ${nyText}</div>
         <div class="s2">Finish and condition vary by listing</div>`
      : `<div class="s1">Secondhand · No listings yet</div>
         <div class="s2">Listings haven't been checked for this find yet</div>`;

    const offerLabel = (l) => `<div class="o-label ${l.status}">${l.status}</div>`;

    const offers = all.length ? `
      <h3 class="section-title">Prices</h3>
      <div class="offers" role="list">
        ${all.map((l, i) => `
          <button class="offer ${l === lowestVerified ? "is-lowest" : ""}" role="listitem" data-offer="${i}" aria-expanded="false"
                  aria-label="${money(l.price)}, ${l.status}${l === lowestVerified ? ", lowest verified price" : ""}, ${esc(l.market)}. Show details">
            ${l === lowestVerified ? '<span class="tag-lowest">Lowest</span>' : ""}
            <span class="o-chev">${ICON.chevron}</span>
            <div class="o-price">${money(l.price)}</div>
            <div>${offerLabel(l)}<div class="o-market">${esc(l.market)}</div></div>
          </button>`).join("")}
      </div>
      <p class="offers-hint" id="offersHint">Tap a price to see the details.</p>
      <div id="detailSlot"></div>`
      : `<div class="no-links"><b>No listings yet</b><p>This find hasn't been matched to secondhand listings yet. They'll appear here once they're checked.</p></div>`;

    const materials = p.material.split(",").map((s) => cap(s.trim())).join(" · ");

    view.innerHTML = `
      <div class="fade-in">
        <header class="brand">
          <h1>OMU</h1>
          <button class="icon-btn back" data-back aria-label="Back">${ICON.back}</button>
        </header>

        <div class="gallery" id="gallery">${slides.map((n) => photo(p, n)).join("")}</div>
        <div class="dots" id="dots">${slides.length > 1 ? slides.map((n, i) => `<i class="${i === 0 ? "on" : ""}"></i>`).join("") : ""}</div>

        <div class="pad">
          <div class="title-row">
            <h2>${esc(p.name)}</h2>
            <button class="heart ${on ? "on" : ""}" data-save-product="${p.id}" aria-label="Save">${ICON.heart}</button>
          </div>
          <div class="summary">${summary}</div>

          ${offers}

          <section class="details">
            <h3 class="section-title">Product details</h3>
            <dl>
              <dt>Category</dt><dd>${esc(cap(p.type))}</dd>
              <dt>Maker</dt><dd>${esc(p.maker)}</dd>
              <dt>Designer</dt><dd>${esc(p.designer)}</dd>
              <dt>Materials</dt><dd>${esc(materials)}</dd>
              <dt>Condition</dt><dd>Varies by listing</dd>
              <dt>Dimensions</dt><dd>See seller listing</dd>
            </dl>
          </section>
          <p class="audit-note">Links checked Dec 3, 2026. Prices and shipping can change — confirm on the seller's page.</p>
        </div>
      </div>`;

    // Price boxes + swipeable detail cards.
    // Tap a price to open its card; swipe the card left/right to move between sellers
    // (the highlighted price box follows); tap the highlighted price again to close.
    const slot = $("#detailSlot");
    const hint = $("#offersHint");
    const offerBtns = [...document.querySelectorAll(".offer")];
    let current = null;
    let track = null;

    function highlight(i) {
      offerBtns.forEach((b) => {
        const onNow = Number(b.dataset.offer) === i;
        b.classList.toggle("on", onNow);
        b.setAttribute("aria-expanded", String(onNow));
      });
    }
    function cardLeft(i) {
      const card = track.children[i];
      return card.offsetLeft - track.offsetLeft;
    }
    function openTrack(i, smooth) {
      if (!track) {
        slot.innerHTML = `<div class="detail-track" id="detailTrack">${all.map((l) => detailCard(p, l, l === lowestVerified)).join("")}</div>
          ${all.length > 1 ? `<p class="swipe-hint">Swipe the card to see the other listings</p>` : ""}`;
        track = $("#detailTrack");
        let ticking = false;
        track.addEventListener("scroll", () => {
          if (ticking) return;
          ticking = true;
          requestAnimationFrame(() => {
            ticking = false;
            if (!track) return;
            let idx = 0, best = Infinity;
            [...track.children].forEach((c, k) => {
              const d = Math.abs(cardLeft(k) - track.scrollLeft);
              if (d < best) { best = d; idx = k; }
            });
            if (idx !== current) { current = idx; highlight(idx); }
          });
        }, { passive: true });
        smooth = false;
      }
      current = i;
      highlight(i);
      hint.hidden = true;
      track.scrollTo({ left: cardLeft(i), behavior: smooth ? "smooth" : "auto" });
    }
    function closeTrack() {
      current = null; track = null;
      slot.innerHTML = "";
      highlight(null);
      hint.hidden = false;
    }

    offerBtns.forEach((b) => b.addEventListener("click", (ev) => {
      if (ev.detail > 0) b.blur();          // pointer tap: drop focus so no outline lingers
      const i = Number(b.dataset.offer);
      if (current === i) { closeTrack(); return; }
      const wasOpen = !!track;
      openTrack(i, wasOpen);
      if (!wasOpen) slot.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }));
    if (slot && selIndex !== null && all[selIndex]) {
      openTrack(selIndex, false);
      setTimeout(() => slot.scrollIntoView({ behavior: "smooth", block: "center" }), 250);
    }

    // Gallery: the photo in the centre grows, its neighbours shrink; dots follow the swipe
    const gal = $("#gallery");
    const dots = [...$("#dots").children];
    const slideEls = [...gal.children];
    let ticking = false;
    function updateGallery() {
      ticking = false;
      const g = gal.getBoundingClientRect();
      const mid = g.left + g.width / 2;
      let idx = 0, best = Infinity;
      slideEls.forEach((s, i) => {
        const r = s.getBoundingClientRect();
        const dist = Math.abs(r.left + r.width / 2 - mid);
        const t = Math.min(1, dist / s.offsetWidth);
        s.style.transform = `scale(${(1 - 0.16 * t).toFixed(3)})`;
        s.style.opacity = (1 - 0.25 * t).toFixed(3);
        if (dist < best) { best = dist; idx = i; }
      });
      dots.forEach((d, i) => d.classList.toggle("on", i === idx));
    }
    gal.addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(updateGallery); } }, { passive: true });
    window.addEventListener("resize", updateGallery, { passive: true });
    updateGallery();
  }

  function renderSaved() {
    setTab("saved", true);
    const products = byPrice(PRODUCTS.filter((p) => savedProducts.has(p.id)), NO_FILTER);
    const listings = LISTINGS.filter((l) => savedListings.has(l.url)).sort((a, b) => a.price - b.price);
    view.innerHTML = `
      <div class="cream-page fade-in">
        <h2>Saved</h2>
        ${products.length
          ? `<div class="grid">${products.map((p) => tile(p, NO_FILTER)).join("")}</div>`
          : `<p class="hint">Tap the heart on a find to keep it here.</p>`}
        ${listings.length ? `<p class="label">Saved listings</p>${listings.map((l) => {
          const idx = sortedListings(l.pid).indexOf(l);
          return `<a class="menu-row" href="#/p/${l.pid}?sel=${idx}">${esc(byId[l.pid].name)}<span>${money(l.price)} · ${esc(l.market)} ${ICON.chevron}</span></a>`;
        }).join("")}` : ""}
      </div>`;
  }

  /* ---------------- profile: sign in / account ---------------- */
  function renderProfile(mode = "signin") {
    setTab("profile", true);
    if (account) { renderAccount(); return; }
    const creating = mode === "create";
    view.innerHTML = `
      <div class="cream-page fade-in">
        <div class="auth-brand">OMU</div>
        <h2>${creating ? "Create your account" : "Sign in"}</h2>
        <p class="auth-sub">${creating ? "Save finds, follow prices and get alerts when a saved listing changes." : "Welcome back. Your saved finds and alerts follow you on every device."}</p>
        <form id="authForm" novalidate>
          ${creating ? `<label class="field-label" for="aName">Name</label>
          <div class="field"><input id="aName" autocomplete="name" placeholder="Your name"></div>` : ""}
          <label class="field-label" for="aEmail">Email</label>
          <div class="field"><input id="aEmail" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com"></div>
          <label class="field-label" for="aPass">Password</label>
          <div class="field"><input id="aPass" type="password" autocomplete="${creating ? "new-password" : "current-password"}" placeholder="${creating ? "At least 8 characters" : "Password"}">
            <button type="button" class="toggle" id="aShow">Show</button></div>
          ${creating ? "" : `<div class="auth-row"><button type="button" id="aForgot">Forgot password?</button></div>`}
          <p class="auth-error" id="aError" hidden></p>
          <button class="primary" type="submit">${creating ? "Create account" : "Sign in"}</button>
        </form>
        <div class="divider">or</div>
        <button class="outline-btn" data-social>Continue with Apple</button>
        <button class="outline-btn" data-social>Continue with Google</button>
        <p class="auth-foot">${creating
          ? `Already have an account? <button class="link-btn" id="aSwitch">Sign in</button>`
          : `New to OMU? <button class="link-btn" id="aSwitch">Create an account</button>`}</p>
        <p class="proto-note">Prototype: sign-in isn't connected to a server yet. Your password isn't saved or sent anywhere.</p>
      </div>`;

    const err = $("#aError");
    const showErr = (msg) => { err.textContent = msg; err.hidden = false; };
    $("#aShow").addEventListener("click", () => {
      const f = $("#aPass"); const show = f.type === "password";
      f.type = show ? "text" : "password"; $("#aShow").textContent = show ? "Hide" : "Show";
    });
    $("#aSwitch").addEventListener("click", () => renderProfile(creating ? "signin" : "create"));
    const forgot = $("#aForgot");
    if (forgot) forgot.addEventListener("click", () => showErr("Password reset isn't connected in this prototype."));
    document.querySelectorAll("[data-social]").forEach((b) =>
      b.addEventListener("click", () => showErr(`${b.textContent.replace("Continue with ", "")} sign-in isn't connected in this prototype.`)));
    $("#authForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const email = $("#aEmail").value.trim();
      const pass = $("#aPass").value;
      const name = creating ? $("#aName").value.trim() : "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showErr("Enter a valid email address.");
      if (pass.length < (creating ? 8 : 1)) return showErr(creating ? "Use at least 8 characters for your password." : "Enter your password.");
      account = { name: name || cap(email.split("@")[0]), email };
      store.set("omu_account", account);       // name and email only
      renderAccount();
    });
  }

  function renderAccount() {
    setTab("profile", true);
    view.innerHTML = `
      <div class="cream-page fade-in">
        <h2>Profile</h2>
        <div class="account-card">
          <div class="avatar">${esc(account.name.charAt(0).toUpperCase())}</div>
          <div><b>${esc(account.name)}</b><span>${esc(account.email)}</span></div>
        </div>
        <p class="label">Your OMU</p>
        <a class="menu-row" href="#/saved">Saved finds<span>${savedProducts.size} ${ICON.chevron}</span></a>
        <div class="menu-row">Home region<span>New York</span></div>
        <div class="menu-row">Saved-find alerts<span>On</span></div>
        <button class="outline-btn" id="signOut" style="margin-top:26px">Sign out</button>
        <p class="proto-note">Prototype: this account lives only in this browser.</p>
      </div>`;
    $("#signOut").addEventListener("click", () => { account = null; store.set("omu_account", null); renderProfile(); });
  }

  /* ---------------- saved-find update (bell) ---------------- */
  // Prototype example built from real audit data: a West Elm desk listing whose pickup window has passed.
  const NOTICE = { pid: "P15", market: "Craigslist", reason: "The seller asked for pickup on <b>Nov 20–22</b>, and those dates have passed." };

  function openNotice() {
    const p = byId[NOTICE.pid];
    const list = sortedListings(NOTICE.pid);
    const gone = list.find((l) => l.market === NOTICE.market);
    const others = list.filter((l) => l !== gone && l.status !== "Incorrect");
    const alt = others[0];
    const altIndex = alt ? list.indexOf(alt) : null;
    $("#noticeCard").innerHTML = `
      <div class="n-eyebrow">OMU / Saved find update</div>
      <h2 class="n-title" id="noticeTitle">A saved listing may no longer be available</h2>
      <div class="n-item">
        ${photo(p, 6)}
        <div>
          <div class="n-name">${esc(p.name)}</div>
          <div class="n-listing">${esc(gone.market)} · ${esc(gone.location)} · ${money(gone.price)}</div>
        </div>
      </div>
      <p class="n-reason">${NOTICE.reason}${alt ? ` ${others.length === 1 ? "Another listing" : `${others.length} other listings`} still ${others.length === 1 ? "has" : "have"} it, from <b>${money(alt.price)}</b> on ${esc(MARKET_NAME[alt.market])}.` : ""}</p>
      <div class="n-actions">
        <button class="primary" id="noticeGo">Compare other listings ${ICON.arrow}</button>
        <button class="n-dismiss" data-close-notice>Dismiss</button>
      </div>`;
    $("#notice").hidden = false;
    document.documentElement.classList.add("lock");
    setTimeout(() => $("#noticeGo")?.focus({ preventScroll: true }), 50);
    $("#noticeGo").addEventListener("click", () => {
      closeNotice();
      location.hash = `#/p/${NOTICE.pid}${altIndex !== null ? `?sel=${altIndex}` : ""}`;
    });
  }
  function closeNotice() {
    $("#notice").hidden = true;
    document.documentElement.classList.remove("lock");
    noticeSeen = true;
    store.set("omu_notice_seen", true);
    document.querySelectorAll(".bell").forEach((b) => b.classList.remove("dot"));
  }

  /* ---------------- filter sheet ---------------- */
  const sheet = $("#sheet");
  const scrim = $("#scrim");
  const applyBtn = $("#sheetApply");
  const rMin = $("#rangeMin"), rMax = $("#rangeMax");
  let draft = null;

  function paintRange() {
    rMin.value = draft.min; rMax.value = draft.max;
    const a = (draft.min / PRICE_CAP) * 100, b = (draft.max / PRICE_CAP) * 100;
    $("#rangeFill").style.left = a + "%";
    $("#rangeFill").style.width = (b - a) + "%";
    $("#rangeReadout").textContent = `${money(draft.min)} – ${draft.max >= PRICE_CAP ? money(PRICE_CAP) + "+" : money(draft.max)}`;
    document.querySelectorAll("#pricePresets button").forEach((btn) =>
      btn.classList.toggle("on", Number(btn.dataset.min) === draft.min && Number(btn.dataset.max) === draft.max));
  }
  function paintSheet() {
    sheet.querySelectorAll(".seg[data-key]").forEach((seg) => {
      const key = seg.dataset.key;
      seg.querySelectorAll("button").forEach((b) => b.classList.toggle("on", draft[key] === b.dataset.v));
    });
    paintRange();
    const n = filteredProducts(draft).length;
    applyBtn.textContent = n ? `Show ${n} ${n === 1 ? "find" : "finds"}` : "No finds — change filters";
    applyBtn.disabled = n === 0;
  }
  function openSheet(section) {
    draft = { ...filters };
    sheet.querySelectorAll(".sheet-section").forEach((s) => { s.hidden = s.dataset.section !== section; });
    paintSheet();
    sheet.style.transform = "";
    sheet.classList.add("open");
    scrim.classList.add("open");
    document.documentElement.classList.add("lock");
  }
  function closeSheet() {
    sheet.style.transform = "";
    sheet.classList.remove("open");
    scrim.classList.remove("open");
    if ($("#notice").hidden) document.documentElement.classList.remove("lock");
  }

  rMin.addEventListener("input", () => { draft.min = Math.min(Number(rMin.value), draft.max - 10); paintSheet(); });
  rMax.addEventListener("input", () => { draft.max = Math.max(Number(rMax.value), draft.min + 10); paintSheet(); });
  // Let the handle nearest the finger win when the two overlap
  $("#range").addEventListener("pointerdown", (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const v = ((e.clientX - rect.left) / rect.width) * PRICE_CAP;
    const nearMin = Math.abs(v - draft.min) <= Math.abs(v - draft.max);
    rMin.style.zIndex = nearMin ? 3 : 2;
    rMax.style.zIndex = nearMin ? 2 : 3;
  });
  sheet.addEventListener("click", (e) => {
    const preset = e.target.closest("#pricePresets button");
    if (preset) { draft.min = Number(preset.dataset.min); draft.max = Number(preset.dataset.max); paintSheet(); return; }
    const b = e.target.closest(".seg[data-key] button");
    if (!b) return;
    draft[b.parentElement.dataset.key] = b.dataset.v;
    paintSheet();
  });
  applyBtn.addEventListener("click", () => {
    Object.assign(filters, draft);
    closeSheet();
    if (location.hash === "" || location.hash === "#/") renderHome(); else location.hash = "#/";
  });
  $("#sheetClose").addEventListener("click", closeSheet);
  scrim.addEventListener("click", closeSheet);

  // Drag the sheet down by its top to close it (the slider keeps its own drag)
  let startY = null, dy = 0;
  sheet.addEventListener("touchstart", (e) => {
    if (sheet.scrollTop > 0 || e.target.closest(".range")) return;
    startY = e.touches[0].clientY; dy = 0;
    sheet.style.transition = "none";
  }, { passive: true });
  sheet.addEventListener("touchmove", (e) => {
    if (startY === null) return;
    dy = Math.max(0, e.touches[0].clientY - startY);
    sheet.style.transform = `translate(-50%, ${dy}px)`;
  }, { passive: true });
  sheet.addEventListener("touchend", () => {
    if (startY === null) return;
    sheet.style.transition = "";
    if (dy > 90) closeSheet(); else sheet.style.transform = "";
    startY = null;
  });

  /* ---------------- global clicks ---------------- */
  document.addEventListener("click", (e) => {
    const os = e.target.closest("[data-open-sheet]");
    if (os) { e.preventDefault(); openSheet(os.dataset.openSheet); return; }

    if (e.target.closest("[data-open-notice]")) { e.preventDefault(); openNotice(); return; }
    if (e.target.closest("[data-close-notice]")) { e.preventDefault(); closeNotice(); return; }

    if (e.target.closest("[data-back]")) {
      e.preventDefault();
      if (inAppSteps > 0) history.back(); else location.hash = "#/";
      return;
    }

    const sp = e.target.closest("[data-save-product]");
    if (sp) {
      e.preventDefault(); e.stopPropagation();
      const id = sp.dataset.saveProduct;
      savedProducts.has(id) ? savedProducts.delete(id) : savedProducts.add(id);
      store.setSet("omu_saved_products", savedProducts);
      document.querySelectorAll(`[data-save-product="${id}"]`).forEach((h) => h.classList.toggle("on", savedProducts.has(id)));
      return;
    }

    const sl = e.target.closest("[data-save-listing]");
    if (sl) {
      e.preventDefault();
      const url = sl.dataset.saveListing;
      savedListings.has(url) ? savedListings.delete(url) : savedListings.add(url);
      store.setSet("omu_saved_listings", savedListings);
      sl.classList.toggle("on", savedListings.has(url));
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { if (!$("#notice").hidden) closeNotice(); else closeSheet(); }
  });

  /* ---------------- router ---------------- */
  let inAppSteps = -1;
  function route() {
    inAppSteps++;
    closeSheet();
    $("#notice").hidden = true;
    document.documentElement.classList.remove("lock");
    const hash = location.hash.replace(/^#/, "") || "/";
    const [path, query = ""] = hash.split("?");
    const params = new URLSearchParams(query);

    if (path.startsWith("/p/")) renderProduct(path.slice(3), params.has("sel") ? Number(params.get("sel")) : null);
    else if (path === "/search") renderSearch(params.get("q") || "");
    else if (path === "/saved") renderSaved();
    else if (path === "/profile") renderProfile();
    else renderHome();

    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);
  route();
})();
