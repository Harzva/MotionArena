/* ==========================================================================
 * MotionArena v2.1 — CodexRadar Dynamic Motion Core (Slice M1)
 * File: js/codex-radar-motion.js
 * Assembled from parts/part-odo-spark-led.js + parts/part-polar-hex.js
 * Classic IIFE: zero ES modules, zero external CDN, 100% file:// compatible.
 * Color policy: Codex Gray Light / Carbon Dark + Steel Blue / Indigo /
 *   Violet / Amber / Crimson. Zero hues in 70..165 deg (S >= 0.15).
 * ========================================================================== */
(function (root) {
  "use strict";

  var doc = root && root.document ? root.document : null;

/* === PART: ODO_SPARK_LED === */
/* MotionArena v2.1 · Slice M1 · Odometer, Sparkline, Speed LED & Refresh Pulse
 * Classic dependency-free JS fragment (zero ES modules, zero CDN, file:// safe).
 * Zero green hues anywhere in generated markup or styles.
 */
function __maBuildOdoSparkLed(root, doc) {
  "use strict";

  var FX_STORAGE_KEY = "ma.motion.fxEnabled";
  var VIS_BOUND_FLAG = "__maMotionVisBound";
  var SFX_TIMER_FLAG = "__maSfxTimer";
  var SFX_ADDED_HOST_FLAG = "__maSfxAddedHost";
  var PULSE_CLEANUP_MS = 720;

  var ALLOWED_SPARK_TONES = {
    blue: true,
    indigo: true,
    violet: true,
    amber: true,
    crimson: true,
    sync: true,
    up: true,
    down: true,
    muted: true
  };

  var ALLOWED_PULSE_TONES = {
    sync: true,
    up: true,
    down: true
  };

  var DIGITS_STACK_HTML =
    "<span>0</span><span>1</span><span>2</span><span>3</span><span>4</span>" +
    "<span>5</span><span>6</span><span>7</span><span>8</span><span>9</span>";

  /* -----------------------------------------------------------------------
   * 1. Safe Storage (reuses MotionArena.safeStorage -> localStorage -> Map)
   * --------------------------------------------------------------------- */
  var memoryFallback = typeof Map === "function"
    ? new Map()
    : {
        _data: Object.create(null),
        get: function (k) {
          return Object.prototype.hasOwnProperty.call(this._data, k) ? this._data[k] : undefined;
        },
        set: function (k, v) {
          this._data[k] = v;
        },
        delete: function (k) {
          delete this._data[k];
        }
      };

  var localProbed = false;
  var localUsable = false;

  function getExternalStorage() {
    try {
      if (
        root &&
        root.MotionArena &&
        root.MotionArena.safeStorage &&
        typeof root.MotionArena.safeStorage.getItem === "function" &&
        typeof root.MotionArena.safeStorage.setItem === "function"
      ) {
        return root.MotionArena.safeStorage;
      }
    } catch (_) {
      return null;
    }
    return null;
  }

  function getLocalStorage() {
    if (localProbed) {
      if (!localUsable) return null;
      try {
        return root && root.localStorage ? root.localStorage : null;
      } catch (_) {
        localUsable = false;
        return null;
      }
    }
    localProbed = true;
    try {
      var ls = root && root.localStorage;
      if (!ls || typeof ls.getItem !== "function" || typeof ls.setItem !== "function") {
        localUsable = false;
        return null;
      }
      var probeKey = "__ma_fx_probe__";
      ls.setItem(probeKey, "1");
      var ok = ls.getItem(probeKey) === "1";
      if (typeof ls.removeItem === "function") {
        ls.removeItem(probeKey);
      }
      localUsable = ok;
      return ok ? ls : null;
    } catch (_) {
      localUsable = false;
      return null;
    }
  }

  var safeStorage = {
    getItem: function (key) {
      var k = String(key);
      var ext = getExternalStorage();
      if (ext) {
        try {
          var ev = ext.getItem(k);
          return ev === undefined ? null : ev;
        } catch (_) {
          // Fall through to localStorage / memory.
        }
      }
      var ls = getLocalStorage();
      if (ls) {
        try {
          var lv = ls.getItem(k);
          return lv === undefined ? null : lv;
        } catch (_) {
          localUsable = false;
        }
      }
      var mv = memoryFallback.get(k);
      return mv === undefined ? null : mv;
    },
    setItem: function (key, value) {
      var k = String(key);
      var v = String(value);
      memoryFallback.set(k, v);
      var ext = getExternalStorage();
      if (ext) {
        try {
          ext.setItem(k, v);
          return;
        } catch (_) {
          // Fall through to localStorage.
        }
      }
      var ls = getLocalStorage();
      if (ls) {
        try {
          ls.setItem(k, v);
        } catch (_) {
          localUsable = false;
        }
      }
    },
    removeItem: function (key) {
      var k = String(key);
      memoryFallback.delete(k);
      var ext = getExternalStorage();
      if (ext && typeof ext.removeItem === "function") {
        try {
          ext.removeItem(k);
          return;
        } catch (_) {
          // Fall through.
        }
      }
      var ls = getLocalStorage();
      if (ls && typeof ls.removeItem === "function") {
        try {
          ls.removeItem(k);
        } catch (_) {
          localUsable = false;
        }
      }
    }
  };

  /* -----------------------------------------------------------------------
   * 2. HTML / Attribute Escaping (XSS-safe)
   * --------------------------------------------------------------------- */
  function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escapeAttr(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;")
      .replace(/`/g, "&#96;")
      .replace(/[\r\n]+/g, " ");
  }

  /* -----------------------------------------------------------------------
   * 3. FX Toggle & Idempotent Visibility Binding
   * --------------------------------------------------------------------- */
  function getDocEl() {
    return doc && doc.documentElement ? doc.documentElement : null;
  }

  function isStoredOff(val) {
    if (val === null || val === undefined) return false;
    var s = String(val).trim().toLowerCase();
    return s === "0" || s === "false" || s === "off";
  }

  function isReducedMotionPreferred() {
    try {
      if (root && typeof root.matchMedia === "function") {
        var mq = root.matchMedia("(prefers-reduced-motion: reduce)");
        return Boolean(mq && mq.matches === true);
      }
    } catch (_) {
      return false;
    }
    return false;
  }

  function syncPageVisibility() {
    var html = getDocEl();
    var hidden = Boolean(doc && doc.hidden === true);
    if (html) {
      if (hidden) {
        if (typeof html.setAttribute === "function") {
          html.setAttribute("data-page-hidden", "true");
        }
      } else if (typeof html.removeAttribute === "function") {
        html.removeAttribute("data-page-hidden");
      }
    }
    return hidden;
  }

  function bindVisibilityOnce() {
    syncPageVisibility();
    if (!doc || typeof doc.addEventListener !== "function") return;
    var alreadyBound = false;
    try {
      alreadyBound = Boolean(doc[VIS_BOUND_FLAG]);
    } catch (_) {
      alreadyBound = false;
    }
    if (alreadyBound) return;
    try {
      doc[VIS_BOUND_FLAG] = true;
    } catch (_) {
      // If document object is frozen, still bind safely once in this factory call.
    }
    doc.addEventListener("visibilitychange", syncPageVisibility);
  }

  function isFxEnabled() {
    var html = getDocEl();
    if (html && typeof html.getAttribute === "function") {
      if (html.getAttribute("data-fx-off") === "true") {
        return false;
      }
    }
    var stored = safeStorage.getItem(FX_STORAGE_KEY);
    if (isStoredOff(stored)) {
      return false;
    }
    return true;
  }

  function setFxEnabled(enabled) {
    var on = Boolean(enabled);
    safeStorage.setItem(FX_STORAGE_KEY, on ? "1" : "0");
    var html = getDocEl();
    if (html) {
      if (on) {
        if (typeof html.removeAttribute === "function") {
          html.removeAttribute("data-fx-off");
        }
      } else if (typeof html.setAttribute === "function") {
        html.setAttribute("data-fx-off", "true");
      }
    }
    return on;
  }

  // Apply persisted off-state on load without overriding an existing HTML data-fx-off="true".
  (function initFxAndVisibility() {
    var html = getDocEl();
    var stored = safeStorage.getItem(FX_STORAGE_KEY);
    if (html && isStoredOff(stored) && typeof html.setAttribute === "function") {
      html.setAttribute("data-fx-off", "true");
    }
    bindVisibilityOnce();
  })();

  /* -----------------------------------------------------------------------
   * 4. Numeric Formatting Helpers
   * --------------------------------------------------------------------- */
  function fmtCoord(n) {
    if (!isFinite(n)) return "0";
    var rounded = Math.round(n * 100) / 100;
    if (rounded === 0) return "0";
    return String(rounded);
  }

  function fmtMetric(n) {
    if (!isFinite(n)) return "—";
    var abs = Math.abs(n);
    var rounded = Math.round(n * 10) / 10;
    if (rounded === 0) rounded = 0;
    if (abs >= 1000 && Math.abs(rounded - Math.round(rounded)) < 1e-6) {
      return String(Math.round(rounded));
    }
    return rounded.toFixed(Math.abs(rounded - Math.round(rounded)) < 1e-6 ? 0 : 1);
  }

  function parseNumericValue(text) {
    if (text === null || text === undefined) return null;
    var cleaned = String(text)
      .replace(/,/g, "")
      .replace(/\u2212/g, "-")
      .replace(/\s+/g, "");
    var m = cleaned.match(/^([+-]?\d+(?:\.\d+)?)(.*)$/);
    if (!m) return null;
    var num = Number(m[1]);
    if (!isFinite(num)) return null;
    var dotIdx = m[1].indexOf(".");
    var decimals = dotIdx === -1 ? 0 : m[1].length - dotIdx - 1;
    return {
      value: num,
      decimals: decimals,
      suffix: m[2] || ""
    };
  }

  function splitNumberParts(text) {
    var s = String(text);
    var dotIdx = s.indexOf(".");
    if (dotIdx === -1) {
      return { intPart: s, fracPart: "" };
    }
    return {
      intPart: s.slice(0, dotIdx),
      fracPart: s.slice(dotIdx + 1)
    };
  }

  function extractDigits(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var ch = str.charAt(i);
      if (ch >= "0" && ch <= "9") {
        out.push(Number(ch));
      }
    }
    return out;
  }

  function isSignChar(ch, index, str) {
    if (ch !== "+" && ch !== "-" && ch !== "\u2212") return false;
    // Treat as leading sign if first char or preceded only by spaces.
    for (var i = 0; i < index; i++) {
      if (str.charAt(i) !== " ") return false;
    }
    return true;
  }

  /* -----------------------------------------------------------------------
   * 5. Odometer Digit Roller (WCAG 1.4.1 text + progressive enhancement)
   * --------------------------------------------------------------------- */
  function renderOdometer(valueText, prevText, opts) {
    var options = opts && typeof opts === "object" ? opts : {};
    var curr = valueText === null || valueText === undefined || String(valueText) === ""
      ? "—"
      : String(valueText);
    var hasPrev = prevText !== null && prevText !== undefined && String(prevText) !== "";
    var prev = hasPrev ? String(prevText) : "";
    var label = options.label ? String(options.label).trim() : "";

    var dir = "flat";
    var deltaSr = "";
    var deltaBadge = "";

    if (hasPrev) {
      var currNum = parseNumericValue(curr);
      var prevNum = parseNumericValue(prev);
      if (currNum && prevNum && currNum.suffix === prevNum.suffix) {
        var diff = currNum.value - prevNum.value;
        var places = Math.min(4, Math.max(currNum.decimals, prevNum.decimals));
        var eps = Math.pow(10, -(places + 2));
        if (Math.abs(diff) <= eps) {
          dir = "flat";
          deltaSr = "较上期 持平";
          deltaBadge = "= 0";
        } else {
          var absFmt = Math.abs(diff).toFixed(places);
          if (places > 0) {
            absFmt = absFmt.replace(/\.?0+$/, "");
          }
          if (diff > 0) {
            dir = "up";
            deltaSr = "较上期 +" + absFmt + currNum.suffix;
            deltaBadge = "▲ +" + absFmt + currNum.suffix;
          } else {
            dir = "down";
            deltaSr = "较上期 -" + absFmt + currNum.suffix;
            deltaBadge = "▼ -" + absFmt + currNum.suffix;
          }
        }
      }
    }

    var srParts = [];
    if (label) srParts.push(label);
    srParts.push(curr);
    if (deltaSr) srParts.push(deltaSr);
    var srText = srParts.join(" ");

    var currParts = splitNumberParts(curr);
    var prevParts = hasPrev ? splitNumberParts(prev) : null;
    var currIntDigits = extractDigits(currParts.intPart);
    var prevIntDigits = prevParts ? extractDigits(prevParts.intPart) : null;
    var prevFracDigits = prevParts ? extractDigits(prevParts.fracPart) : null;

    var dotPos = curr.indexOf(".");
    var intDigitIdx = 0;
    var fracDigitIdx = 0;
    var slotsHtml = "";

    for (var i = 0; i < curr.length; i++) {
      var ch = curr.charAt(i);
      if (ch >= "0" && ch <= "9") {
        var digit = Number(ch);
        var prevDigit = digit;
        var changed = false;
        var isFrac = dotPos !== -1 && i > dotPos;

        if (!isFrac) {
          var posFromRight = currIntDigits.length - 1 - intDigitIdx;
          if (prevIntDigits) {
            var prevIdx = prevIntDigits.length - 1 - posFromRight;
            if (prevIdx >= 0 && prevIdx < prevIntDigits.length) {
              prevDigit = prevIntDigits[prevIdx];
              changed = prevDigit !== digit;
            } else {
              // Newly introduced leading digit (e.g. "98" -> "102").
              prevDigit = 0;
              changed = true;
            }
          }
          intDigitIdx++;
        } else {
          if (prevFracDigits) {
            if (fracDigitIdx < prevFracDigits.length) {
              prevDigit = prevFracDigits[fracDigitIdx];
              changed = prevDigit !== digit;
            } else {
              prevDigit = 0;
              changed = true;
            }
          }
          fracDigitIdx++;
        }

        slotsHtml +=
          '<span class="ma-od-d" data-changed="' + (changed ? "1" : "0") + '"' +
          ' style="--p:' + digit + ';--p-from:' + prevDigit + ';" aria-hidden="true">' +
          '<span class="ma-od-track">' + DIGITS_STACK_HTML + "</span>" +
          "</span>";
      } else if (isSignChar(ch, i, curr)) {
        slotsHtml += '<span class="ma-od-sign" aria-hidden="true">' + escapeHtml(ch) + "</span>";
      } else {
        slotsHtml += '<span class="ma-od-static" aria-hidden="true">' + escapeHtml(ch) + "</span>";
      }
    }

    var deltaHtml = "";
    if (options.showDelta === true && deltaBadge) {
      deltaHtml =
        ' <span class="ma-od-delta" data-tone="' + escapeAttr(dir) + '" aria-hidden="true">' +
        escapeHtml(deltaBadge) +
        "</span>";
    }

    return (
      '<span class="ma-odo" data-delta-dir="' + escapeAttr(dir) + '"' +
      (hasPrev ? ' data-has-prev="1"' : "") + ">" +
      '<span class="ma-od-sr">' + escapeHtml(srText) + "</span>" +
      slotsHtml +
      deltaHtml +
      "</span>"
    );
  }

  /* -----------------------------------------------------------------------
   * 6. Inline Sparkline SVG (84x22 default, zero green tones)
   * --------------------------------------------------------------------- */
  function renderSparkline(points, opts) {
    var options = opts && typeof opts === "object" ? opts : {};
    var rawW = Number(options.width);
    var rawH = Number(options.height);
    var width = isFinite(rawW) && rawW > 0 ? Math.max(16, Math.round(rawW)) : 84;
    var height = isFinite(rawH) && rawH > 0 ? Math.max(10, Math.round(rawH)) : 22;

    var rawTone = options.tone ? String(options.tone).trim().toLowerCase() : "blue";
    var tone = ALLOWED_SPARK_TONES[rawTone] ? rawTone : "blue";

    var vals = [];
    if (Array.isArray(points)) {
      for (var i = 0; i < points.length; i++) {
        var p = points[i];
        if (typeof p === "number" && isFinite(p)) {
          vals.push(p);
        }
      }
    }

    var padX = Math.min(4, Math.max(2, Math.floor(width * 0.04)));
    var padY = Math.min(4, Math.max(2, Math.floor(height * 0.14)));
    var iw = Math.max(1, width - padX * 2);
    var ih = Math.max(1, height - padY * 2);
    var midY = padY + ih / 2;

    if (vals.length === 0) {
      var emptyLabel = options.ariaLabel ? String(options.ariaLabel) : "趋势采样: 暂无数据";
      return (
        '<span class="ma-spark" data-tone="' + escapeAttr(tone) + '" data-empty="true">' +
        '<svg class="ma-spark-svg" width="' + width + '" height="' + height + '"' +
        ' viewBox="0 0 ' + width + " " + height + '"' +
        ' role="img" aria-label="' + escapeAttr(emptyLabel) + '" data-empty="true">' +
        '<line class="ma-spark-mean" x1="' + fmtCoord(padX) + '" y1="' + fmtCoord(midY) + '"' +
        ' x2="' + fmtCoord(width - padX) + '" y2="' + fmtCoord(midY) + '"' +
        ' stroke-dasharray="2 2" stroke-width="1"/>' +
        "</svg>" +
        "</span>"
      );
    }

    if (vals.length === 1) {
      var singleVal = vals[0];
      var cx = width / 2;
      var singleLabel = options.ariaLabel
        ? String(options.ariaLabel)
        : "趋势采样: 单点 " + fmtMetric(singleVal);
      return (
        '<span class="ma-spark" data-tone="' + escapeAttr(tone) + '" data-count="1">' +
        '<svg class="ma-spark-svg" width="' + width + '" height="' + height + '"' +
        ' viewBox="0 0 ' + width + " " + height + '"' +
        ' role="img" aria-label="' + escapeAttr(singleLabel) + '">' +
        '<line class="ma-spark-mean" x1="' + fmtCoord(padX) + '" y1="' + fmtCoord(midY) + '"' +
        ' x2="' + fmtCoord(width - padX) + '" y2="' + fmtCoord(midY) + '"' +
        ' stroke-dasharray="2 2" stroke-width="1"/>' +
        '<circle class="ma-spark-dot ma-spark-end" cx="' + fmtCoord(cx) + '"' +
        ' cy="' + fmtCoord(midY) + '" r="2.5"/>' +
        "</svg>" +
        "</span>"
      );
    }

    var min = vals[0];
    var max = vals[0];
    var sum = 0;
    for (var j = 0; j < vals.length; j++) {
      var v = vals[j];
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v;
    }
    var mean = sum / vals.length;
    var span = max - min;

    function yOf(val) {
      if (span === 0) return midY;
      return padY + (1 - (val - min) / span) * ih;
    }

    var coords = [];
    var lastX = padX;
    var lastY = midY;
    for (var k = 0; k < vals.length; k++) {
      var px = padX + (k / (vals.length - 1)) * iw;
      var py = yOf(vals[k]);
      coords.push(fmtCoord(px) + "," + fmtCoord(py));
      if (k === vals.length - 1) {
        lastX = px;
        lastY = py;
      }
    }

    var meanY = yOf(mean);
    var autoLabel =
      "趋势采样 " + vals.length + " 点，均值 " + fmtMetric(mean) +
      "，范围 " + fmtMetric(min) + " 至 " + fmtMetric(max) +
      "，末值 " + fmtMetric(vals[vals.length - 1]);
    var ariaLabel = options.ariaLabel ? String(options.ariaLabel) : autoLabel;

    return (
      '<span class="ma-spark" data-tone="' + escapeAttr(tone) + '" data-count="' + vals.length + '">' +
      '<svg class="ma-spark-svg" width="' + width + '" height="' + height + '"' +
      ' viewBox="0 0 ' + width + " " + height + '"' +
      ' role="img" aria-label="' + escapeAttr(ariaLabel) + '">' +
      '<line class="ma-spark-mean" x1="' + fmtCoord(padX) + '" y1="' + fmtCoord(meanY) + '"' +
      ' x2="' + fmtCoord(width - padX) + '" y2="' + fmtCoord(meanY) + '"' +
      ' stroke-dasharray="2 2" stroke-width="1"/>' +
      '<polyline class="ma-spark-line" fill="none" stroke-width="1.5"' +
      ' stroke-linecap="round" stroke-linejoin="round"' +
      ' points="' + coords.join(" ") + '"/>' +
      '<circle class="ma-spark-end" cx="' + fmtCoord(lastX) + '"' +
      ' cy="' + fmtCoord(lastY) + '" r="2.2"/>' +
      "</svg>" +
      "</span>"
    );
  }

  /* -----------------------------------------------------------------------
   * 7. Discrete 10-Cell Segmented LED Speed Tier Gauge
   * --------------------------------------------------------------------- */
  function formatLatency(ms) {
    if (typeof ms !== "number" || !isFinite(ms) || ms <= 0) return "—";
    if (ms < 1000) return Math.round(ms) + "ms";
    return (ms / 1000).toFixed(1) + "s";
  }

  function classifySpeed(avgLatencyMs) {
    if (typeof avgLatencyMs !== "number" || !isFinite(avgLatencyMs) || avgLatencyMs <= 0) {
      return {
        tier: "unknown",
        label: "— 待采样",
        detail: "无数据",
        cells: 0,
        latencyText: "—",
        valueText: "待采样，暂无有效响应延迟"
      };
    }

    var tier;
    var label;
    var detail;
    if (avgLatencyMs < 3000) {
      tier = "flash";
      label = "⚡ 闪电反射";
      detail = "<3s";
    } else if (avgLatencyMs <= 10000) {
      tier = "steady";
      label = "🎯 战术稳态";
      detail = "3-10s";
    } else {
      tier = "deep";
      label = "🧠 深度慢思";
      detail = ">10s";
    }

    var cells;
    if (avgLatencyMs < 1000) cells = 10;
    else if (avgLatencyMs < 2000) cells = 9;
    else if (avgLatencyMs < 3000) cells = 8;
    else if (avgLatencyMs < 5000) cells = 7;
    else if (avgLatencyMs < 7000) cells = 6;
    else if (avgLatencyMs <= 10000) cells = 5;
    else if (avgLatencyMs < 15000) cells = 4;
    else if (avgLatencyMs < 25000) cells = 3;
    else if (avgLatencyMs < 40000) cells = 2;
    else cells = 1;

    var latencyText = formatLatency(avgLatencyMs);
    var valueText = label + " (" + detail + ") · 平均延迟 " + latencyText + " · 速度格 " + cells + "/10";

    return {
      tier: tier,
      label: label,
      detail: detail,
      cells: cells,
      latencyText: latencyText,
      valueText: valueText
    };
  }

  function renderSpeedLed(avgLatencyMs, opts) {
    var options = opts && typeof opts === "object" ? opts : {};
    var compact = Boolean(options.compact);
    var info = classifySpeed(avgLatencyMs);
    var pct = info.cells * 10;

    return (
      '<span class="ma-led-wrap"' +
      (compact ? ' data-compact="true"' : "") +
      ' data-tier="' + escapeAttr(info.tier) + '"' +
      ' data-cells="' + info.cells + '"' +
      ' style="--ma-led-pct:' + pct + '%;">' +
      '<span class="ma-led" role="meter" aria-label="响应速度档位"' +
      ' data-cells="' + info.cells + '"' +
      ' style="--ma-led-pct:' + pct + '%;"' +
      ' aria-valuemin="0" aria-valuemax="10" aria-valuenow="' + info.cells + '"' +
      ' aria-valuetext="' + escapeAttr(info.valueText) + '">' +
      '<span class="ma-led-fill" style="width:' + pct + '%;"></span>' +
      "</span>" +
      '<span class="ma-led-badge" data-tier="' + escapeAttr(info.tier) + '">' +
      escapeHtml(info.label) +
      "</span>" +
      '<span class="ma-led-latency">' + escapeHtml(info.latencyText) + "</span>" +
      "</span>"
    );
  }

  /* -----------------------------------------------------------------------
   * 8. One-Shot Refresh Pulse (<= 720ms auto-cleanup, zero infinite loops)
   * --------------------------------------------------------------------- */
  function hasClass(el, name) {
    if (!el) return false;
    if (el.classList && typeof el.classList.contains === "function") {
      return el.classList.contains(name);
    }
    var cn = " " + (el.className || "") + " ";
    return cn.indexOf(" " + name + " ") !== -1;
  }

  function addClass(el, name) {
    if (!el) return;
    if (el.classList && typeof el.classList.add === "function") {
      el.classList.add(name);
      return;
    }
    if (!hasClass(el, name)) {
      el.className = (el.className ? el.className + " " : "") + name;
    }
  }

  function removeClass(el, name) {
    if (!el) return;
    if (el.classList && typeof el.classList.remove === "function") {
      el.classList.remove(name);
      return;
    }
    var parts = String(el.className || "").split(/\s+/);
    var next = [];
    for (var i = 0; i < parts.length; i++) {
      if (parts[i] && parts[i] !== name) next.push(parts[i]);
    }
    el.className = next.join(" ");
  }

  function removeDirectSfxLayers(containerEl) {
    var removed = 0;
    if (containerEl.children && typeof containerEl.children.length === "number") {
      var toRemove = [];
      for (var i = 0; i < containerEl.children.length; i++) {
        var child = containerEl.children[i];
        if (child && hasClass(child, "ma-sfx-layer")) {
          toRemove.push(child);
        }
      }
      for (var j = 0; j < toRemove.length; j++) {
        if (toRemove[j].parentNode === containerEl && typeof containerEl.removeChild === "function") {
          containerEl.removeChild(toRemove[j]);
          removed++;
        }
      }
    } else if (typeof containerEl.querySelectorAll === "function") {
      var nodes = containerEl.querySelectorAll(".ma-sfx-layer");
      for (var k = 0; k < nodes.length; k++) {
        var node = nodes[k];
        if (node && node.parentNode === containerEl && typeof containerEl.removeChild === "function") {
          containerEl.removeChild(node);
          removed++;
        }
      }
    }
    return removed;
  }

  function hasRemainingDirectSfxLayer(containerEl) {
    if (containerEl.children && typeof containerEl.children.length === "number") {
      for (var i = 0; i < containerEl.children.length; i++) {
        if (hasClass(containerEl.children[i], "ma-sfx-layer")) {
          return true;
        }
      }
      return false;
    }
    return false;
  }

  function triggerRefreshPulse(containerEl, tone) {
    if (!containerEl || containerEl.nodeType !== 1) return;
    if (!doc || typeof doc.createElement !== "function") return;
    if (!isFxEnabled()) return;
    if (doc.hidden === true) return;
    if (isReducedMotionPreferred()) return;

    var rawTone = tone ? String(tone).trim().toLowerCase() : "sync";
    var safeTone = ALLOWED_PULSE_TONES[rawTone] ? rawTone : "sync";

    var timerFn = typeof root.setTimeout === "function" ? root.setTimeout : setTimeout;
    var clearFn = typeof root.clearTimeout === "function" ? root.clearTimeout : clearTimeout;

    // Cancel any previous pending cleanup on this host so we never stack or cut short the new pulse.
    try {
      if (containerEl[SFX_TIMER_FLAG]) {
        clearFn(containerEl[SFX_TIMER_FLAG]);
        containerEl[SFX_TIMER_FLAG] = null;
      }
    } catch (_) {
      // Ignore frozen host properties.
    }

    removeDirectSfxLayers(containerEl);

    var addedHost = false;
    if (!hasClass(containerEl, "ma-sfx-host")) {
      addClass(containerEl, "ma-sfx-host");
      addedHost = true;
      try {
        containerEl[SFX_ADDED_HOST_FLAG] = true;
      } catch (_) {
        // Ignore.
      }
    } else {
      try {
        addedHost = Boolean(containerEl[SFX_ADDED_HOST_FLAG]);
      } catch (_) {
        addedHost = false;
      }
    }

    var layer = doc.createElement("div");
    layer.className = "ma-sfx-layer";
    if (typeof layer.setAttribute === "function") {
      layer.setAttribute("data-tone", safeTone);
      layer.setAttribute("aria-hidden", "true");
    }
    containerEl.appendChild(layer);

    var tid = timerFn(function () {
      if (layer.parentNode && typeof layer.parentNode.removeChild === "function") {
        layer.parentNode.removeChild(layer);
      }
      if (addedHost && !hasRemainingDirectSfxLayer(containerEl)) {
        removeClass(containerEl, "ma-sfx-host");
        try {
          containerEl[SFX_ADDED_HOST_FLAG] = false;
        } catch (_) {
          // Ignore.
        }
      }
      try {
        containerEl[SFX_TIMER_FLAG] = null;
      } catch (_) {
        // Ignore.
      }
    }, PULSE_CLEANUP_MS);

    try {
      containerEl[SFX_TIMER_FLAG] = tid;
    } catch (_) {
      // Ignore frozen host properties.
    }
  }

  return {
    safeStorage: safeStorage,
    escapeHtml: escapeHtml,
    escapeAttr: escapeAttr,
    isFxEnabled: isFxEnabled,
    setFxEnabled: setFxEnabled,
    syncPageVisibility: syncPageVisibility,
    renderOdometer: renderOdometer,
    renderSparkline: renderSparkline,
    renderSpeedLed: renderSpeedLed,
    triggerRefreshPulse: triggerRefreshPulse
  };
}

/* === PART: POLAR_HEX === */
/* MotionArena v2.1 — 20-Bucket Polar Scope & 6-Axis Hex Scope
 * Classic dependency-free factory (file:// safe, zero ES modules, zero green).
 */
function __maBuildPolarHex(root, doc, helpers) {
  "use strict";

  var h = helpers || {};

  function noop() {}

  function fallbackEscapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escHtml(value) {
    return typeof h.escapeHtml === "function"
      ? h.escapeHtml(value)
      : fallbackEscapeHtml(value);
  }

  function escAttr(value) {
    return typeof h.escapeAttr === "function"
      ? h.escapeAttr(value)
      : fallbackEscapeHtml(value);
  }

  function toFinite(value, fallback) {
    if (value === null || value === undefined || value === "") {
      return fallback;
    }
    var num = typeof value === "number" ? value : Number(value);
    return Number.isFinite(num) ? num : fallback;
  }

  function clamp(num, min, max) {
    return num < min ? min : num > max ? max : num;
  }

  function fmtCoord(num) {
    return (Math.round(num * 100) / 100).toString();
  }

  function fmtScore(num) {
    if (!Number.isFinite(num)) return "—";
    return Math.abs(num - Math.round(num)) < 0.05
      ? String(Math.round(num))
      : num.toFixed(1);
  }

  function fmtDelta(delta) {
    var absVal = Math.abs(delta);
    var formatted = Math.abs(absVal - Math.round(absVal)) < 0.05
      ? String(Math.round(absVal))
      : absVal.toFixed(1);
    if (delta > 0.049) return { dir: "up", icon: "▲", text: "▲ +" + formatted };
    if (delta < -0.049) return { dir: "down", icon: "▼", text: "▼ -" + formatted };
    return { dir: "flat", icon: "◆", text: "◆ ±0" };
  }

  function fmtLatency(ms) {
    if (!Number.isFinite(ms) || ms <= 0) return "待采样";
    if (ms < 1000) return Math.round(ms) + "ms";
    return (ms / 1000).toFixed(1) + "s";
  }

  function fmtTimestamp(ts) {
    if (ts === null || ts === undefined || ts === "") return "—";
    if (typeof ts === "number" && Number.isFinite(ts)) {
      var dNum = new Date(ts);
      if (!isNaN(dNum.getTime())) {
        return pad2(dNum.getMonth() + 1) + "-" + pad2(dNum.getDate()) + " " + pad2(dNum.getHours()) + ":" + pad2(dNum.getMinutes());
      }
    }
    var s = String(ts).trim();
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
    if (m) {
      return m[2] + "-" + m[3] + " " + m[4] + ":" + m[5];
    }
    return s.length > 18 ? s.slice(0, 18) : s;
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function normalizeOutcome(winner) {
    if (winner === true) return { outcome: "win", icon: "▲", label: "胜" };
    if (winner === false) return { outcome: "loss", icon: "▼", label: "负" };
    var raw = winner == null ? "" : String(winner).trim();
    var low = raw.toLowerCase();
    if (!raw || low === "draw" || low === "tie" || low === "even" || low === "neutral" || raw === "平" || raw === "平局" || raw === "和局") {
      return { outcome: "draw", icon: "◆", label: raw ? raw : "平局" };
    }
    if (low === "win" || low === "won" || low === "victory" || low === "model" || low === "self" || low === "p1" || low === "1" || raw === "胜" || raw === "获胜" || raw === "胜出") {
      return { outcome: "win", icon: "▲", label: raw === "win" || raw === "won" || raw === "victory" || raw === "model" || raw === "self" || raw === "p1" || raw === "1" ? "胜" : raw };
    }
    if (low === "loss" || low === "lose" || low === "lost" || low === "defeat" || low === "opponent" || low === "opp" || low === "p2" || low === "0" || raw === "负" || raw === "落败" || raw === "败") {
      return { outcome: "loss", icon: "▼", label: raw === "loss" || raw === "lose" || raw === "lost" || raw === "defeat" || raw === "opponent" || raw === "opp" || raw === "p2" || raw === "0" ? "负" : raw };
    }
    return { outcome: "draw", icon: "◆", label: raw };
  }

  function polarPoint(cx, cy, r, angleDeg) {
    var rad = (angleDeg * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad)
    };
  }

  function truncateSvgLabel(label, maxUnits) {
    var s = String(label == null ? "" : label).trim();
    if (!s) return "维度";
    var units = 0;
    var out = "";
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      var w = ch.charCodeAt(0) > 127 ? 1 : 0.58;
      if (units + w > maxUnits) {
        return out + "…";
      }
      out += ch;
      units += w;
    }
    return out;
  }

  function renderOdoSafe(valueText, prevText, opts) {
    if (typeof h.renderOdometer === "function") {
      return h.renderOdometer(valueText, prevText, opts);
    }
    return '<span class="ma-odo"><span class="ma-od-static">' + escHtml(valueText) + "</span></span>";
  }

  function renderSpeedLedSafe(ms, opts) {
    if (typeof h.renderSpeedLed === "function") {
      return h.renderSpeedLed(ms, opts);
    }
    return '<span class="ma-led-fallback">' + escHtml(fmtLatency(ms)) + "</span>";
  }

  function outcomeColorVar(outcome) {
    if (outcome === "win") return "var(--ma-fx-blue, #2563EB)";
    if (outcome === "loss") return "var(--ma-fx-crimson, #A33131)";
    if (outcome === "draw") return "var(--ma-fx-neutral, #646669)";
    return "var(--ma-fx-tick, rgba(32, 33, 35, 0.22))";
  }

  function clearNode(el) {
    if (el) el.innerHTML = "";
  }

  /* ------------------------------------------------------------------ *
   * 1. renderPolarScope — 20-bucket Polar Radar + Synchronized Curve
   *    SVG: strictly 260×260, center (130, 130), maxRadius = 98
   * ------------------------------------------------------------------ */
  function renderPolarScope(containerEl, matches, opts) {
    if (!containerEl || containerEl.nodeType !== 1) {
      return { update: noop, destroy: noop };
    }
    var options = opts || {};
    var cleanups = [];
    var destroyed = false;

    if (!Array.isArray(matches) || matches.length === 0) {
      containerEl.innerHTML =
        '<div class="ma-polar-wrap is-empty">' +
          '<div class="ma-polar-empty" role="status">' +
            '<div class="ma-polar-empty-title">暂无对局采样数据</div>' +
            '<div class="ma-polar-empty-sub">完成至少 1 场对局后将在此呈现 20 槽位极坐标采样雷达。</div>' +
          "</div>" +
        "</div>";
      return {
        update: noop,
        destroy: function () {
          if (destroyed) return;
          destroyed = true;
          clearNode(containerEl);
        }
      };
    }

    var rawList = matches.slice(-20);
    var list = [];
    var scoreSum = 0;
    var scoreCount = 0;
    for (var i = 0; i < rawList.length; i++) {
      var m = rawList[i] || {};
      var parsedScore = toFinite(m.score, NaN);
      var hasScore = Number.isFinite(parsedScore);
      var clampedScore = hasScore ? clamp(parsedScore, 0, 100) : 0;
      if (hasScore) {
        scoreSum += clampedScore;
        scoreCount++;
      }
      var outcomeMeta = normalizeOutcome(m.winner);
      var lat = toFinite(m.latency_ms, NaN);
      var turns = toFinite(m.turns, NaN);
      list.push({
        raw: m,
        idx: i,
        match_uid: m.match_uid == null ? "m-" + (i + 1) : String(m.match_uid),
        title: m.title ? String(m.title) : "第 " + (i + 1) + " 场对局",
        game_name_zh: m.game_name_zh ? String(m.game_name_zh) : "竞技对局",
        outcome: outcomeMeta.outcome,
        winnerIcon: outcomeMeta.icon,
        winnerLabel: outcomeMeta.label,
        score: clampedScore,
        rawScore: hasScore ? parsedScore : NaN,
        hasScore: hasScore,
        latency_ms: lat,
        turns: Number.isFinite(turns) && turns >= 0 ? Math.round(turns) : null,
        timestamp: fmtTimestamp(m.timestamp)
      });
    }

    var meanScore = scoreCount > 0 ? scoreSum / scoreCount : 0;
    var maxBuckets = 20;
    var cx = 130;
    var cy = 130;
    var maxR = 98;
    var ringValues = [25, 50, 75, 100];

    var initialIdx = list.length - 1;
    if (typeof options.selectedIndex === "number" && Number.isFinite(options.selectedIndex)) {
      initialIdx = Math.round(clamp(options.selectedIndex, 0, list.length - 1));
    }
    var activeIdx = initialIdx;
    var lastScoreText = fmtScore(list[activeIdx].rawScore);
    var inCallback = false;

    /* Build Polar SVG (260x260) */
    var ringsSvg = "";
    for (var ri = 0; ri < ringValues.length; ri++) {
      var rv = ringValues[ri];
      var rr = (rv / 100) * maxR;
      var isOuter = ri === ringValues.length - 1;
      ringsSvg +=
        '<circle class="ma-polar-ring' + (isOuter ? " is-outer" : "") + '" cx="' + cx + '" cy="' + cy + '" r="' + fmtCoord(rr) + '"' +
        ' fill="none" stroke="var(--ma-fx-grid, rgba(32, 33, 35, 0.14))" stroke-width="' + (isOuter ? "1.2" : "1") + '"' +
        (isOuter ? "" : ' stroke-dasharray="2 3"') + "></circle>" +
        '<text class="ma-polar-ring-label" x="' + (cx + 5) + '" y="' + fmtCoord(cy - rr + 3) + '"' +
        ' font-size="8.5" fill="var(--ma-muted, #646669)" aria-hidden="true">' + rv + "</text>";
    }

    /* 60 clock ticks around outer perimeter (12 major, 48 minor) */
    var ticksSvg = "";
    for (var t = 0; t < 60; t++) {
      var tickDeg = t * 6 - 90;
      var isMajor = t % 5 === 0;
      var pIn = polarPoint(cx, cy, 101, tickDeg);
      var pOut = polarPoint(cx, cy, isMajor ? 109 : 105, tickDeg);
      ticksSvg +=
        '<line class="ma-polar-tick' + (isMajor ? " ma-polar-tick-major is-major" : "") + '"' +
        ' x1="' + fmtCoord(pIn.x) + '" y1="' + fmtCoord(pIn.y) + '"' +
        ' x2="' + fmtCoord(pOut.x) + '" y2="' + fmtCoord(pOut.y) + '"' +
        ' stroke="var(--ma-fx-tick, rgba(32, 33, 35, 0.28))" stroke-width="' + (isMajor ? "1.4" : "0.8") + '"></line>';
    }

    /* Subtle bucket markers at 01, 06, 11, 16 */
    var markers = [
      { idx: 0, label: "01" },
      { idx: 5, label: "06" },
      { idx: 10, label: "11" },
      { idx: 15, label: "16" }
    ];
    var markerSvg = "";
    for (var mi = 0; mi < markers.length; mi++) {
      var mk = markers[mi];
      var mp = polarPoint(cx, cy, 119, mk.idx * (360 / maxBuckets) - 90);
      markerSvg +=
        '<text class="ma-polar-slot-num" x="' + fmtCoord(mp.x) + '" y="' + fmtCoord(mp.y) + '"' +
        ' text-anchor="middle" dominant-baseline="central" font-size="8.5" fill="var(--ma-muted, #646669)" aria-hidden="true">' +
        mk.label + "</text>";
    }

    /* Dashed mean circle */
    var rMean = (clamp(meanScore, 0, 100) / 100) * maxR;
    var meanCircleSvg =
      '<circle class="ma-polar-mean ma-polar-mean-ring" cx="' + cx + '" cy="' + cy + '" r="' + fmtCoord(rMean) + '"' +
      ' fill="none" stroke="var(--ma-fx-indigo, #4F46E5)" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.72"></circle>';

    /* 20 angular spokes (12 o'clock clockwise) */
    var spokesSvg = "";
    var dotsSvg = "";
    var activeItem = list[activeIdx];
    var activePt = polarPoint(cx, cy, (activeItem.score / 100) * maxR, activeIdx * (360 / maxBuckets) - 90);

    for (var bi = 0; bi < maxBuckets; bi++) {
      var spokeDeg = bi * (360 / maxBuckets) - 90;
      if (bi < list.length) {
        var it = list[bi];
        var valR = (it.score / 100) * maxR;
        var pEnd = polarPoint(cx, cy, valR, spokeDeg);
        var pHit = polarPoint(cx, cy, maxR, spokeDeg);
        var isAct = bi === activeIdx;
        var colorVar = outcomeColorVar(it.outcome);
        var ariaLbl = "第 " + (bi + 1) + " 场：" + it.title + "，得分 " + fmtScore(it.rawScore) + "，" + it.winnerLabel;

        spokesSvg +=
          '<g class="ma-polar-spoke-group' + (isAct ? " is-active" : "") + '"' +
          ' data-idx="' + bi + '" data-outcome="' + escAttr(it.outcome) + '"' +
          ' role="button" tabindex="-1" aria-label="' + escAttr(ariaLbl) + '">' +
            '<title>' + escHtml(ariaLbl) + "</title>" +
            '<line class="ma-polar-hit" x1="' + cx + '" y1="' + cy + '" x2="' + fmtCoord(pHit.x) + '" y2="' + fmtCoord(pHit.y) + '"' +
            ' stroke="transparent" stroke-width="12" stroke-linecap="round"></line>' +
            '<line class="ma-polar-spoke' + (isAct ? " is-active" : "") + '"' +
            ' data-idx="' + bi + '" data-outcome="' + escAttr(it.outcome) + '"' +
            ' x1="' + cx + '" y1="' + cy + '" x2="' + fmtCoord(pEnd.x) + '" y2="' + fmtCoord(pEnd.y) + '"' +
            ' stroke="' + colorVar + '" stroke-width="' + (isAct ? "2.8" : "1.8") + '" stroke-linecap="round"></line>' +
            '<circle class="ma-polar-hit-dot" cx="' + fmtCoord(pEnd.x) + '" cy="' + fmtCoord(pEnd.y) + '" r="8" fill="transparent"></circle>' +
          "</g>";

        dotsSvg +=
          '<circle class="ma-polar-dot' + (isAct ? " is-active" : "") + '"' +
          ' data-idx="' + bi + '" data-outcome="' + escAttr(it.outcome) + '"' +
          ' cx="' + fmtCoord(pEnd.x) + '" cy="' + fmtCoord(pEnd.y) + '" r="' + (isAct ? "4.6" : "2.8") + '"' +
          ' fill="' + colorVar + '" pointer-events="none"></circle>';
      } else {
        var sIn = polarPoint(cx, cy, 92, spokeDeg);
        var sOut = polarPoint(cx, cy, maxR, spokeDeg);
        spokesSvg +=
          '<g class="ma-polar-spoke-group is-empty" data-idx="' + bi + '" data-outcome="empty" aria-hidden="true">' +
            '<line class="ma-polar-spoke is-empty" x1="' + fmtCoord(sIn.x) + '" y1="' + fmtCoord(sIn.y) + '"' +
            ' x2="' + fmtCoord(sOut.x) + '" y2="' + fmtCoord(sOut.y) + '"' +
            ' stroke="var(--ma-fx-tick, rgba(32, 33, 35, 0.2))" stroke-width="1" stroke-linecap="round"></line>' +
          "</g>";
      }
    }

    var polarSvgHtml =
      '<svg class="ma-polar-svg" viewBox="0 0 260 260" width="260" height="260" role="img"' +
      ' aria-label="最近 ' + list.length + ' 场对局极坐标采样雷达，均值 ' + fmtScore(meanScore) + '">' +
        ringsSvg +
        ticksSvg +
        markerSvg +
        meanCircleSvg +
        spokesSvg +
        '<g class="ma-polar-center" pointer-events="none">' +
          '<circle class="ma-polar-center-hub" cx="' + cx + '" cy="' + cy + '" r="20"' +
          ' fill="var(--ma-bg, #FFFFFF)" stroke="var(--ma-fx-grid, rgba(32, 33, 35, 0.14))" stroke-width="1"></circle>' +
          '<text class="ma-polar-center-val" x="' + cx + '" y="' + (cy - 4) + '" text-anchor="middle" dominant-baseline="central"' +
          ' font-size="12" font-weight="600" fill="var(--ma-heading, #202123)">' + escHtml(fmtScore(activeItem.rawScore)) + "</text>" +
          '<text class="ma-polar-center-sub" x="' + cx + '" y="' + (cy + 8) + '" text-anchor="middle" dominant-baseline="central"' +
          ' font-size="7.5" fill="var(--ma-muted, #646669)">' + (activeIdx + 1) + "/" + list.length + "</text>" +
        "</g>" +
        '<circle class="ma-polar-active-ring is-active" style="opacity:1;" cx="' + fmtCoord(activePt.x) + '" cy="' + fmtCoord(activePt.y) + '" r="9.5"' +
        ' fill="none" stroke="' + outcomeColorVar(activeItem.outcome) + '" stroke-width="1.6" pointer-events="none"></circle>' +
        dotsSvg +
      "</svg>";

    /* Build synchronized mini curve SVG (240x64) */
    var cw = 240;
    var ch = 64;
    var cPadX = 12;
    var cPadTop = 10;
    var cPadBot = 10;
    var plotW = cw - cPadX * 2;
    var plotH = ch - cPadTop - cPadBot;

    function curveX(idx) {
      if (list.length <= 1) return cw / 2;
      return cPadX + (idx / (list.length - 1)) * plotW;
    }

    function curveY(score) {
      return cPadTop + (1 - clamp(score, 0, 100) / 100) * plotH;
    }

    var meanCurveY = curveY(meanScore);
    var curvePts = [];
    var curveDotsSvg = "";
    for (var ci = 0; ci < list.length; ci++) {
      var cit = list[ci];
      var px = curveX(ci);
      var py = curveY(cit.score);
      curvePts.push(fmtCoord(px) + "," + fmtCoord(py));
      var cAct = ci === activeIdx;
      var cColor = outcomeColorVar(cit.outcome);
      curveDotsSvg +=
        '<g class="ma-polar-curve-node" data-idx="' + ci + '">' +
          '<circle class="ma-polar-curve-hit" cx="' + fmtCoord(px) + '" cy="' + fmtCoord(py) + '" r="8" fill="transparent" data-idx="' + ci + '"></circle>' +
          '<circle class="ma-polar-curve-dot' + (cAct ? " is-active" : "") + '" data-idx="' + ci + '" data-outcome="' + escAttr(cit.outcome) + '"' +
          ' cx="' + fmtCoord(px) + '" cy="' + fmtCoord(py) + '" r="' + (cAct ? "4" : "2.1") + '"' +
          ' fill="' + cColor + '" pointer-events="none"></circle>' +
        "</g>";
    }

    var activeCx = curveX(activeIdx);
    var curveSvgHtml =
      '<svg class="ma-polar-curve" viewBox="0 0 ' + cw + " " + ch + '" role="img"' +
      ' aria-label="对局得分走势曲线，共 ' + list.length + ' 场，均值 ' + fmtScore(meanScore) + '">' +
        '<line class="ma-polar-curve-mean" x1="' + cPadX + '" y1="' + fmtCoord(meanCurveY) + '"' +
        ' x2="' + (cw - cPadX) + '" y2="' + fmtCoord(meanCurveY) + '"' +
        ' stroke="var(--ma-fx-indigo, #4F46E5)" stroke-width="1" stroke-dasharray="3 3" opacity="0.6"></line>' +
        '<line class="ma-polar-curve-guide" x1="' + fmtCoord(activeCx) + '" y1="4"' +
        ' x2="' + fmtCoord(activeCx) + '" y2="' + (ch - 4) + '"' +
        ' stroke="var(--ma-fx-blue, #2563EB)" stroke-width="1" stroke-dasharray="2 2" opacity="0.7"></line>' +
        (list.length >= 2
          ? '<polyline class="ma-polar-curve-line" fill="none" stroke="var(--ma-fx-blue, #2563EB)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" points="' + curvePts.join(" ") + '"></polyline>'
          : "") +
        curveDotsSvg +
      "</svg>";

    var deltaObj = getDeltaMeta(list, activeIdx);
    var singleDisabled = list.length === 1;

    containerEl.innerHTML =
      '<div class="ma-polar-wrap ma-sfx-host">' +
        '<div class="ma-polar-grid">' +
          '<div class="ma-polar-svg-wrap">' +
            polarSvgHtml +
          "</div>" +
          '<div class="ma-polar-side">' +
            '<div class="ma-polar-head" aria-live="polite">' +
              '<div class="ma-polar-title-group">' +
                '<div class="ma-polar-title">' + escHtml(activeItem.title) + "</div>" +
                '<div class="ma-polar-game">' + escHtml(activeItem.game_name_zh) + ' · <span class="ma-polar-round-tag">#' + (activeIdx + 1) + "/" + list.length + "</span></div>" +
              "</div>" +
              '<span class="ma-polar-winner" data-outcome="' + escAttr(activeItem.outcome) + '">' +
                escHtml(activeItem.winnerIcon + " " + activeItem.winnerLabel) +
              "</span>" +
            "</div>" +
            '<div class="ma-polar-score-row">' +
              '<div class="ma-polar-score">' + renderOdoSafe(fmtScore(activeItem.rawScore), undefined, { label: "本局得分" }) + "</div>" +
              '<span class="ma-polar-delta" data-tone="' + escAttr(deltaObj.dir) + '" data-dir="' + escAttr(deltaObj.dir) + '">' + escHtml(deltaObj.text) + "</span>" +
            "</div>" +
            '<div class="ma-polar-curve-wrap">' +
              '<div class="ma-polar-curve-head" style="display:flex;justify-content:space-between;align-items:baseline;font-size:11px;color:var(--ma-fx-muted, #646669);margin-bottom:4px;font-variant-numeric:tabular-nums;">' +
                '<span class="ma-polar-curve-title">近 ' + list.length + " 场走势</span>" +
                '<span class="ma-polar-curve-mean-label">均值 ' + escHtml(fmtScore(meanScore)) + "</span>" +
              "</div>" +
              curveSvgHtml +
            "</div>" +
            '<div class="ma-polar-meta ma-polar-stats">' +
              '<span class="ma-polar-stat ma-polar-stat-lat">' + renderSpeedLedSafe(activeItem.latency_ms, { compact: true }) + "</span>" +
              '<span class="ma-polar-stat ma-polar-stat-turns">' + escHtml(activeItem.turns == null ? "回合 —" : activeItem.turns + " 回合") + "</span>" +
              '<span class="ma-polar-stat ma-polar-stat-time">' + escHtml(activeItem.timestamp) + "</span>" +
            "</div>" +
            '<div class="ma-polar-scrubber-wrap">' +
              '<input type="range" class="ma-polar-scrubber" min="0" max="' + (list.length - 1) + '"' +
              ' value="' + activeIdx + '" step="1" aria-label="选择对局采样区间"' +
              (singleDisabled ? " disabled" : "") + ">" +
              '<div class="ma-polar-meta" style="justify-content:space-between;font-size:11px;">' +
                '<span>拖动或点按雷达辐条切换场次</span>' +
                (singleDisabled
                  ? '<span class="ma-polar-single-note">当前仅 1 场采样</span>'
                  : '<span class="ma-polar-scrubber-count">' + (activeIdx + 1) + " / " + list.length + "</span>") +
              "</div>" +
            "</div>" +
            '<div class="ma-polar-actions">' +
              '<button type="button" class="ma-polar-cta">查看本局回放</button>' +
            "</div>" +
          "</div>" +
        "</div>" +
      "</div>";

    var wrapEl = containerEl.querySelector(".ma-polar-wrap");
    var svgEl = containerEl.querySelector(".ma-polar-svg");
    var curveEl = containerEl.querySelector(".ma-polar-curve");
    var scrubberEl = containerEl.querySelector(".ma-polar-scrubber");
    var scrubberCountEl = containerEl.querySelector(".ma-polar-scrubber-count");
    var ctaEl = containerEl.querySelector(".ma-polar-cta");
    var activeRingEl = containerEl.querySelector(".ma-polar-active-ring");
    var centerValEl = containerEl.querySelector(".ma-polar-center-val");
    var centerSubEl = containerEl.querySelector(".ma-polar-center-sub");
    var guideEl = containerEl.querySelector(".ma-polar-curve-guide");
    var badgeEl = containerEl.querySelector(".ma-polar-winner");
    var gameEl = containerEl.querySelector(".ma-polar-game");
    var titleEl = containerEl.querySelector(".ma-polar-title");
    var scoreSlotEl = containerEl.querySelector(".ma-polar-score");
    var deltaEl = containerEl.querySelector(".ma-polar-delta");
    var latEl = containerEl.querySelector(".ma-polar-stat-lat");
    var turnsEl = containerEl.querySelector(".ma-polar-stat-turns");
    var timeEl = containerEl.querySelector(".ma-polar-stat-time");

    function getDeltaMeta(items, idx) {
      if (idx <= 0) {
        return { dir: "flat", text: "◆ 首场基准" };
      }
      var curr = items[idx];
      var prev = items[idx - 1];
      if (!curr.hasScore || !prev.hasScore) {
        return { dir: "flat", text: "◆ 较上局 —" };
      }
      var d = fmtDelta(curr.rawScore - prev.rawScore);
      return { dir: d.dir, text: d.text + " 较上局" };
    }

    function applySelection(nextRaw, emit) {
      if (destroyed) return;
      var parsed = Number(nextRaw);
      if (!Number.isFinite(parsed)) return;
      var nextIdx = Math.round(clamp(parsed, 0, list.length - 1));
      if (nextIdx === activeIdx) return;

      activeIdx = nextIdx;
      var item = list[activeIdx];
      var deg = activeIdx * (360 / maxBuckets) - 90;
      var pt = polarPoint(cx, cy, (item.score / 100) * maxR, deg);
      var col = outcomeColorVar(item.outcome);
      var newScoreText = fmtScore(item.rawScore);

      /* Update spoke groups, lines, dots */
      if (svgEl) {
        var groups = svgEl.querySelectorAll(".ma-polar-spoke-group[data-idx]");
        for (var gi = 0; gi < groups.length; gi++) {
          var g = groups[gi];
          var gIdx = Number(g.getAttribute("data-idx"));
          g.classList.toggle("is-active", gIdx === activeIdx);
        }
        var spokes = svgEl.querySelectorAll(".ma-polar-spoke[data-idx]");
        for (var si = 0; si < spokes.length; si++) {
          var sp = spokes[si];
          var sIdx = Number(sp.getAttribute("data-idx"));
          var isSpAct = sIdx === activeIdx;
          sp.classList.toggle("is-active", isSpAct);
          sp.setAttribute("stroke-width", isSpAct ? "2.8" : "1.8");
        }
        var dots = svgEl.querySelectorAll(".ma-polar-dot[data-idx]");
        for (var di = 0; di < dots.length; di++) {
          var dt = dots[di];
          var dIdx = Number(dt.getAttribute("data-idx"));
          var isDtAct = dIdx === activeIdx;
          dt.classList.toggle("is-active", isDtAct);
          dt.setAttribute("r", isDtAct ? "4.6" : "2.8");
        }
      }

      if (activeRingEl) {
        activeRingEl.setAttribute("cx", fmtCoord(pt.x));
        activeRingEl.setAttribute("cy", fmtCoord(pt.y));
        activeRingEl.setAttribute("stroke", col);
      }
      if (centerValEl) centerValEl.textContent = newScoreText;
      if (centerSubEl) centerSubEl.textContent = (activeIdx + 1) + "/" + list.length;

      /* Update curve guide & active dot */
      var nx = curveX(activeIdx);
      if (guideEl) {
        guideEl.setAttribute("x1", fmtCoord(nx));
        guideEl.setAttribute("x2", fmtCoord(nx));
      }
      if (curveEl) {
        var cDots = curveEl.querySelectorAll(".ma-polar-curve-dot[data-idx]");
        for (var cdi = 0; cdi < cDots.length; cdi++) {
          var cd = cDots[cdi];
          var cdIdx = Number(cd.getAttribute("data-idx"));
          var isCdAct = cdIdx === activeIdx;
          cd.classList.toggle("is-active", isCdAct);
          cd.setAttribute("r", isCdAct ? "4" : "2.1");
        }
      }

      /* Update readout */
      var dm = getDeltaMeta(list, activeIdx);
      if (badgeEl) {
        badgeEl.setAttribute("data-outcome", item.outcome);
        badgeEl.textContent = item.winnerIcon + " " + item.winnerLabel;
      }
      if (gameEl) gameEl.innerHTML = escHtml(item.game_name_zh) + ' · <span class="ma-polar-round-tag">#' + (activeIdx + 1) + "/" + list.length + "</span>";
      if (titleEl) titleEl.textContent = item.title;
      if (scoreSlotEl) {
        scoreSlotEl.innerHTML = renderOdoSafe(newScoreText, lastScoreText, { label: "本局得分" });
      }
      lastScoreText = newScoreText;
      if (deltaEl) {
        deltaEl.setAttribute("data-tone", dm.dir);
        deltaEl.setAttribute("data-dir", dm.dir);
        deltaEl.textContent = dm.text;
      }
      if (latEl) latEl.innerHTML = renderSpeedLedSafe(item.latency_ms, { compact: true });
      if (turnsEl) turnsEl.textContent = item.turns == null ? "回合 —" : item.turns + " 回合";
      if (timeEl) timeEl.textContent = item.timestamp;

      if (scrubberEl && String(scrubberEl.value) !== String(activeIdx)) {
        scrubberEl.value = String(activeIdx);
      }
      if (scrubberCountEl) {
        scrubberCountEl.textContent = (activeIdx + 1) + " / " + list.length;
      }

      if (emit && !inCallback && typeof options.onSelect === "function") {
        inCallback = true;
        try {
          options.onSelect(activeIdx, item.raw);
        } finally {
          inCallback = false;
        }
      }
    }

    function bind(el, evt, handler) {
      if (!el || typeof el.addEventListener !== "function") return;
      el.addEventListener(evt, handler);
      cleanups.push(function () {
        if (typeof el.removeEventListener === "function") {
          el.removeEventListener(evt, handler);
        }
      });
    }

    if (scrubberEl && !singleDisabled) {
      var onScrub = function () {
        applySelection(scrubberEl.value, true);
      };
      bind(scrubberEl, "input", onScrub);
      bind(scrubberEl, "change", onScrub);
    }

    function findIdxFromEvent(ev) {
      var target = ev && ev.target;
      while (target && target !== svgEl && target !== curveEl) {
        if (typeof target.getAttribute === "function") {
          var attr = target.getAttribute("data-idx");
          if (attr !== null && attr !== "") {
            var n = Number(attr);
            if (Number.isFinite(n) && n >= 0 && n < list.length) {
              return n;
            }
          }
        }
        target = target.parentNode;
      }
      return -1;
    }

    if (svgEl) {
      bind(svgEl, "click", function (ev) {
        var idx = findIdxFromEvent(ev);
        if (idx >= 0) applySelection(idx, true);
      });
      bind(svgEl, "keydown", function (ev) {
        var key = ev && ev.key;
        if (key === "Enter" || key === " ") {
          var idx = findIdxFromEvent(ev);
          if (idx >= 0) {
            if (typeof ev.preventDefault === "function") ev.preventDefault();
            applySelection(idx, true);
          }
        }
      });
    }

    if (curveEl) {
      bind(curveEl, "click", function (ev) {
        var idx = findIdxFromEvent(ev);
        if (idx >= 0) applySelection(idx, true);
      });
    }

    if (ctaEl) {
      bind(ctaEl, "click", function () {
        if (destroyed) return;
        if (typeof options.onOpenReplay === "function") {
          options.onOpenReplay(list[activeIdx].raw);
        }
      });
    }

    return {
      update: function (idx) {
        applySelection(idx, true);
      },
      destroy: function () {
        if (destroyed) return;
        destroyed = true;
        for (var ci = 0; ci < cleanups.length; ci++) {
          cleanups[ci]();
        }
        cleanups.length = 0;
        if (wrapEl && wrapEl.parentNode === containerEl) {
          containerEl.removeChild(wrapEl);
        } else {
          clearNode(containerEl);
        }
      }
    };
  }

  /* ------------------------------------------------------------------ *
   * 2. renderHexScope — 6-Axis Radar Scope + Phase-Synced Sweep + Bars
   *    SVG: strictly 280×240, center (140, 120), maxRadius = 82
   * ------------------------------------------------------------------ */
  function renderHexScope(containerEl, model, opts) {
    if (!containerEl || containerEl.nodeType !== 1) {
      return { highlightAxis: noop, destroy: noop };
    }
    var options = opts || {};
    var cleanups = [];
    var destroyed = false;

    if (!model || !Array.isArray(model.dims) || model.dims.length === 0) {
      containerEl.innerHTML =
        '<div class="ma-hex-scope is-empty">' +
          '<div class="ma-hex-empty" role="status">' +
            '<div class="ma-hex-empty-title">暂无六维能力采样数据</div>' +
            '<div class="ma-hex-empty-sub">选中具备评测维度的模型后将呈现六轴雷达与基准中位对比。</div>' +
          "</div>" +
        "</div>";
      return {
        highlightAxis: noop,
        destroy: function () {
          if (destroyed) return;
          destroyed = true;
          clearNode(containerEl);
        }
      };
    }

    var rawDims = model.dims.slice(0, 6);
    var dims = [];
    for (var k = 0; k < 6; k++) {
      var d = rawDims[k];
      if (d) {
        var sRaw = toFinite(d.score, NaN);
        var mRaw = toFinite(d.median, NaN);
        var hasS = Number.isFinite(sRaw);
        var hasM = Number.isFinite(mRaw);
        dims.push({
          idx: k,
          id: d.id == null || d.id === "" ? "dim-" + k : String(d.id),
          label_zh: d.label_zh ? String(d.label_zh) : String(d.id || "维度" + (k + 1)),
          score: hasS ? clamp(sRaw, 0, 100) : 0,
          rawScore: hasS ? sRaw : NaN,
          hasScore: hasS,
          median: hasM ? clamp(mRaw, 0, 100) : 0,
          rawMedian: hasM ? mRaw : NaN,
          hasMedian: hasM,
          placeholder: false
        });
      } else {
        dims.push({
          idx: k,
          id: "slot-" + k,
          label_zh: "待采样",
          score: 0,
          rawScore: NaN,
          hasScore: false,
          median: 0,
          rawMedian: NaN,
          hasMedian: false,
          placeholder: true
        });
      }
    }

    var cx = 140;
    var cy = 120;
    var maxR = 82;
    var tickR = 96;
    var sweepR = 88;
    var fxDisabled = options.fxEnabled === false;
    var activeDimId = null;

    function hexPointsAtRatio(ratio) {
      var pts = [];
      for (var i = 0; i < 6; i++) {
        var p = polarPoint(cx, cy, maxR * ratio, i * 60 - 90);
        pts.push(fmtCoord(p.x) + "," + fmtCoord(p.y));
      }
      return pts.join(" ");
    }

    /* 60 minor / 12 major inward clock ticks on outer compass ring r=96 */
    var ticksSvg =
      '<circle class="ma-hex-compass-ring" cx="' + cx + '" cy="' + cy + '" r="' + tickR + '"' +
      ' fill="none" stroke="var(--ma-fx-grid, rgba(32, 33, 35, 0.14))" stroke-width="1"></circle>';
    for (var t = 0; t < 60; t++) {
      var deg = t * 6 - 90;
      var maj = t % 5 === 0;
      var pIn = polarPoint(cx, cy, maj ? 90 : 92.5, deg);
      var pOut = polarPoint(cx, cy, tickR, deg);
      ticksSvg +=
        '<line class="ma-hex-tick' + (maj ? " ma-hex-tick-major is-major" : "") + '"' +
        ' x1="' + fmtCoord(pIn.x) + '" y1="' + fmtCoord(pIn.y) + '"' +
        ' x2="' + fmtCoord(pOut.x) + '" y2="' + fmtCoord(pOut.y) + '"' +
        ' stroke="var(--ma-fx-tick, rgba(32, 33, 35, 0.28))" stroke-width="' + (maj ? "1.3" : "0.75") + '"></line>';
    }

    /* 4 concentric hexagonal grid rings (25 / 50 / 75 / 100%) */
    var ringsSvg = "";
    var ratios = [0.25, 0.5, 0.75, 1];
    for (var ri = 0; ri < ratios.length; ri++) {
      var isOuter = ri === ratios.length - 1;
      ringsSvg +=
        '<polygon class="ma-hex-ring' + (isOuter ? " is-outer" : "") + '"' +
        ' points="' + hexPointsAtRatio(ratios[ri]) + '"' +
        ' fill="none" stroke="var(--ma-fx-grid, rgba(32, 33, 35, 0.16))"' +
        ' stroke-width="' + (isOuter ? "1.1" : "0.9") + '"' +
        (isOuter ? "" : ' stroke-dasharray="2 3"') + "></polygon>";
    }

    /* Stepped conic sweep wedge (avoids gradient <defs> ID collisions) */
    var sweepSlices = [
      { a0: -48, a1: -40, op: "0.025" },
      { a0: -40, a1: -32, op: "0.045" },
      { a0: -32, a1: -24, op: "0.075" },
      { a0: -24, a1: -16, op: "0.11" },
      { a0: -16, a1: -8, op: "0.155" },
      { a0: -8, a1: 0, op: "0.21" }
    ];
    var sweepSvg = '<g class="ma-hex-sweep" style="transform-origin:' + cx + "px " + cy + 'px;" aria-hidden="true">';
    for (var sw = 0; sw < sweepSlices.length; sw++) {
      var sl = sweepSlices[sw];
      var sp0 = polarPoint(cx, cy, sweepR, sl.a0 - 90);
      var sp1 = polarPoint(cx, cy, sweepR, sl.a1 - 90);
      sweepSvg +=
        '<path d="M ' + cx + " " + cy + " L " + fmtCoord(sp0.x) + " " + fmtCoord(sp0.y) +
        " A " + sweepR + " " + sweepR + " 0 0 1 " + fmtCoord(sp1.x) + " " + fmtCoord(sp1.y) + ' Z"' +
        ' fill="var(--ma-fx-blue, #2563EB)" fill-opacity="' + sl.op + '"></path>';
    }
    var leadPt = polarPoint(cx, cy, sweepR, -90);
    sweepSvg +=
      '<line class="ma-hex-sweep-lead" x1="' + cx + '" y1="' + cy + '" x2="' + fmtCoord(leadPt.x) + '" y2="' + fmtCoord(leadPt.y) + '"' +
      ' stroke="var(--ma-fx-blue, #2563EB)" stroke-width="1.2" opacity="0.65"></line>' +
      "</g>";

    /* 6 axis wedges, spokes, polygons, dots, pings, labels */
    var wedgesSvg = "";
    var spokesSvg = "";
    var medianPts = [];
    var modelPts = [];
    var dotsSvg = "";
    var pingsSvg = "";
    var labelsSvg = "";
    var labelPositions = [
      { x: 140, y: 12, anchor: "middle" },
      { x: 226, y: 69, anchor: "start" },
      { x: 226, y: 171, anchor: "start" },
      { x: 140, y: 228, anchor: "middle" },
      { x: 54, y: 171, anchor: "end" },
      { x: 54, y: 69, anchor: "end" }
    ];

    for (var i = 0; i < 6; i++) {
      var dim = dims[i];
      var axisDeg = i * 60 - 90;
      var w0 = polarPoint(cx, cy, sweepR, axisDeg - 30);
      var w1 = polarPoint(cx, cy, sweepR, axisDeg + 30);
      var edgePt = polarPoint(cx, cy, maxR, axisDeg);
      var medPt = polarPoint(cx, cy, (dim.median / 100) * maxR, axisDeg);
      var valPt = polarPoint(cx, cy, (dim.score / 100) * maxR, axisDeg);
      var eId = escAttr(dim.id);
      var fullTitle = dim.label_zh + ": " + fmtScore(dim.rawScore) + " (中位 " + fmtScore(dim.rawMedian) + ")";

      wedgesSvg +=
        '<path class="ma-hex-axis-wedge" data-dim-idx="' + i + '" data-dim="' + eId + '"' +
        ' d="M ' + cx + " " + cy + " L " + fmtCoord(w0.x) + " " + fmtCoord(w0.y) +
        " A " + sweepR + " " + sweepR + " 0 0 1 " + fmtCoord(w1.x) + " " + fmtCoord(w1.y) + ' Z"' +
        ' fill="var(--ma-fx-blue, #2563EB)"></path>';

      spokesSvg +=
        '<line class="ma-hex-spoke" data-dim-idx="' + i + '" data-dim="' + eId + '"' +
        ' x1="' + cx + '" y1="' + cy + '" x2="' + fmtCoord(edgePt.x) + '" y2="' + fmtCoord(edgePt.y) + '"' +
        ' stroke="var(--ma-fx-grid, rgba(32, 33, 35, 0.2))" stroke-width="1"></line>';

      medianPts.push(fmtCoord(medPt.x) + "," + fmtCoord(medPt.y));
      modelPts.push(fmtCoord(valPt.x) + "," + fmtCoord(valPt.y));

      if (!dim.placeholder) {
        pingsSvg +=
          '<circle class="ma-hex-ping" data-dim-idx="' + i + '" data-dim="' + eId + '"' +
          ' cx="' + fmtCoord(valPt.x) + '" cy="' + fmtCoord(valPt.y) + '" r="4.5"' +
          ' style="--ma-idx:' + i + ';"' +
          ' fill="none" stroke="var(--ma-fx-blue, #2563EB)" stroke-width="1.3" pointer-events="none"></circle>';

        dotsSvg +=
          '<g class="ma-hex-dot-group" data-dim-idx="' + i + '" data-dim="' + eId + '">' +
            '<title>' + escHtml(fullTitle) + "</title>" +
            '<circle class="ma-hex-hit" data-dim-idx="' + i + '" data-dim="' + eId + '"' +
            ' cx="' + fmtCoord(valPt.x) + '" cy="' + fmtCoord(valPt.y) + '" r="9" fill="transparent"></circle>' +
            '<circle class="ma-hex-dot" data-dim-idx="' + i + '" data-dim="' + eId + '"' +
            ' cx="' + fmtCoord(valPt.x) + '" cy="' + fmtCoord(valPt.y) + '" r="3.4"' +
            ' fill="var(--ma-fx-blue, #2563EB)" stroke="var(--ma-bg, #FFFFFF)" stroke-width="1.2" pointer-events="none"></circle>' +
          "</g>";
      }

      var lp = labelPositions[i];
      var shortLbl = truncateSvgLabel(dim.label_zh, 4);
      labelsSvg +=
        '<text class="ma-hex-label' + (dim.placeholder ? " is-placeholder" : "") + '"' +
        ' data-dim-idx="' + i + '" data-dim="' + eId + '"' +
        ' x="' + lp.x + '" y="' + lp.y + '" text-anchor="' + lp.anchor + '" dominant-baseline="central"' +
        ' font-size="10.5" fill="var(--ma-ink, #4E5052)">' +
          '<title>' + escHtml(fullTitle) + "</title>" +
          escHtml(shortLbl) +
        "</text>";
    }

    var hexSvgHtml =
      '<svg class="ma-hex-svg" viewBox="0 0 280 240" width="280" height="240" role="img"' +
      ' aria-label="' + escAttr((model.model_id ? String(model.model_id) + " " : "") + "六维能力雷达图") + '">' +
        wedgesSvg +
        ringsSvg +
        ticksSvg +
        spokesSvg +
        sweepSvg +
        '<polygon class="ma-hex-median" points="' + medianPts.join(" ") + '"' +
        ' fill="none" stroke="var(--ma-fx-indigo, #4F46E5)" stroke-width="1.2" stroke-dasharray="3 3"></polygon>' +
        '<polygon class="ma-hex-poly" points="' + modelPts.join(" ") + '"' +
        ' fill="var(--ma-fx-blue, #2563EB)" fill-opacity="0.16" stroke="var(--ma-fx-blue, #2563EB)" stroke-width="1.8" stroke-linejoin="round"></polygon>' +
        pingsSvg +
        dotsSvg +
        labelsSvg +
      "</svg>";

    /* Paired interactive 6-dim bars */
    var barsHtml = "";
    for (var bi = 0; bi < 6; bi++) {
      var bd = dims[bi];
      var beId = escAttr(bd.id);
      var diffMeta = bd.hasScore && bd.hasMedian
        ? fmtDelta(bd.rawScore - bd.rawMedian)
        : { dir: "flat", text: "◆ —" };
      var barAria = bd.label_zh + ": " + fmtScore(bd.rawScore) + " (中位 " + fmtScore(bd.rawMedian) + ")";
      var scorePct = fmtCoord(clamp(bd.score, 0, 100));
      var medPct = fmtCoord(clamp(bd.median, 0, 100));

      barsHtml +=
        '<div class="ma-hex-bar' + (bd.placeholder ? " is-placeholder" : "") + '"' +
        ' data-dim-idx="' + bi + '" data-dim="' + beId + '"' +
        ' tabindex="' + (bd.placeholder ? "-1" : "0") + '" role="button" aria-pressed="false"' +
        ' aria-label="' + escAttr(barAria) + '">' +
          '<div class="ma-hex-bar-head">' +
            '<span class="ma-hex-bar-label">' + escHtml(bd.label_zh) + "</span>" +
            '<span class="ma-hex-bar-val">' +
              '<span class="ma-hex-bar-score">' + escHtml(fmtScore(bd.rawScore)) + "</span>" +
              '<span class="ma-hex-bar-delta" data-tone="' + escAttr(diffMeta.dir) + '" data-dir="' + escAttr(diffMeta.dir) + '">' + escHtml(diffMeta.text) + "</span>" +
            "</span>" +
          "</div>" +
          '<div class="ma-hex-bar-track" aria-hidden="true">' +
            '<span class="ma-hex-bar-fill" style="width:' + scorePct + '%;"></span>' +
            (bd.hasMedian
              ? '<span class="ma-hex-bar-median" style="left:' + medPct + '%;"></span>'
              : "") +
          "</div>" +
        "</div>";
    }

    var metaHeaderHtml = "";
    if (model.model_id || Number.isFinite(toFinite(model.elo, NaN))) {
      var eloVal = toFinite(model.elo, NaN);
      metaHeaderHtml =
        '<div class="ma-hex-head" style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:8px;font-size:12.5px;">' +
          '<span class="ma-hex-model" style="font-weight:600;color:var(--ma-fx-heading, #202123);">' + escHtml(model.model_id ? String(model.model_id) : "六维能力剖析") + "</span>" +
          (Number.isFinite(eloVal)
            ? '<span class="ma-hex-elo" style="color:var(--ma-fx-muted, #646669);font-variant-numeric:tabular-nums;">Elo ' + escHtml(String(Math.round(eloVal))) + "</span>"
            : "") +
        "</div>";
    }

    containerEl.innerHTML =
      '<div class="ma-hex-scope ma-sfx-host"' + (fxDisabled ? ' data-fx-off="true"' : "") + ">" +
        metaHeaderHtml +
        '<div class="ma-hex-stage">' +
          hexSvgHtml +
          '<div class="ma-hex-bars" role="group" aria-label="六维能力指标对比">' +
            barsHtml +
          "</div>" +
        "</div>" +
      "</div>";

    var scopeEl = containerEl.querySelector(".ma-hex-scope");
    var barsEl = containerEl.querySelector(".ma-hex-bars");
    var svgEl = containerEl.querySelector(".ma-hex-svg");

    function clearActive() {
      activeDimId = null;
      if (!scopeEl) return;
      scopeEl.classList.remove("has-active");
      scopeEl.removeAttribute("data-active-dim");
      scopeEl.removeAttribute("data-active-idx");
      var actives = scopeEl.querySelectorAll(".is-active");
      for (var i = 0; i < actives.length; i++) {
        actives[i].classList.remove("is-active");
      }
      var pressed = scopeEl.querySelectorAll('.ma-hex-bar[aria-pressed="true"]');
      for (var p = 0; p < pressed.length; p++) {
        pressed[p].setAttribute("aria-pressed", "false");
      }
    }

    function applyHighlight(dimIdOrNull, notify) {
      if (destroyed || !scopeEl) return;
      if (dimIdOrNull === null || dimIdOrNull === undefined || dimIdOrNull === "") {
        var had = activeDimId !== null;
        clearActive();
        if (notify && had && typeof options.onDimFocus === "function") {
          options.onDimFocus(null);
        }
        return;
      }

      var targetStr = String(dimIdOrNull);
      var matchIdx = -1;
      for (var i = 0; i < dims.length; i++) {
        if (!dims[i].placeholder && dims[i].id === targetStr) {
          matchIdx = i;
          break;
        }
      }
      if (matchIdx < 0) {
        clearActive();
        return;
      }

      clearActive();
      activeDimId = dims[matchIdx].id;
      scopeEl.classList.add("has-active");
      scopeEl.setAttribute("data-active-dim", activeDimId);
      scopeEl.setAttribute("data-active-idx", String(matchIdx));

      var matched = scopeEl.querySelectorAll('[data-dim-idx="' + matchIdx + '"]');
      for (var mi = 0; mi < matched.length; mi++) {
        matched[mi].classList.add("is-active");
        if (matched[mi].classList && matched[mi].classList.contains("ma-hex-bar")) {
          matched[mi].setAttribute("aria-pressed", "true");
        }
      }

      if (notify && typeof options.onDimFocus === "function") {
        options.onDimFocus(activeDimId);
      }
    }

    function bind(el, evt, handler) {
      if (!el || typeof el.addEventListener !== "function") return;
      el.addEventListener(evt, handler);
      cleanups.push(function () {
        if (typeof el.removeEventListener === "function") {
          el.removeEventListener(evt, handler);
        }
      });
    }

    function findDimIdFromEvent(ev, boundary) {
      var target = ev && ev.target;
      while (target && target !== boundary) {
        if (typeof target.getAttribute === "function") {
          var idxAttr = target.getAttribute("data-dim-idx");
          if (idxAttr !== null && idxAttr !== "") {
            var idxNum = Number(idxAttr);
            if (Number.isFinite(idxNum) && idxNum >= 0 && idxNum < dims.length && !dims[idxNum].placeholder) {
              return dims[idxNum].id;
            }
          }
        }
        target = target.parentNode;
      }
      return null;
    }

    if (barsEl) {
      bind(barsEl, "click", function (ev) {
        var did = findDimIdFromEvent(ev, barsEl);
        if (did === null) return;
        applyHighlight(activeDimId === did ? null : did, true);
      });
      bind(barsEl, "keydown", function (ev) {
        var key = ev && ev.key;
        if (key === "Enter" || key === " ") {
          var did = findDimIdFromEvent(ev, barsEl);
          if (did !== null) {
            if (typeof ev.preventDefault === "function") ev.preventDefault();
            applyHighlight(activeDimId === did ? null : did, true);
          }
        } else if (key === "Escape" && activeDimId !== null) {
          applyHighlight(null, true);
        }
      });
    }

    if (svgEl) {
      bind(svgEl, "click", function (ev) {
        var did = findDimIdFromEvent(ev, svgEl);
        if (did === null) return;
        applyHighlight(activeDimId === did ? null : did, true);
      });
    }

    return {
      highlightAxis: function (dimIdOrNull) {
        applyHighlight(dimIdOrNull, false);
      },
      destroy: function () {
        if (destroyed) return;
        destroyed = true;
        for (var ci = 0; ci < cleanups.length; ci++) {
          cleanups[ci]();
        }
        cleanups.length = 0;
        activeDimId = null;
        if (scopeEl && scopeEl.parentNode === containerEl) {
          containerEl.removeChild(scopeEl);
        } else {
          clearNode(containerEl);
        }
      }
    };
  }

  return {
    renderPolarScope: renderPolarScope,
    renderHexScope: renderHexScope
  };
}

  var core = __maBuildOdoSparkLed(root, doc);
  var scopes = __maBuildPolarHex(root, doc, {
    escapeHtml: core.escapeHtml,
    escapeAttr: core.escapeAttr,
    renderOdometer: core.renderOdometer,
    renderSpeedLed: core.renderSpeedLed,
    isFxEnabled: core.isFxEnabled
  });

  var api = {
    version: "2.1.0",
    isFxEnabled: core.isFxEnabled,
    setFxEnabled: core.setFxEnabled,
    renderOdometer: core.renderOdometer,
    renderSparkline: core.renderSparkline,
    renderSpeedLed: core.renderSpeedLed,
    renderPolarScope: scopes.renderPolarScope,
    renderHexScope: scopes.renderHexScope,
    triggerRefreshPulse: core.triggerRefreshPulse
  };

  if (root) {
    root.MotionArenaMotion = api;
  }
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
