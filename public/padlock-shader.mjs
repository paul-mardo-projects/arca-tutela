/**
 * Arca Tutela — proceduralny shader kłódki z obrotową tarczą (WebGL1 GLSL ES 1.00).
 * Zero zewnętrznych zależności. Posiada obsługę prefers-reduced-motion, pauzę poza
 * ekranem (IntersectionObserver + visibilitychange), obsługę utraty kontekstu GPU
 * oraz lekki fallback Canvas 2D / CSS.
 */

export const PADLOCK_DIAL_ITEMS = Object.freeze([
  Object.freeze({ digit: "1", label: "Polisy", hint: "Ubezpieczenia na życie, zdrowie, majątek i pojazdy", action: "tab", mode: "prepare", tab: "policies" }),
  Object.freeze({ digit: "2", label: "Pożyczki i kredyty", hint: "Zobowiązania, raty i należności rodziny", action: "tab", mode: "prepare", tab: "loans" }),
  Object.freeze({ digit: "3", label: "Dom, majątek i konta", hint: "Nieruchomości, rachunki, dokumenty i kontakty", action: "tab", mode: "prepare", tab: "other" }),
  Object.freeze({ digit: "4", label: "Na co uważać", hint: "Terminy polis, luki ochrony i ważne przypomnienia", action: "tab", mode: "prepare", tab: "alerts" }),
  Object.freeze({ digit: "5", label: "Ile potrzebuje rodzina", hint: "Kalkulator potrzeb finansowych bliskich", action: "tab", mode: "prepare", tab: "calculator" }),
  Object.freeze({ digit: "6", label: "Druk i kopia zapasowa", hint: "Teczka awaryjna, kody QR i archiwum age", action: "tab", mode: "prepare", tab: "backup" }),
  Object.freeze({ digit: "7", label: "Coś się stało", hint: "Spokojne kroki działania dla bliskich w kryzysie", action: "mode", mode: "crisis", tab: null }),
  Object.freeze({ digit: "8", label: "Zobacz przykład", hint: "Otwórz gotowy przykładowy sejf bez własnych danych", action: "demo", mode: "prepare", tab: "policies" }),
  Object.freeze({ digit: "9", label: "Nowe funkcjonalności wkrótce", hint: "W przygotowaniu kolejne moduły rodzinnego sejfu", action: "soon", mode: null, tab: null }),
]);

/**
 * Zwraca kąt tarczy (radiany) dla podanej pozycji.
 * Pozycja 0 znajduje się u góry (-PI / 2), kolejne biegną zgodnie z ruchem wskazówek zegara.
 */
export function digitToAngleRadians(index, total = PADLOCK_DIAL_ITEMS.length) {
  const safeTotal = Math.max(1, Number(total) || 1);
  const safeIndex = ((Number(index) || 0) % safeTotal + safeTotal) % safeTotal;
  return -Math.PI / 2 + (safeIndex / safeTotal) * Math.PI * 2;
}

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;

uniform vec2 uResolution;
uniform float uTime;
uniform float uDialAngle;
uniform float uUnlock;
uniform vec2 uPointer;
uniform float uSoon;

varying vec2 vUv;

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float sdRing(vec2 p, float r, float w) {
  return abs(length(p) - r) - w;
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 uv = vUv;
  vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
  vec2 p = (uv - 0.5) * aspect * 2.0;

  // Tlo sceny (przezroczysty odcien wpasowany w jasna karte)
  vec3 bg = mix(vec3(0.925, 0.953, 0.945), vec3(0.875, 0.925, 0.914), smoothstep(-0.9, 0.9, p.y));

  // Subtelny cien pod korpusem klodki
  float shadow = smoothstep(0.62, 0.05, length((p - vec2(0.0, -0.78)) * vec2(0.85, 2.7)));
  vec3 col = mix(bg, vec3(0.06, 0.14, 0.17), shadow * 0.22);

  // Delikatny blysk tarczy za korpusem
  vec3 haloColor = mix(vec3(0.11, 0.55, 0.45), vec3(0.75, 0.55, 0.16), uSoon);
  float halo = exp(-2.4 * length(p - vec2(0.0, -0.18)));
  col += haloColor * halo * (0.11 + 0.03 * sin(uTime * 1.4));

  // U-ksztaltny palak (unoszony przy uUnlock -> 1.0)
  float shackleLift = uUnlock * 0.22;
  vec2 ps = p - vec2(0.0, 0.30 + shackleLift);
  float arch = sdRing(ps, 0.36, 0.072);
  float archCut = max(arch, -ps.y);
  float leftLeg = sdRoundBox(ps - vec2(-0.36, -0.18), vec2(0.072, 0.24), 0.04);
  float rightLeg = sdRoundBox(ps - vec2(0.36, -0.18 - uUnlock * 0.06), vec2(0.072, 0.24 - uUnlock * 0.06), 0.04);
  float shackle = min(archCut, min(leftLeg, rightLeg));
  if (shackle < 0.008) {
    float edge = smoothstep(0.008, -0.006, shackle);
    float sheen = 0.55 + 0.45 * sin(ps.x * 16.0 + ps.y * 5.0 + uPointer.x * 1.5);
    vec3 steel = mix(vec3(0.34, 0.41, 0.43), vec3(0.84, 0.90, 0.91), sheen * 0.78);
    float rim = smoothstep(-0.065, -0.01, shackle);
    steel += vec3(0.10) * rim;
    col = mix(col, steel, edge);
  }

  // Korpus klodki (ciemny szczotkowany metal)
  vec2 bodyCenter = vec2(0.0, -0.20);
  vec2 pb = p - bodyCenter;
  float bodyDist = sdRoundBox(pb, vec2(0.64, 0.56), 0.14);
  if (bodyDist < 0.012) {
    float mask = smoothstep(0.012, -0.006, bodyDist);
    float grain = (hash21(vec2(floor(pb.x * 18.0), floor(pb.y * 190.0))) - 0.5) * 0.045;
    float grad = clamp(0.5 + 0.5 * (pb.y * 0.9 - pb.x * 0.45), 0.0, 1.0);
    vec3 bodyBase = mix(vec3(0.055, 0.145, 0.184), vec3(0.102, 0.255, 0.295), grad);
    bodyBase += grain;

    // Swiatlo kierunkowe podazajace za wskaznikiem
    vec2 lightDir = normalize(vec2(-0.4, 0.75) + (uPointer - 0.5) * 0.65);
    float spec = pow(max(0.0, dot(normalize(pb + vec2(0.001)), lightDir)), 5.0);
    bodyBase += vec3(0.14, 0.26, 0.24) * spec * 0.28;

    // Wewnetrzna ramka metaliczna
    float bevel = smoothstep(-0.09, -0.012, bodyDist);
    bodyBase = mix(bodyBase, vec3(0.24, 0.42, 0.42), bevel * 0.36);

    // Dekoracyjna podzialka tarczy wewnatrz korpusu
    vec2 pd = p - vec2(0.0, -0.20);
    float r = length(pd);
    float angle = atan(pd.y, pd.x);

    // Zaglebienie pod pokretlo
    float recess = smoothstep(0.45, 0.42, r);
    bodyBase = mix(bodyBase, vec3(0.032, 0.090, 0.114), recess * 0.85);

    // Pierscien zewnetrzny tarczy (szmaragd lub bursztyn dla pozycji 9)
    float ringDist = abs(r - 0.41);
    float ringMask = smoothstep(0.022, 0.004, ringDist);
    vec3 ringAccent = mix(vec3(0.14, 0.64, 0.52), vec3(0.84, 0.61, 0.16), uSoon);
    bodyBase = mix(bodyBase, ringAccent, ringMask * (0.72 + 0.18 * sin(uTime * 1.8)));

    // 9 radialnych naciec odpowiadajacych cyfrom tarczy
    float tickPhase = cos((angle - 1.5707963) * 9.0);
    float tickBand = smoothstep(0.30, 0.31, r) * smoothstep(0.39, 0.38, r);
    float tickMask = smoothstep(0.92, 0.99, tickPhase) * tickBand;
    bodyBase = mix(bodyBase, vec3(0.66, 0.84, 0.80), tickMask * 0.72);

    // Obrotowe pokretlo centralne
    float knobMask = smoothstep(0.29, 0.275, r);
    float knobShade = 0.45 + 0.55 * clamp(0.5 + 0.5 * (pd.y - pd.x * 0.6) * 2.2, 0.0, 1.0);
    vec3 knobCol = mix(vec3(0.08, 0.19, 0.23), vec3(0.19, 0.34, 0.36), knobShade);
    bodyBase = mix(bodyBase, knobCol, knobMask);

    // Cienki pierscien na obwodzie pokretla
    float knobRim = smoothstep(0.012, 0.002, abs(r - 0.265));
    bodyBase = mix(bodyBase, vec3(0.52, 0.74, 0.68), knobRim * 0.55);

    // Swiecaca wskazowka skierowana na aktualnie wybrana cyfre
    vec2 dir = vec2(cos(uDialAngle), -sin(uDialAngle));
    float along = dot(pd, dir);
    float perp = abs(dot(pd, vec2(-dir.y, dir.x)));
    float notch = step(0.08, along) * step(along, 0.37) * smoothstep(0.028, 0.008, perp);
    vec3 notchCol = mix(vec3(0.25, 0.92, 0.72), vec3(0.98, 0.76, 0.26), uSoon);
    bodyBase = mix(bodyBase, notchCol, notch);

    // Srodkowy nit / dziurka klucza
    float core = smoothstep(0.075, 0.055, r);
    vec3 coreCol = mix(vec3(0.04, 0.10, 0.12), vec3(0.16, 0.66, 0.52), uUnlock);
    bodyBase = mix(bodyBase, coreCol, core);

    col = mix(col, bodyBase, mask);
  }

  // Delikatna winieta krawedzi plotna
  float vignette = smoothstep(1.38, 0.55, length(p));
  col = mix(bg, col, vignette);

  gl_FragColor = vec4(col, 1.0);
}
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function drawFallback2d(ctx, width, height, { angle, unlock, isSoon }) {
  ctx.clearRect(0, 0, width, height);
  const cx = width / 2;
  const scale = Math.min(width / 320, height / 360);
  const bodyW = 200 * scale;
  const bodyH = 190 * scale;
  const bodyX = cx - bodyW / 2;
  const bodyY = 122 * scale;
  const lift = unlock * 28 * scale;

  ctx.save();
  // Palak
  ctx.strokeStyle = "#8aa0a4";
  ctx.lineWidth = 22 * scale;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(cx, 120 * scale - lift, 58 * scale, Math.PI, 0, false);
  ctx.moveTo(cx - 58 * scale, 120 * scale - lift);
  ctx.lineTo(cx - 58 * scale, 152 * scale - lift);
  ctx.moveTo(cx + 58 * scale, 120 * scale - lift);
  ctx.lineTo(cx + 58 * scale, (148 - unlock * 10) * scale - lift);
  ctx.stroke();

  // Korpus
  const grad = ctx.createLinearGradient(bodyX, bodyY, bodyX + bodyW, bodyY + bodyH);
  grad.addColorStop(0, "#173c46");
  grad.addColorStop(1, "#0f2630");
  ctx.fillStyle = grad;
  const r = 24 * scale;
  ctx.beginPath();
  ctx.moveTo(bodyX + r, bodyY);
  ctx.lineTo(bodyX + bodyW - r, bodyY);
  ctx.quadraticCurveTo(bodyX + bodyW, bodyY, bodyX + bodyW, bodyY + r);
  ctx.lineTo(bodyX + bodyW, bodyY + bodyH - r);
  ctx.quadraticCurveTo(bodyX + bodyW, bodyY + bodyH, bodyX + bodyW - r, bodyY + bodyH);
  ctx.lineTo(bodyX + r, bodyY + bodyH);
  ctx.quadraticCurveTo(bodyX, bodyY + bodyH, bodyX, bodyY + bodyH - r);
  ctx.lineTo(bodyX, bodyY + r);
  ctx.quadraticCurveTo(bodyX, bodyY, bodyX + r, bodyY);
  ctx.closePath();
  ctx.fill();

  // Tarcza wewnetrzna
  const dialCy = bodyY + bodyH * 0.52;
  ctx.beginPath();
  ctx.arc(cx, dialCy, 68 * scale, 0, Math.PI * 2);
  ctx.fillStyle = "#0a1c24";
  ctx.fill();
  ctx.lineWidth = 5 * scale;
  ctx.strokeStyle = isSoon ? "#d49c2a" : "#1f9d80";
  ctx.stroke();

  // Wskazowka
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(angle) * 14 * scale, dialCy + Math.sin(angle) * 14 * scale);
  ctx.lineTo(cx + Math.cos(angle) * 58 * scale, dialCy + Math.sin(angle) * 58 * scale);
  ctx.lineWidth = 6 * scale;
  ctx.strokeStyle = isSoon ? "#f5c24a" : "#3ce0b0";
  ctx.stroke();
  ctx.restore();
}

function shortestAngleStep(current, target) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Inicjalizuje interaktywny shader kłódki na elemencie `<canvas>`.
 */
export function createPadlockShader(canvas, options = {}) {
  const noop = {
    setDigitIndex() {},
    setUnlocked() {},
    setActive() {},
    destroy() {},
    getMode: () => "none",
  };
  if (!canvas || typeof window === "undefined" || typeof document === "undefined") {
    return noop;
  }

  let mode = "css-fallback";
  let gl = null;
  let ctx2d = null;
  let program = null;
  let buffer = null;
  let uniforms = null;
  let rafId = 0;
  let destroyed = false;
  let inViewport = true;
  let isActive = options.active !== false;
  let pageVisible = document.visibilityState !== "hidden";

  const mediaReduced = typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;
  let reducedMotion = Boolean(mediaReduced?.matches);

  const totalItems = Number(options.totalDigits) || PADLOCK_DIAL_ITEMS.length;
  let targetAngle = digitToAngleRadians(options.initialIndex ?? 0, totalItems);
  let currentAngle = targetAngle;
  let targetUnlock = options.unlocked ? 1 : 0;
  let currentUnlock = targetUnlock;
  let isSoon = (options.initialIndex ?? 0) === totalItems - 1 ? 1 : 0;
  let pointerX = 0.5;
  let pointerY = 0.5;
  const startedAt = performance.now();

  function setupWebGL() {
    try {
      const created = canvas.getContext("webgl", {
        alpha: false,
        antialias: true,
        powerPreference: "low-power",
        preserveDrawingBuffer: false,
      });
      if (!created) return false;
      const vert = compileShader(created, created.VERTEX_SHADER, VERT_SRC);
      const frag = compileShader(created, created.FRAGMENT_SHADER, FRAG_SRC);
      if (!vert || !frag) {
        if (vert) created.deleteShader(vert);
        if (frag) created.deleteShader(frag);
        return false;
      }
      const prog = created.createProgram();
      if (!prog) {
        created.deleteShader(vert);
        created.deleteShader(frag);
        return false;
      }
      created.attachShader(prog, vert);
      created.attachShader(prog, frag);
      created.linkProgram(prog);
      created.deleteShader(vert);
      created.deleteShader(frag);
      if (!created.getProgramParameter(prog, created.LINK_STATUS)) {
        created.deleteProgram(prog);
        return false;
      }
      const quad = created.createBuffer();
      created.bindBuffer(created.ARRAY_BUFFER, quad);
      created.bufferData(created.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), created.STATIC_DRAW);
      const posLoc = created.getAttribLocation(prog, "aPos");
      created.useProgram(prog);
      created.enableVertexAttribArray(posLoc);
      created.vertexAttribPointer(posLoc, 2, created.FLOAT, false, 0, 0);

      gl = created;
      program = prog;
      buffer = quad;
      uniforms = {
        uResolution: gl.getUniformLocation(prog, "uResolution"),
        uTime: gl.getUniformLocation(prog, "uTime"),
        uDialAngle: gl.getUniformLocation(prog, "uDialAngle"),
        uUnlock: gl.getUniformLocation(prog, "uUnlock"),
        uPointer: gl.getUniformLocation(prog, "uPointer"),
        uSoon: gl.getUniformLocation(prog, "uSoon"),
      };
      mode = "webgl";
      canvas.dataset.renderMode = "webgl";
      return true;
    } catch {
      return false;
    }
  }

  function activateFallback() {
    gl = null;
    program = null;
    buffer = null;
    uniforms = null;
    try {
      ctx2d = canvas.getContext("2d");
    } catch {
      ctx2d = null;
    }
    mode = ctx2d ? "canvas2d" : "css-fallback";
    canvas.dataset.renderMode = mode;
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(220, Math.round(rect.width || canvas.width || 320));
    const cssH = Math.max(250, Math.round(rect.height || canvas.height || 360));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const nextW = Math.round(cssW * dpr);
    const nextH = Math.round(cssH * dpr);
    if (canvas.width !== nextW || canvas.height !== nextH) {
      canvas.width = nextW;
      canvas.height = nextH;
    }
    if (gl) {
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
  }

  function renderSingleFrame(nowMs = performance.now()) {
    if (destroyed) return;
    resizeCanvas();
    const elapsed = (nowMs - startedAt) * 0.001;
    if (mode === "webgl" && gl && program && uniforms) {
      gl.useProgram(program);
      gl.uniform2f(uniforms.uResolution, canvas.width, canvas.height);
      gl.uniform1f(uniforms.uTime, reducedMotion ? 0.0 : elapsed);
      gl.uniform1f(uniforms.uDialAngle, currentAngle);
      gl.uniform1f(uniforms.uUnlock, currentUnlock);
      gl.uniform2f(uniforms.uPointer, pointerX, pointerY);
      gl.uniform1f(uniforms.uSoon, isSoon);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else if (mode === "canvas2d" && ctx2d) {
      drawFallback2d(ctx2d, canvas.width, canvas.height, {
        angle: currentAngle,
        unlock: currentUnlock,
        isSoon: isSoon > 0.5,
      });
    }
  }

  function stopLoop() {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function shouldAnimate() {
    return !destroyed && !reducedMotion && inViewport && isActive && pageVisible && mode === "webgl";
  }

  function tick(nowMs) {
    rafId = 0;
    if (destroyed) return;
    currentAngle += shortestAngleStep(currentAngle, targetAngle) * 0.18;
    currentUnlock += (targetUnlock - currentUnlock) * 0.14;
    renderSingleFrame(nowMs);
    if (shouldAnimate()) {
      rafId = window.requestAnimationFrame(tick);
    }
  }

  function ensureFrame() {
    if (shouldAnimate()) {
      if (!rafId) rafId = window.requestAnimationFrame(tick);
    } else {
      stopLoop();
      currentAngle = targetAngle;
      currentUnlock = targetUnlock;
      renderSingleFrame();
    }
  }

  function handleContextLost(ev) {
    ev.preventDefault();
    stopLoop();
    activateFallback();
    renderSingleFrame();
  }

  function handleContextRestored() {
    if (destroyed) return;
    if (setupWebGL()) {
      ensureFrame();
    }
  }

  function handleVisibilityChange() {
    pageVisible = document.visibilityState !== "hidden";
    ensureFrame();
  }

  function handleReducedMotionChange(ev) {
    reducedMotion = Boolean(ev.matches);
    ensureFrame();
  }

  function handlePointerMove(ev) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointerX = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
    pointerY = Math.max(0, Math.min(1, 1 - (ev.clientY - rect.top) / rect.height));
  }

  function handleResize() {
    renderSingleFrame();
  }

  if (!setupWebGL()) {
    activateFallback();
  }

  let observer = null;
  if (typeof window.IntersectionObserver === "function") {
    observer = new window.IntersectionObserver((entries) => {
      inViewport = entries.some((entry) => entry.isIntersecting);
      ensureFrame();
    }, { threshold: 0.05 });
    observer.observe(canvas);
  }

  canvas.addEventListener("webglcontextlost", handleContextLost);
  canvas.addEventListener("webglcontextrestored", handleContextRestored);
  canvas.addEventListener("pointermove", handlePointerMove);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("resize", handleResize);
  if (mediaReduced && typeof mediaReduced.addEventListener === "function") {
    mediaReduced.addEventListener("change", handleReducedMotionChange);
  }

  ensureFrame();

  return {
    setDigitIndex(index) {
      const clamped = Math.max(0, Math.min(totalItems - 1, Number(index) || 0));
      targetAngle = digitToAngleRadians(clamped, totalItems);
      isSoon = clamped === totalItems - 1 ? 1 : 0;
      ensureFrame();
    },
    setUnlocked(unlocked) {
      targetUnlock = unlocked ? 1 : 0;
      ensureFrame();
    },
    setActive(active) {
      isActive = Boolean(active);
      ensureFrame();
    },
    getMode: () => mode,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stopLoop();
      observer?.disconnect();
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      canvas.removeEventListener("webglcontextrestored", handleContextRestored);
      canvas.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("resize", handleResize);
      if (mediaReduced && typeof mediaReduced.removeEventListener === "function") {
        mediaReduced.removeEventListener("change", handleReducedMotionChange);
      }
      if (gl) {
        if (buffer) gl.deleteBuffer(buffer);
        if (program) gl.deleteProgram(program);
      }
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}
