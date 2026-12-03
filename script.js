/* ==========================================================================
   Body Scent — shared script (use on every page)

   Element ids this file expects:
     product.html : #filter-bar, #product-list
     order.html   : #orderForm, #customerName, #contact, #items, #total, #note
     admin.html   : #ordersTable (with a <tbody> inside)

   Each part runs only if its elements exist on the page.
   ========================================================================== */

(function () {
  "use strict";

  /* ------------------------------------------------------------------------
     Config
     ------------------------------------------------------------------------ */
  var PRODUCTS_URL = "products.json";

  var ORDER_ENDPOINT =
    "https://script.google.com/macros/s/AKfycbxMGTrJEUvD-hvrYGZlYMYsSANnHieWzBT2QHMB17AagiTJedjZpaz_GQpXOtFXexU9/exec";

  var ORDERS_CSV_URL =
    "https://docs.google.com/spreadsheets/d/e/2PACX-1vSy1EQjVXIos7_hcjxRb7ENRqfGUuTDVHkNfmwd0Xcflwbz3pocjldTdLEeGqw3rrJl2YctQ42rxFUu/pub?gid=0&single=true&output=csv";

  var MOODS = [
    { key: "all", label: "ทั้งหมด" },
    { key: "fresh", label: "Fresh" },
    { key: "sweet", label: "Sweet" },
    { key: "confident", label: "Confident" },
    { key: "romance", label: "Romance" }
  ];

  var MOOD_LABELS = {
    fresh: "Fresh",
    sweet: "Sweet",
    confident: "Confident",
    romance: "Romance"
  };

  var TYPE_LABELS = {
    spray: "สเปรย์",
    rollon: "โรลออน"
  };

  /* ------------------------------------------------------------------------
     Small helpers
     ------------------------------------------------------------------------ */
  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function formatPrice(n) {
    return Number(n).toLocaleString("th-TH");
  }

  /* ========================================================================
     1) product.html — product cards + mood filter
     ======================================================================== */
  function initProducts() {
    var filterBar = document.getElementById("filter-bar");
    var list = document.getElementById("product-list");
    if (!filterBar || !list) return;

    var products = [];
    var currentMood = "all";

    // Mood from the URL, e.g. product.html?mood=fresh
    var moodParam = (new URLSearchParams(window.location.search).get("mood") || "")
      .trim()
      .toLowerCase();
    var validMood = MOODS.some(function (m) { return m.key === moodParam; });
    if (validMood) currentMood = moodParam;

    // ---- filter bar ----
    filterBar.classList.add("filter");
    MOODS.forEach(function (m) {
      var btn = el("button", null, m.label);
      btn.type = "button";
      btn.dataset.mood = m.key;
      btn.setAttribute("aria-pressed", m.key === currentMood ? "true" : "false");
      btn.addEventListener("click", function () {
        setMood(m.key);
      });
      filterBar.appendChild(btn);
    });

    function setMood(key) {
      currentMood = key;
      Array.prototype.forEach.call(filterBar.querySelectorAll("button"), function (b) {
        b.setAttribute("aria-pressed", b.dataset.mood === key ? "true" : "false");
      });

      // keep the URL in sync so the filtered view can be shared
      var url = new URL(window.location.href);
      if (key === "all") url.searchParams.delete("mood");
      else url.searchParams.set("mood", key);
      window.history.replaceState(null, "", url);

      render();
    }

    // ---- cards ----
    function buildOrderLink(p) {
      var itemName = p.size ? p.name + " " + p.size : p.name;
      var params = new URLSearchParams();
      params.set("item", itemName);
      params.set("price", String(p.price));
      return "order.html?" + params.toString();
    }

    function buildCard(p) {
      var card = el("article", "product-card");
      card.dataset.mood = p.mood;

      var media = el("div", "product-card__media");
      var img = el("img");
      img.src = p.image;
      img.alt = p.name;
      img.loading = "lazy";
      media.appendChild(img);

      var body = el("div", "product-card__body");

      var mood = el("p", "product-card__mood");
      mood.appendChild(el("span", "mood-dot"));
      mood.appendChild(document.createTextNode(MOOD_LABELS[p.mood] || p.mood));

      var name = el("h3", "product-card__name", p.name);

      // size, or the product type when there is no size (roll-on)
      var metaText = p.size ? p.size : TYPE_LABELS[p.type] || "";
      var meta = el("p", "product-card__meta", metaText);

      var footer = el("div", "product-card__footer");
      var price = el("span", "price", "฿" + formatPrice(p.price));

      var buy = el("a", "btn btn--accent", "สั่งซื้อ");
      buy.href = buildOrderLink(p);

      footer.appendChild(price);
      footer.appendChild(buy);

      body.appendChild(mood);
      body.appendChild(name);
      body.appendChild(meta);
      body.appendChild(footer);

      card.appendChild(media);
      card.appendChild(body);
      return card;
    }

    function render() {
      list.textContent = "";
      var shown = products.filter(function (p) {
        return currentMood === "all" || p.mood === currentMood;
      });

      if (!shown.length) {
        list.appendChild(el("p", "muted", "ยังไม่มีสินค้าในหมวดนี้"));
        return;
      }
      shown.forEach(function (p) {
        list.appendChild(buildCard(p));
      });
    }

    list.appendChild(el("p", "muted", "กำลังโหลดสินค้า..."));

    fetch(PRODUCTS_URL)
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        products = Array.isArray(data) ? data : [];
        render();
      })
      .catch(function (err) {
        console.error(err);
        list.textContent = "";
        list.appendChild(
          el("p", "muted", "โหลดรายการสินค้าไม่สำเร็จ กรุณารีเฟรชหน้านี้อีกครั้ง")
        );
      });
  }

  /* ========================================================================
     2) order.html — prefill from URL + submit to Apps Script
     ======================================================================== */
  function initOrder() {
    var form = document.getElementById("orderForm");
    if (!form) return;

    // ---- prefill: BOTH #items and #total ----
    var params = new URLSearchParams(window.location.search);
    var item = params.get("item");
    var price = params.get("price");

    var itemsField = document.getElementById("items");
    var totalField = document.getElementById("total");

    if (itemsField && item) itemsField.value = item;
    if (totalField && price) totalField.value = price;

    // ---- submit ----
    form.addEventListener("submit", function (event) {
      event.preventDefault();

      var payload = {
        customerName: document.getElementById("customerName").value.trim(),
        contact: document.getElementById("contact").value.trim(),
        items: document.getElementById("items").value.trim(),
        total: document.getElementById("total").value.trim(),
        note: document.getElementById("note").value.trim()
      };

      var submitBtn = form.querySelector('[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;

      fetch(ORDER_ENDPOINT, {
        method: "POST",
        body: JSON.stringify(payload)
      })
        .then(function () {
          window.location.href = "thankyou.html";
        })
        .catch(function (error) {
          console.error(error);
          alert("เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง");
          if (submitBtn) submitBtn.disabled = false;
        });
    });
  }

  /* ========================================================================
     3) admin.html — orders table from the published Google Sheet (CSV)
     ======================================================================== */

  // Minimal CSV parser: quoted fields, "" escapes, commas and newlines in quotes,
  // CRLF or LF line endings, UTF-8 BOM.
  function parseCSV(text) {
    var rows = [];
    var row = [];
    var field = "";
    var inQuotes = false;
    var i = 0;

    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

    while (i < text.length) {
      var ch = text[i];

      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i += 2;
            continue;
          }
          inQuotes = false;
          i++;
          continue;
        }
        field += ch;
        i++;
        continue;
      }

      if (ch === '"') {
        inQuotes = true;
        i++;
      } else if (ch === ",") {
        row.push(field);
        field = "";
        i++;
      } else if (ch === "\r") {
        i++; // handled by the following "\n" (or ignored)
      } else if (ch === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
        i++;
      } else {
        field += ch;
        i++;
      }
    }

    // last field / row without a trailing newline
    if (field.length || row.length) {
      row.push(field);
      rows.push(row);
    }

    // drop completely empty rows
    return rows.filter(function (r) {
      return r.some(function (cell) { return cell.trim() !== ""; });
    });
  }

  function initAdmin() {
    var tbody = document.querySelector("#ordersTable tbody");
    if (!tbody) return;

    var COLUMNS = 6; // date, name, contact, items, total, note

    function messageRow(text) {
      tbody.textContent = "";
      var tr = el("tr");
      var td = el("td", "muted", text);
      td.colSpan = COLUMNS;
      tr.appendChild(td);
      tbody.appendChild(tr);
    }

    messageRow("กำลังโหลดรายการสั่งซื้อ...");

    fetch(ORDERS_CSV_URL)
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.text();
      })
      .then(function (text) {
        var rows = parseCSV(text);
        rows.shift(); // header row

        if (!rows.length) {
          messageRow("ยังไม่มีรายการสั่งซื้อ");
          return;
        }

        rows.reverse(); // newest first (the sheet appends new orders at the bottom)

        tbody.textContent = "";
        rows.forEach(function (r) {
          var tr = el("tr");
          for (var c = 0; c < COLUMNS; c++) {
            tr.appendChild(el("td", null, r[c] !== undefined ? r[c] : ""));
          }
          tbody.appendChild(tr);
        });
      })
      .catch(function (err) {
        console.error(err);
        messageRow("โหลดข้อมูลไม่สำเร็จ กรุณารีเฟรชหน้านี้อีกครั้ง");
      });
  }

  /* ------------------------------------------------------------------------
     Start
     ------------------------------------------------------------------------ */
  function init() {
    initProducts();
    initOrder();
    initAdmin();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
