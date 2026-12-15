/**
 * engine.js — Windows 7 Wallpaper Peel (Verity Edition)
 * 100% GPU WebGL2 Interactive Live Wallpaper (60–240 FPS) by @larpmde
 *
 * Works in: Wallpaper Engine (Steam Workshop), BLACKWALL, and any modern browser.
 * Features:
 *  - True 3D Cylindrical Page-Curl GLSL ES 300 shader (specular fold crease, technical
 *    `LAYER_0 // DO NOT PEEL` reverse side, dynamic drop shadow & crimson rim light)
 *  - Supports Windows 7 Harmony OR any user Custom Image wallpaper!
 *  - Deep 3D Red Code Abyss + 16 pairs of real-time cursor-tracking glowing eyes
 *  - Condensing Cursed Grinning ASCII Verity Smiley with hollow pitch-black sockets & tracking pupils
 *  - Wallpaper resistance spasms + Multi-strand pitch-black & red-ASCII closing tentacles
 *  - Authentic Windows 7 Aero Error Dialog (RU & EN: "With love, Verity" / "С любовью, Верити")
 *  - Optional Web Audio SFX (paper peel, slam, glitch, Win7 Critical Stop + optional custom meme audio)
 */
(function () {
  "use strict";

  const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0 + 1e-9), 0, 1);
    return t * t * (3 - 2 * t);
  };

  // ---------------------------------------------------------------------------
  // Configurable Settings (Synced with Wallpaper Engine `project.json`)
  // ---------------------------------------------------------------------------
  const CFG = {
    custom_bg_image: "",
    interaction_mode: "hover",     // hover (default — works 100% on WE desktop!) | drag
    auto_slam: true,
    slam_delay: 4.0,
    verity_mode: "verity_smiley",  // verity_smiley | eyes_only
    crt_subtle: false,
    sound_enabled: false,
    sound_volume: 0.55,
    custom_verity_audio: "",
  };

  // ---------------------------------------------------------------------------
  // Web Audio Engine (Embedded Royalty-Free Foley + Optional Custom Audio)
  // ---------------------------------------------------------------------------
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.buffers = {};
      this.customAudioEl = null;
      this.unlocked = false;
      this.lastPeelSound = 0;
    }

    ensureContext() {
      if (!CFG.sound_enabled) return false;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        this.ctx = new AC();
        this._decodeEmbedded();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      this.unlocked = true;
      return true;
    }

    async _decodeEmbedded() {
      const assets = window.PEEL_ASSETS || {};
      const keys = ["sfx_peel", "sfx_crinkle", "sfx_slam", "sfx_glitch", "sfx_surge", "sfx_error"];
      for (const k of keys) {
        const uri = assets[k];
        if (!uri) continue;
        try {
          const b64 = uri.split(",")[1];
          const bin = atob(b64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          this.buffers[k] = await this.ctx.decodeAudioData(bytes.buffer);
        } catch (_) {}
      }
    }

    play(key, gainMul = 1.0, rate = 1.0) {
      if (!CFG.sound_enabled || !this.ensureContext()) return;
      const buf = this.buffers[key];
      if (!buf) return;
      try {
        const src = this.ctx.createBufferSource();
        const g = this.ctx.createGain();
        src.buffer = buf;
        src.playbackRate.value = rate;
        g.gain.value = clamp(CFG.sound_volume * gainMul, 0, 1.2);
        src.connect(g);
        g.connect(this.ctx.destination);
        src.start(0);
      } catch (_) {}
    }

    playPeelTick(now) {
      if (now - this.lastPeelSound < 0.34) return;
      this.lastPeelSound = now;
      this.play(Math.random() < 0.55 ? "sfx_peel" : "sfx_crinkle", 0.55, 0.92 + Math.random() * 0.18);
    }

    setCustomVerityAudio(path) {
      if (this.customAudioEl) {
        this.customAudioEl.pause();
        this.customAudioEl = null;
      }
      if (!path) return;
      const url = path.startsWith("file:") || path.startsWith("http") || path.startsWith("data:")
        ? path
        : "file:///" + path.replace(/\\/g, "/");
      const a = new Audio(url);
      a.loop = false;
      this.customAudioEl = a;
    }

    startCustomVerity() {
      if (!CFG.sound_enabled || !this.customAudioEl) return;
      try {
        this.customAudioEl.currentTime = 0;
        this.customAudioEl.volume = clamp(CFG.sound_volume * 0.9, 0, 1);
        this.customAudioEl.play().catch(() => {});
      } catch (_) {}
    }

    stopCustomVerity() {
      if (!this.customAudioEl) return;
      try {
        this.customAudioEl.pause();
        this.customAudioEl.currentTime = 0;
      } catch (_) {}
    }
  }

  const SFX = new SoundEngine();

  // ---------------------------------------------------------------------------
  // WebGL2 Shaders (GLSL ES 300)
  // ---------------------------------------------------------------------------
  const QUAD_VERT = `#version 300 es
  in vec2 in_pos;
  in vec2 in_uv;
  out vec2 v_uv;
  void main() {
    gl_Position = vec4(in_pos, 0.0, 1.0);
    v_uv = in_uv;
  }`;

  const ABYSS_FRAG = `#version 300 es
  precision highp float;
  in vec2 v_uv;
  uniform sampler2D u_code_tex;
  uniform sampler2D u_smiley_tex;
  uniform sampler2D u_ascii_tex;
  uniform vec2 u_res;
  uniform float u_time;
  uniform vec2 u_cursor_px;
  uniform float u_eyes_reveal;
  uniform float u_entity_appear;
  uniform float u_entity_surge;
  uniform float u_glitch;
  uniform float u_verity_enabled;
  uniform vec2 u_parallax;
  out vec4 f_color;

  float hash11(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
  }
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
      mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float sample_ascii(float lvl, vec2 cell_uv) {
    float idx = clamp(floor(lvl * 15.999), 0.0, 15.0);
    vec2 g_uv = vec2((idx + clamp(cell_uv.x, 0.02, 0.98)) / 16.0, clamp(cell_uv.y, 0.02, 0.98));
    return texture(u_ascii_tex, g_uv).r;
  }

  vec3 draw_distant_eye(vec2 px, vec2 eye_pos, float eye_r, float open_amt, vec2 look_dir, float intensity) {
    if (open_amt <= 0.01) return vec3(0.0);
    vec2 d = px - eye_pos;
    vec2 s = vec2(d.x / (eye_r * 1.55), d.y / (eye_r * 0.68 * max(0.06, open_amt)));
    float r2 = dot(s, s);
    float halo_d = length(d) / (eye_r * 2.8);
    vec3 col = vec3(0.85, 0.03, 0.03) * exp(-halo_d * halo_d * 2.1) * open_amt * intensity * 0.22;
    float mask = 1.0 - smoothstep(0.68, 1.04, r2);
    if (mask > 0.001) {
      vec2 pupil_pos = look_dir * eye_r * 0.36;
      float dp = length((d - pupil_pos) / vec2(eye_r * 0.42));
      float iris_glow = exp(-dp * dp * 0.95);
      float sx = (d.x - pupil_pos.x) / (eye_r * 0.22);
      float sy = (d.y - pupil_pos.y) / (eye_r * 0.28);
      float pupil = 1.0 - smoothstep(0.62, 1.02, sx * sx + sy * sy);
      vec3 ec = mix(vec3(0.78, 0.05, 0.04), vec3(1.0, 0.72, 0.58), iris_glow * 0.78);
      ec *= (1.0 - pupil * 0.92);
      col += ec * mask * intensity * 1.25;
    }
    return col;
  }

  vec3 draw_socket_pupil(vec2 px, vec2 sock_center, float sock_r, vec2 look_dir, float open_amt, float surge) {
    if (open_amt <= 0.01) return vec3(0.0);
    vec2 p_pos = sock_center + look_dir * (sock_r * 0.34);
    vec2 d = px - p_pos;
    float r = length(d);
    float core = exp(-pow(r / (sock_r * (0.14 + surge * 0.05)), 2.0));
    float ring = exp(-pow(r / (sock_r * 0.34), 2.0));
    float halo = exp(-pow(r / (sock_r * 1.15), 2.0));
    float streak = exp(-abs(d.y) / (sock_r * 0.14)) * exp(-abs(d.x) / (sock_r * (1.8 + surge * 4.5)));
    vec3 col = vec3(1.0, 0.96, 0.92) * core * (1.55 + surge * 0.95)
             + vec3(1.0, 0.16, 0.10) * ring * (0.85 + surge * 0.65)
             + vec3(0.75, 0.03, 0.03) * halo * 0.32
             + vec3(1.0, 0.22, 0.14) * streak * (0.22 + surge * 0.65);
    return col * open_amt;
  }

  void main() {
    vec2 px = v_uv * u_res;
    float min_dim = min(u_res.x, u_res.y);
    float sc = min_dim / 1080.0;

    // Anchor vanishing point inside upper-right peeled opening cleanly for ANY screen aspect ratio!
    vec2 vp = vec2(u_res.x - 270.0 * sc, 255.0 * sc) + u_parallax * 34.0 * sc;
    float surge_e = u_entity_surge * u_entity_surge;
    vec2 px_rush = vp + (px - vp) / (1.0 + surge_e * 0.68);
    vec2 rel = px_rush - vp;
    float dist_vp = length(rel);

    float fog_n = noise2(px_rush * (0.006 / sc) + vec2(0.0, u_time * 0.45));
    float radial_depth = exp(-dist_vp / (560.0 * sc));
    vec3 col = vec3(0.012, 0.001, 0.002);
    col += vec3(0.11, 0.006, 0.009) * radial_depth * (0.55 + 0.45 * fog_n);

    // 3D receding wireframe corridor ribs
    vec2 nrel = rel / (vec2(480.0, 350.0) * sc);
    float box_r = max(abs(nrel.x), abs(nrel.y));
    if (box_r > 0.03) {
      float zc = 1.0 / box_r;
      float rib = fract(zc * 0.65 - u_time * (0.32 + surge_e * 1.4));
      float rib_line = exp(-pow(min(rib, 1.0 - rib) * 26.0, 2.0));
      float diag = abs(abs(nrel.x) - abs(nrel.y));
      float strut = exp(-pow(diag * 34.0, 2.0)) * 0.50;
      float depth_fade = exp(-zc * 0.28) * smoothstep(0.04, 0.22, box_r);
      col += vec3(0.76, 0.04, 0.05) * (rib_line * 0.85 + strut) * depth_fade * (0.58 + 0.45 * u_entity_surge);
    }

    // 4 parallax layers of red scrolling code
    float code_dim = 1.0 - (u_entity_appear * u_verity_enabled) * 0.50;
    for (int L = 0; L < 4; L++) {
      float fl = float(L);
      float depth = 1.25 + fl * 1.15;
      float speed = (0.14 + fl * 0.065) * (1.0 + u_entity_surge * 2.2);
      vec2 p_off = u_parallax * (52.0 * sc / depth);
      vec2 layer_p = (px_rush - vp + p_off) * (depth * 0.62) + vp;
      vec2 cuv = fract(layer_p / (920.0 * sc) + vec2(fl * 0.27, -u_time * speed));
      if (u_glitch > 0.05) {
        float g_row = floor(cuv.y * 44.0);
        float g_hit = step(0.84, hash12(vec2(g_row + fl * 7.0, floor(u_time * 28.0))));
        cuv.x = fract(cuv.x + (hash11(g_row) - 0.5) * 0.16 * u_glitch * g_hit);
      }
      vec4 cs = texture(u_code_tex, cuv);
      float lfade = (1.0 / (0.65 + fl * 0.62)) * (0.62 + 0.38 * radial_depth);
      float pulse = 0.72 + 0.28 * sin(v_uv.y * 12.0 - u_time * (3.0 + fl));
      col += cs.rgb * cs.a * lfade * pulse * (0.85 + u_entity_surge * 0.55) * code_dim;
    }

    // 16 pairs of eerie glowing eyes tracking real mouse cursor!
    for (int i = 0; i < 16; i++) {
      float fi = float(i);
      float rx = hash11(fi * 17.31 + 3.1);
      float ry = hash11(fi * 29.73 + 9.7);
      float ex = u_res.x - mix(42.0, 580.0, rx) * sc;
      float max_y = mix(520.0, 175.0, rx) * sc;
      float ey = mix(42.0 * sc, max_y, ry);

      if (u_verity_enabled > 0.5 && length(vec2(ex - vp.x, ey - vp.y)) < 145.0 * sc) {
        ex += (ex > vp.x ? 120.0 : -155.0) * sc;
      }

      float z_depth = mix(0.38, 0.95, hash11(fi * 43.17 + 1.3));
      vec2 base_c = vec2(ex, ey) + u_parallax * (36.0 * sc * z_depth);
      vec2 ec = vp + (base_c - vp) * (1.0 + surge_e * 0.55);

      float thresh = (fi / 16.0) * 0.80;
      float open_a = smoothstep(thresh, thresh + 0.14, u_eyes_reveal);
      float bp = fract(u_time * (0.22 + hash11(fi * 11.7) * 0.18) + hash11(fi * 7.3));
      float blink = 1.0 - smoothstep(0.955, 0.975, bp) * (1.0 - smoothstep(0.975, 0.995, bp));
      open_a *= blink;

      vec2 to_cur = u_cursor_px - ec;
      vec2 look = to_cur / max(140.0 * sc, length(to_cur));
      float er = mix(3.6, 8.0, z_depth) * sc * (1.0 + surge_e * 0.32);
      float sep = er * 3.1;
      float bright = mix(0.45, 0.95, z_depth) * (0.85 + 0.15 * sin(u_time * 3.0 + fi));
      float tilt = (hash11(fi * 53.1) - 0.5) * 0.18;
      vec2 off = vec2(cos(tilt), sin(tilt)) * sep * 0.5;

      col += draw_distant_eye(px, ec - off, er, open_a, look, bright);
      col += draw_distant_eye(px, ec + off, er, open_a, look, bright);
    }

    // Condensing Cursed Grinning ASCII Verity Smiley!
    if (u_verity_enabled > 0.5 && u_entity_appear > 0.005) {
      float face_size = mix(385.0, 745.0, surge_e) * sc;
      vec2 face_center = vp + vec2(12.0 * sc * surge_e, -10.0 * sc * surge_e);

      vec2 f_px = px;
      float g_row_id = floor(px.y / (14.0 * sc));
      float g_trig = step(0.86 - u_entity_surge * 0.24, hash12(vec2(g_row_id, floor(u_time * 30.0))));
      f_px.x += (hash11(g_row_id * 3.1 + floor(u_time * 30.0)) - 0.5) * (14.0 + 48.0 * surge_e) * sc * g_trig;

      float cell_w = mix(6.8, 10.2, surge_e) * sc;
      float cell_h = mix(8.2, 12.4, surge_e) * sc;
      vec2 cell_id = floor((f_px - face_center) / vec2(cell_w, cell_h));
      vec2 cell_uv = fract((f_px - face_center) / vec2(cell_w, cell_h));
      vec2 cell_center_px = face_center + (cell_id + 0.5) * vec2(cell_w, cell_h);
      vec2 fuv = (cell_center_px - face_center) / face_size + 0.5;

      if (fuv.x >= 0.0 && fuv.x <= 1.0 && fuv.y >= 0.0 && fuv.y <= 1.0) {
        vec3 smap = texture(u_smiley_tex, fuv).rgb;
        float luma = smap.r;
        float head_occ = smap.g;
        float web_hf = smap.b;

        float cell_rand = hash12(cell_id + vec2(7.3, 19.1));
        float cell_appear = smoothstep(cell_rand * 0.52, cell_rand * 0.52 + 0.42, u_entity_appear);
        col *= (1.0 - head_occ * u_entity_appear * 0.96);

        float tick = floor(u_time * (11.0 + u_entity_surge * 18.0));
        float flick = (hash12(cell_id + tick * 1.37) - 0.5) * (0.12 + 0.20 * u_entity_surge);
        float combined = max(luma, web_hf * 0.58);
        float q_luma = clamp(combined + flick * step(0.08, combined), 0.0, 1.0);

        if (q_luma > 0.07 && cell_appear > 0.01) {
          float glyph = sample_ascii(q_luma, cell_uv);
          vec3 ac = mix(vec3(0.42, 0.012, 0.018), vec3(1.0, 0.13, 0.08), pow(q_luma, 0.82));
          ac = mix(ac, vec3(1.0, 0.78, 0.58), smoothstep(0.68, 0.96, q_luma) * (0.68 + 0.32 * u_entity_surge));
          if (luma < 0.12 && web_hf > 0.15) {
            ac = vec3(0.82, 0.09, 0.08) * (0.65 + 0.35 * sin(u_time * 16.0 + cell_id.x));
          }
          float scan = 0.88 + 0.12 * sin(f_px.y * 1.8);
          col += ac * glyph * scan * (1.18 + u_entity_surge * 0.72) * cell_appear;
          col += vec3(0.55, 0.025, 0.025) * pow(luma, 2.0) * 0.16 * cell_appear;
        }
      }

      vec2 left_sock = face_center + (vec2(0.365, 0.355) - 0.5) * face_size;
      vec2 right_sock = face_center + (vec2(0.545, 0.275) - 0.5) * face_size;
      float sock_r = face_size * 0.068;
      vec2 to_l = u_cursor_px - left_sock;
      vec2 to_r = u_cursor_px - right_sock;
      vec2 look_l = mix(to_l / max(120.0 * sc, length(to_l)), vec2(-0.06, 0.08), surge_e * 0.78);
      vec2 look_r = mix(to_r / max(120.0 * sc, length(to_r)), vec2(-0.06, 0.08), surge_e * 0.78);
      float popen = smoothstep(0.16, 0.55, u_entity_appear);
      col += draw_socket_pupil(f_px, left_sock, sock_r, look_l, popen, u_entity_surge);
      col += draw_socket_pupil(f_px, right_sock, sock_r, look_r, popen, u_entity_surge);
    }

    col += vec3(0.24, 0.012, 0.015) * surge_e * radial_depth;
    f_color = vec4(clamp(col, 0.0, 1.0), 1.0);
  }`;

  const PAGE_CURL_FRAG = `#version 300 es
  precision highp float;
  in vec2 v_uv;
  uniform sampler2D u_front_tex;
  uniform sampler2D u_back_tex;
  uniform sampler2D u_abyss_tex;
  uniform vec2 u_res;
  uniform vec2 u_front_res;
  uniform float u_peel_dist;
  uniform vec2 u_peel_dir;
  uniform float u_curl_radius;
  uniform float u_flutter_amp;
  uniform float u_time;
  uniform float u_abyss_intensity;
  uniform float u_glitch;
  uniform float u_red_flash;
  uniform float u_crt_subtle;
  out vec4 f_color;

  const float PI = 3.14159265359;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  // Cover-fit aspect preserving UV for any monitor resolution & custom background!
  vec2 cover_uv(vec2 uv, vec2 screen_res, vec2 img_res) {
    float sr = screen_res.x / max(1.0, screen_res.y);
    float ir = img_res.x / max(1.0, img_res.y);
    vec2 out_uv = uv;
    if (sr > ir) {
      float scale = ir / sr;
      out_uv.y = (uv.y - 0.5) * scale + 0.5;
    } else {
      float scale = sr / ir;
      out_uv.x = (uv.x - 0.5) * scale + 0.5;
    }
    return clamp(out_uv, 0.0, 1.0);
  }

  bool in_bounds(vec2 p) {
    return (p.x >= 0.0 && p.x <= u_res.x && p.y >= 0.0 && p.y <= u_res.y);
  }

  vec3 sample_front(vec2 p) {
    vec2 uv = cover_uv(p / u_res, u_res, u_front_res);
    return texture(u_front_tex, uv).rgb;
  }

  vec3 sample_back(vec2 p) {
    // Map cleanly relative to top-right corner so LAYER_0 stamp stays crisp at any aspect ratio!
    float sc = min(u_res.x, u_res.y) / 1080.0;
    vec2 uv = vec2(1.0 - (u_res.x - p.x) / (1440.0 * sc), p.y / (1080.0 * sc));
    return texture(u_back_tex, clamp(uv, 0.0, 1.0)).rgb;
  }

  vec3 sample_abyss(vec2 p) {
    vec2 uv = p / u_res;
    return texture(u_abyss_tex, vec2(uv.x, 1.0 - uv.y)).rgb;
  }

  void main() {
    vec2 uv_q = v_uv;
    if (u_glitch > 0.02) {
      float row = floor(uv_q.y * 54.0);
      float trig = step(0.88 - u_glitch * 0.16, hash12(vec2(row, floor(u_time * 34.0))));
      uv_q.x += (hash12(vec2(row * 1.73, floor(u_time * 34.0))) - 0.5) * 0.022 * u_glitch * trig;
    }
    vec2 p = uv_q * u_res;
    vec3 out_col;

    if (u_peel_dist < 1.5 || u_curl_radius < 1.0) {
      out_col = sample_front(p);
    } else {
      vec2 C = vec2(u_res.x, 0.0);
      vec2 D = normalize(u_peel_dir);
      vec2 T = vec2(-D.y, D.x);
      float R = u_curl_radius;
      float L_peel = 0.5 * (u_peel_dist + PI * R);
      vec2 P_fold_base = C + D * L_peel;

      float perp = dot(p - P_fold_base, T);
      float wave = (sin(perp * 0.0085 + u_time * 4.8) * 0.65 + sin(perp * 0.021 - u_time * 7.2) * 0.35) * u_flutter_amp;
      vec2 P_fold = P_fold_base + D * wave;
      float d = dot(p - P_fold, D);
      vec3 light_dir = normalize(vec3(-0.35, -0.45, 0.82));

      if (d >= 0.0) {
        vec2 p_back = p - D * (2.0 * d + PI * R);
        if (in_bounds(p_back)) {
          vec3 bcol = sample_back(p_back);
          float crease_ao = mix(0.84, 1.0, smoothstep(0.0, R * 1.1, d));
          float edge_dist = min(min(p_back.x, u_res.x - p_back.x), min(p_back.y, u_res.y - p_back.y));
          float edge_rim = exp(-edge_dist / 26.0) * 0.25 * u_abyss_intensity;
          float paper_edge = 1.0 - smoothstep(0.0, 2.5, edge_dist);
          float bend_hl = exp(-pow((d - R * 0.12) / (R * 0.35), 2.0)) * 0.14;
          out_col = bcol * crease_ao + vec3(0.45, 0.04, 0.04) * edge_rim + vec3(0.18) * paper_edge + vec3(0.85, 0.90, 0.96) * bend_hl;
        } else {
          vec3 flat_col = sample_front(p);
          vec2 p_sh = (p - vec2(18.0, 26.0)) - D * (2.0 * max(0.0, d - 16.0) + PI * R);
          float ox = max(0.0, max(-p_sh.x, p_sh.x - u_res.x));
          float oy = max(0.0, max(-p_sh.y, p_sh.y - u_res.y));
          float flap_sh = exp(-length(vec2(ox, oy)) / (28.0 + R * 0.52)) * 0.72;
          float crease_sh = exp(-d / (20.0 + R * 0.40)) * 0.54;
          float total_sh = clamp(max(flap_sh, crease_sh), 0.0, 0.78);
          vec3 red_spill = vec3(0.28, 0.02, 0.025) * exp(-d / 65.0) * u_abyss_intensity * 0.38;
          out_col = flat_col * (1.0 - total_sh) + red_spill;
        }
      } else if (d >= -R) {
        float ratio = clamp(-d / R, 0.0, 1.0);
        float a_bot = asin(ratio);
        float a_top = PI - a_bot;
        vec2 p_top = p + (-R * a_top - d) * D;
        if (in_bounds(p_top)) {
          vec3 bcol = sample_back(p_top);
          vec3 nrm = normalize(vec3(-D * sin(a_top), -cos(a_top)));
          float diff = max(0.22, dot(nrm, light_dir));
          vec3 hv = normalize(light_dir + vec3(0.0, 0.0, 1.0));
          float spec = pow(max(0.0, dot(nrm, hv)), 28.0) * 0.36;
          float rim_red = pow(1.0 - max(0.0, nrm.z), 2.2) * u_abyss_intensity;
          out_col = bcol * (0.48 + 0.58 * diff) + vec3(0.92, 0.95, 1.0) * spec + vec3(0.75, 0.06, 0.06) * rim_red * 0.55;
        } else {
          vec2 p_bot = p + (-R * a_bot - d) * D;
          if (in_bounds(p_bot)) {
            vec3 fcol = sample_front(p_bot);
            vec3 nrm = normalize(vec3(-D * sin(a_bot), cos(a_bot)));
            float diff = max(0.20, dot(nrm, light_dir));
            vec3 hv = normalize(light_dir + vec3(0.0, 0.0, 1.0));
            float spec = pow(max(0.0, dot(nrm, hv)), 36.0) * 0.42;
            out_col = fcol * (0.55 + 0.48 * diff) * mix(0.68, 1.0, nrm.z) + vec3(0.85, 0.94, 1.0) * spec;
          } else {
            vec3 abyss_col = sample_abyss(p);
            float dist_lip = max(0.0, -(d + R * 0.85));
            float lip_sh = mix(0.28, 1.0, smoothstep(0.0, 42.0 + R * 0.5, dist_lip));
            float cav_ao = mix(0.32, 1.0, smoothstep(0.0, 32.0, min(u_res.x - p.x, p.y)));
            out_col = abyss_col * lip_sh * cav_ao;
          }
        }
      } else {
        vec3 abyss_col = sample_abyss(p);
        float dist_lip = max(0.0, -(d + R * 0.85));
        float lip_sh = mix(0.28, 1.0, smoothstep(0.0, 42.0 + R * 0.5, dist_lip));
        float cav_ao = mix(0.32, 1.0, smoothstep(0.0, 32.0, min(u_res.x - p.x, p.y)));
        out_col = abyss_col * lip_sh * cav_ao;
      }
    }

    // Impact crimson flash + optional subtle retro LCD vibe
    out_col = mix(out_col, vec3(0.88, 0.08, 0.07), u_red_flash * 0.45);
    if (u_crt_subtle > 0.5) {
      float scan = 0.96 + 0.04 * cos(p.y * 3.14159);
      vec2 vc = v_uv - 0.5;
      out_col *= scan * clamp(1.0 - dot(vc, vc) * 0.28, 0.72, 1.0);
    }
    f_color = vec4(clamp(out_col, 0.0, 1.0), 1.0);
  }`;

  const TENTACLE_FRAG = `#version 300 es
  precision highp float;
  in vec2 v_uv;
  uniform sampler2D u_ascii_tex;
  uniform vec2 u_res;
  uniform vec2 u_peel_tip;
  uniform float u_peel_dist;
  uniform float u_tentacle_ext;
  uniform float u_tentacle_alpha;
  uniform float u_tentacle_clamp;
  uniform float u_time;
  out vec4 f_color;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
      mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }
  vec2 eval_bezier(vec2 p0, vec2 p1, vec2 p2, vec2 p3, float t) {
    float u = 1.0 - t;
    return u*u*u*p0 + 3.0*u*u*t*p1 + 3.0*u*t*t*p2 + t*t*t*p3;
  }
  vec2 sd_seg(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
    return vec2(length(pa - ba * h), h);
  }
  vec3 eval_tentacle(vec2 p, vec2 p0, vec2 p1, vec2 p2, vec2 p3, float ext, float wb, float wt, float wave_amp) {
    float best_d = 1e6;
    float best_t = 0.0;
    vec2 prev = p0;
    const int SEGS = 16;
    for (int i = 1; i <= SEGS; i++) {
      float t1 = (float(i) / float(SEGS)) * ext;
      float t0 = (float(i - 1) / float(SEGS)) * ext;
      vec2 cur = eval_bezier(p0, p1, p2, p3, t1);
      vec2 tang = normalize(cur - prev + vec2(1e-4));
      vec2 perp = vec2(-tang.y, tang.x);
      cur += perp * (sin(t1 * 8.5 - u_time * 16.0) * wave_amp * sin(t1 * 3.14159));
      vec2 sh = sd_seg(p, prev, cur);
      float tm = mix(t0, t1, sh.y);
      float rad = mix(wb, wt, pow(tm, 0.72));
      float barb = (noise2(vec2(tm * 26.0, u_time * 14.0)) - 0.5) * rad * 0.42;
      float sd = sh.x - (rad + barb);
      if (sd < best_d) { best_d = sd; best_t = tm; }
      prev = cur;
    }
    return vec3(best_d, best_t, 1.0);
  }
  float eval_claws(vec2 p, vec2 tip, vec2 dir_in, float clamp_amt, float sc) {
    if (clamp_amt <= 0.02) return 1e6;
    vec2 fwd = normalize(dir_in);
    vec2 side = vec2(-fwd.y, fwd.x);
    float d_min = 1e6;
    for (int k = -1; k <= 1; k++) {
      float fk = float(k);
      float len = (k == 0 ? 52.0 : 44.0) * sc * clamp_amt;
      float spread = fk * (0.48 - 0.16 * clamp_amt);
      vec2 d1 = normalize(fwd + side * spread);
      vec2 mid = tip + d1 * (len * 0.52);
      vec2 tend = mid + normalize(fwd - side * fk * 0.35) * (len * 0.48);
      vec2 s1 = sd_seg(p, tip - fwd * 6.0 * sc, mid);
      vec2 s2 = sd_seg(p, mid, tend);
      d_min = min(d_min, min(s1.x - mix(7.5, 4.2, s1.y) * sc, s2.x - mix(4.2, 1.4, s2.y) * sc));
    }
    return d_min;
  }
  float sample_ascii(float lvl, vec2 cuv) {
    float idx = clamp(floor(lvl * 15.999), 0.0, 15.0);
    return texture(u_ascii_tex, vec2((idx + clamp(cuv.x, 0.02, 0.98)) / 16.0, clamp(cuv.y, 0.02, 0.98))).r;
  }

  void main() {
    if (u_tentacle_alpha <= 0.005 || u_tentacle_ext <= 0.01) discard;
    vec2 p = v_uv * u_res;
    float sc = min(u_res.x, u_res.y) / 1080.0;
    float g_row = floor(p.y / (14.0 * sc));
    float g_hit = step(0.86, hash12(vec2(g_row, floor(u_time * 32.0))));
    vec2 pj = p + vec2((hash12(vec2(g_row * 3.1, floor(u_time * 32.0))) - 0.5) * 18.0 * sc * g_hit, 0.0);

    float pull_u = clamp(1.0 - (u_peel_dist / (640.0 * sc)), 0.0, 1.0);
    vec2 root1 = mix(vec2(u_res.x - 15.0 * sc, 315.0 * sc), vec2(u_res.x - 8.0 * sc, 28.0 * sc), pull_u);
    vec2 target1 = u_peel_tip + vec2(10.0, -6.0) * sc;
    vec2 span1 = target1 - root1;
    vec2 perp1 = normalize(vec2(-span1.y, span1.x) + vec2(1e-4));
    vec2 c1_a = root1 + span1 * 0.32 + perp1 * (72.0 * sc * (1.0 - 0.45 * u_tentacle_clamp));
    vec2 c1_b = root1 + span1 * 0.72 - perp1 * (48.0 * sc * (1.0 - 0.35 * u_tentacle_clamp));

    vec2 root2 = mix(vec2(u_res.x - 8.0 * sc, 410.0 * sc), vec2(u_res.x - 5.0 * sc, 46.0 * sc), pull_u);
    vec2 target2 = mix(u_peel_tip, vec2(u_res.x, 0.0), 0.34) + vec2(-14.0, 36.0) * sc;
    vec2 span2 = target2 - root2;
    vec2 perp2 = normalize(vec2(-span2.y, span2.x) + vec2(1e-4));
    vec2 c2_a = root2 + span2 * 0.35 - perp2 * 52.0 * sc;
    vec2 c2_b = root2 + span2 * 0.70 + perp2 * 36.0 * sc;

    float ext2 = clamp((u_tentacle_ext - 0.14) / 0.86, 0.0, 1.0);
    float sscale = clamp(u_peel_dist / (520.0 * sc), 0.38, 1.0) * sc;

    vec3 t1 = eval_tentacle(pj, root1, c1_a, c1_b, target1, u_tentacle_ext, 31.0 * sscale, 11.5 * sscale, 14.0 * sc);
    vec3 t2 = (ext2 > 0.01)
      ? eval_tentacle(pj, root2, c2_a, c2_b, target2, ext2, 18.0 * sscale, 6.8 * sscale, 11.0 * sc)
      : vec3(1e6, 0.0, 1.0);
    vec3 w1 = eval_tentacle(pj, root1 + vec2(0.0, 34.0 * sc), c1_a - perp1 * 34.0 * sc, c1_b + perp1 * 28.0 * sc, target1 + vec2(18.0, -14.0) * sc, u_tentacle_ext, 6.5 * sscale, 2.2 * sscale, 24.0 * sc);

    vec2 tip_actual = eval_bezier(root1, c1_a, c1_b, target1, u_tentacle_ext);
    float d_claws = eval_claws(pj, tip_actual, normalize(target1 - c1_b + vec2(1e-4)), u_tentacle_clamp, sscale / max(0.01, sc));

    float d_body = min(min(min(t1.x, t2.x), w1.x), d_claws);
    float t_param = (t1.x <= t2.x) ? t1.y : t2.y;

    vec2 p_sh = pj - vec2(14.0, 20.0) * sc;
    vec3 sh1 = eval_tentacle(p_sh, root1, c1_a, c1_b, target1, u_tentacle_ext, 31.0 * sscale, 11.5 * sscale, 14.0 * sc);
    float sh_alpha = (1.0 - smoothstep(-4.0 * sc, 28.0 * sc, sh1.x)) * 0.56 * u_tentacle_alpha;
    float body_alpha = (1.0 - smoothstep(-2.0, 2.2, d_body)) * u_tentacle_alpha;
    if (body_alpha < 0.005 && sh_alpha < 0.005) discard;

    float rim = exp(-max(0.0, -d_body) / (4.2 * sc)) * (1.0 - smoothstep(0.0, 3.5 * sc, d_body));
    vec2 cell_sz = vec2(9.0, 11.0) * sc;
    vec2 cid = floor(pj / cell_sz);
    vec2 cuv = fract(pj / cell_sz);
    float cval = hash12(cid + floor(u_time * 22.0) * 0.73);
    float glyph = sample_ascii(0.35 + 0.65 * cval, cuv);
    float gmask = step(0.42, cval) * smoothstep(2.0, -4.5 * sc, d_body);

    vec3 bcol = vec3(0.014, 0.002, 0.003);
    bcol += vec3(0.95, 0.11, 0.08) * glyph * gmask * 0.85;
    bcol += vec3(0.92, 0.06, 0.05) * rim * (0.55 + 0.55 * t_param);
    float aura = exp(-max(0.0, d_body) / (14.0 * sc)) * 0.24 * u_tentacle_alpha;

    vec3 out_col = mix(vec3(0.02, 0.0, 0.0), bcol, body_alpha) + vec3(0.75, 0.03, 0.03) * aura * (1.0 - body_alpha);
    f_color = vec4(clamp(out_col, 0.0, 1.0), clamp(max(body_alpha, max(sh_alpha, aura)), 0.0, 1.0));
  }`;

  // ---------------------------------------------------------------------------
  // WebGL2 Setup & Main Loop
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById("glcanvas");
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
  if (!gl) {
    document.body.innerHTML = "<p style='color:#fff;padding:24px;font-family:sans-serif'>WebGL2 required.</p>";
    return;
  }

  function compileShader(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error("GLSL error:", gl.getShaderInfoLog(sh));
    }
    return sh;
  }
  function createProgram(vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compileShader(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compileShader(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.error("Link error:", gl.getProgramInfoLog(p));
    }
    return p;
  }

  const progAbyss = createProgram(QUAD_VERT, ABYSS_FRAG);
  const progCurl = createProgram(QUAD_VERT, PAGE_CURL_FRAG);
  const progTentacle = createProgram(QUAD_VERT, TENTACLE_FRAG);

  // Fullscreen quad (top-left UV = (0,0), bottom-right = (1,1))
  const quadVerts = new Float32Array([-1, -1, 0, 1, 1, -1, 1, 1, -1, 1, 0, 0, 1, 1, 1, 0]);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);

  function bindQuad(prog) {
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const lPos = gl.getAttribLocation(prog, "in_pos");
    const lUv = gl.getAttribLocation(prog, "in_uv");
    gl.enableVertexAttribArray(lPos);
    gl.vertexAttribPointer(lPos, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(lUv);
    gl.vertexAttribPointer(lUv, 2, gl.FLOAT, false, 16, 8);
  }

  function createTexFromImg(img, repeat = false) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return tex;
  }

  function createPlaceholderTex() {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([8, 40, 88, 255]));
    return tex;
  }

  const textures = {
    wp_front: createPlaceholderTex(),
    wp_custom: null,
    wp_back: createPlaceholderTex(),
    code_atlas: createPlaceholderTex(),
    smiley_map: createPlaceholderTex(),
    ascii_ramp: createPlaceholderTex(),
  };
  let frontRes = [1920, 1080];
  let customRes = [1920, 1080];

  function loadImageTex(uri, key, repeat = false, onDims = null) {
    if (!uri) {
      if (key === "wp_custom") textures.wp_custom = null;
      return;
    }
    const img = new Image();
    // NOTE: Do NOT set crossOrigin="anonymous" — Wallpaper Engine CEF loads local custom images via file:///!
    img.onload = () => {
      if (key === "wp_custom" && textures.wp_custom) {
        gl.deleteTexture(textures.wp_custom);
      }
      textures[key] = createTexFromImg(img, repeat);
      if (onDims) onDims(img.naturalWidth || 1920, img.naturalHeight || 1080);
    };
    img.src = uri;
  }

  // Also allow dragging & dropping ANY image file onto the wallpaper (great for browser/BLACKWALL testing!)
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => {
    e.preventDefault();
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f && f.type && f.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = () => loadImageTex(reader.result, "wp_custom", false, (w, h) => (customRes = [w, h]));
      reader.readAsDataURL(f);
    }
  });

  const A = window.PEEL_ASSETS || {};
  loadImageTex(A.wp_front, "wp_front", false, (w, h) => (frontRes = [w, h]));
  loadImageTex(A.wp_back, "wp_back", false);
  loadImageTex(A.code_atlas, "code_atlas", true);
  loadImageTex(A.smiley_map, "smiley_map", false);
  loadImageTex(A.ascii_ramp, "ascii_ramp", false);

  // Dynamic Abyss Framebuffer (matches live canvas resolution)
  let W = 1920, H = 1080;
  let abyssTex = null, abyssFbo = null;
  let state = null;

  function resize() {
    const prevW = W;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = Math.max(320, Math.floor(window.innerWidth * dpr));
    H = Math.max(240, Math.floor(window.innerHeight * dpr));
    canvas.width = W;
    canvas.height = H;
    if (state && prevW > 0 && W !== prevW) {
      const scNow = Math.min(W, H) / 1080;
      state.tipX = W - 74 * scNow;
      state.tipY = 56 * scNow;
      state.targetTipX = state.tipX;
      state.targetTipY = state.tipY;
    }
    if (abyssTex) gl.deleteTexture(abyssTex);
    if (abyssFbo) gl.deleteFramebuffer(abyssFbo);
    abyssTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, abyssTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    abyssFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, abyssFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, abyssTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  window.addEventListener("resize", resize);
  resize();

  // ---------------------------------------------------------------------------
  // Interactive State Machine (IDLE -> PEELING / HELD_OPEN -> SLAMMING -> ERROR)
  // ---------------------------------------------------------------------------
  state = {
    mouseX: W * 0.5,
    mouseY: H * 0.5,
    mouseDown: false,
    dragging: false,
    hoverPeeling: false,
    tipX: W - 76,
    tipY: 56,
    targetTipX: W - 76,
    targetTipY: 56,
    openHoldTime: 0,
    verityPlayed: false,
    eyesReveal: 0,
    entityAppear: 0,
    entitySurge: 0,
    slamPhase: "none", // none | tentacle_out | yanking | rebound | cooldown
    slamT: 0,
    slamStartTipX: W - 76,
    slamStartTipY: 56,
    redFlash: 0,
    glitch: 0,
    shakeX: 0,
    shakeY: 0,
  };

  function getScreenPos(e) {
    const rect = canvas.getBoundingClientRect();
    const rw = Math.max(1, rect.width || window.innerWidth);
    const rh = Math.max(1, rect.height || window.innerHeight);
    const sx = ((e.clientX - rect.left) / rw) * W;
    const sy = ((e.clientY - rect.top) / rh) * H;
    return [sx, sy];
  }

  function triggerSlam() {
    if (state.slamPhase !== "none") return;
    state.dragging = false;
    state.hoverPeeling = false;
    state.slamPhase = "tentacle_out";
    state.slamT = 0;
    state.slamStartTipX = state.tipX;
    state.slamStartTipY = state.tipY;
    SFX.play("sfx_surge", 0.72, 0.92);
    SFX.play("sfx_glitch", 0.55, 1.0);
  }

  function handleDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    SFX.ensureContext();
    const [mx, my] = getScreenPos(e);
    state.mouseX = mx;
    state.mouseY = my;
    state.mouseDown = true;

    if (state.slamPhase !== "none") return;

    const sc = Math.min(W, H) / 1080;
    const distTip = Math.hypot(mx - state.tipX, my - state.tipY);
    const distCorner = Math.hypot(mx - W, my);

    // Pure 1:1 tactile grab ONLY when LMB is pressed near the curled corner or peeled flap!
    if (distTip < 300 * sc || distCorner < 380 * sc) {
      state.dragging = true;
      SFX.play("sfx_crinkle", 0.45, 1.08);
    }
  }

  function handleMove(e) {
    const [mx, my] = getScreenPos(e);
    state.mouseX = mx;
    state.mouseY = my;

    // Visual cursor hint (grab / grabbing) in browser & WE Editor
    const sc = Math.min(W, H) / 1080;
    const nearGrab =
      Math.hypot(mx - state.tipX, my - state.tipY) < 280 * sc ||
      Math.hypot(mx - W, my) < 340 * sc;
    canvas.style.cursor = state.dragging ? "grabbing" : nearGrab ? "grab" : "default";
  }

  function handleUp() {
    state.mouseDown = false;
    state.dragging = false;
  }

  // Classic mouse events (100% compatible with Wallpaper Engine CEF, BLACKWALL & browsers)
  window.addEventListener("mousedown", handleDown);
  window.addEventListener("mousemove", handleMove);
  window.addEventListener("mouseup", handleUp);
  window.addEventListener("blur", handleUp);
  window.addEventListener("touchstart", (e) => {
    if (e.touches && e.touches[0]) handleDown(e.touches[0]);
  }, { passive: true });
  window.addEventListener("touchmove", (e) => {
    if (e.touches && e.touches[0]) handleMove(e.touches[0]);
  }, { passive: true });
  window.addEventListener("touchend", handleUp, { passive: true });

  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" && Math.hypot(state.tipX - W, state.tipY) > 220) {
      triggerSlam();
    }
  });

  // ---------------------------------------------------------------------------
  // Wallpaper Engine `window.wallpaperPropertyListener`
  // ---------------------------------------------------------------------------
  window.wallpaperPropertyListener = {
    applyUserProperties(props) {
      if (!props) return;
      if (props.custom_bg_image) {
        CFG.custom_bg_image = props.custom_bg_image.value || "";
        if (CFG.custom_bg_image) {
          const url =
            CFG.custom_bg_image.startsWith("file:") ||
            CFG.custom_bg_image.startsWith("http") ||
            CFG.custom_bg_image.startsWith("data:")
              ? CFG.custom_bg_image
              : "file:///" + CFG.custom_bg_image.replace(/\\/g, "/");
          loadImageTex(url, "wp_custom", false, (w, h) => (customRes = [w, h]));
        } else {
          if (textures.wp_custom) gl.deleteTexture(textures.wp_custom);
          textures.wp_custom = null;
        }
      }
      if (props.interaction_mode) CFG.interaction_mode = props.interaction_mode.value;
      if (props.auto_slam) CFG.auto_slam = !!props.auto_slam.value;
      if (props.slam_delay) CFG.slam_delay = clamp(Number(props.slam_delay.value) || 4.0, 2.0, 12.0);
      if (props.verity_mode) CFG.verity_mode = props.verity_mode.value;
      if (props.crt_subtle) CFG.crt_subtle = !!props.crt_subtle.value;
      if (props.sound_enabled) CFG.sound_enabled = !!props.sound_enabled.value;
      if (props.sound_volume) CFG.sound_volume = clamp(Number(props.sound_volume.value) / 100, 0, 1);
      if (props.custom_verity_audio) {
        CFG.custom_verity_audio = props.custom_verity_audio.value || "";
        SFX.setCustomVerityAudio(CFG.custom_verity_audio);
      }
    },
  };

  // ---------------------------------------------------------------------------
  // Main 60–240 FPS GPU Render Loop
  // ---------------------------------------------------------------------------
  let lastTs = performance.now();

  function frame(nowMs) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (nowMs - lastTs) / 1000);
    lastTs = nowMs;
    const t = nowMs / 1000;
    const sc = Math.min(W, H) / 1080;

    // 1. Update Interactive Peel Kinematics
    const maxPeel = Math.min(W * 0.72, H * 0.92);
    const idleTipX = W - 74 * sc;
    const idleTipY = 56 * sc;

    let tentacleExt = 0;
    let tentacleAlpha = 0;
    let tentacleClamp = 0;
    let flutterAmp = 4.0 * sc;

    if (state.slamPhase === "none") {
      // Default Magnetic Hover Peel (works 100% on live Wallpaper Engine desktop & Editor without LMB conflict!)
      // Move cursor into top-right corner -> latches smoothly -> pull down-left to peel 1:1 with cursor!
      let activePeel = state.dragging;
      if (CFG.interaction_mode === "hover" && !state.dragging) {
        const dCorner = Math.hypot(state.mouseX - W, state.mouseY);
        const dTip = Math.hypot(state.mouseX - state.tipX, state.mouseY - state.tipY);
        if (!state.hoverPeeling && (dCorner < 220 * sc || dTip < 160 * sc)) {
          state.hoverPeeling = true;
          SFX.play("sfx_crinkle", 0.35, 1.05);
        }
        if (state.hoverPeeling) {
          // Release cleanly if user moves cursor back into the very corner or way off to the far left/bottom
          if (dCorner > maxPeel * 1.18) {
            state.hoverPeeling = false;
          } else {
            activePeel = true;
          }
        }
      }

      if (activePeel) {
        // Direct 1:1 mouse tracking while holding LMB (or in Hover mode) — zero weird jumps!
        let vx = state.mouseX - W;
        let vy = state.mouseY;
        if (vx > -48 * sc) vx = -48 * sc;
        if (vy < 36 * sc) vy = 36 * sc;
        const d = Math.hypot(vx, vy);
        if (d > maxPeel) {
          vx = (vx / d) * maxPeel;
          vy = (vy / d) * maxPeel;
        }
        state.targetTipX = W + vx;
        state.targetTipY = vy;
        if (Math.hypot(state.targetTipX - state.tipX, state.targetTipY - state.tipY) > 14 * sc) {
          SFX.playPeelTick(t);
        }
      } else {
        // Released LMB -> smoothly springs back to the subtle pre-curled top-right corner!
        const near = 1.0 - smoothstep(140 * sc, 340 * sc, Math.hypot(state.mouseX - W, state.mouseY));
        const fl = Math.sin(t * 4.4) * 3.5 * sc + Math.sin(t * 9.8) * 1.3 * sc;
        state.targetTipX = idleTipX - near * 24 * sc - fl * 0.75;
        state.targetTipY = idleTipY + near * 18 * sc + fl * 0.65;
      }

      // Wallpaper Resistance spasms right before Verity slams it shut!
      let resistOffsetX = 0, resistOffsetY = 0;
      const peelFracNow = clamp(Math.hypot(state.tipX - W, state.tipY) / (760 * sc), 0, 1);
      if (peelFracNow > 0.44 && activePeel) {
        state.openHoldTime += dt;
        const anger = CFG.auto_slam ? clamp(state.openHoldTime / CFG.slam_delay, 0, 1) : 0;
        if (anger > 0.52) {
          const rAmt = smoothstep(0.52, 0.96, anger);
          const pulse = Math.pow(Math.max(0, Math.sin(t * 14.0)), 6.0);
          resistOffsetX = (pulse * 52.0 + Math.sin(t * 52.0) * 8.0) * rAmt * sc;
          resistOffsetY = -(pulse * 38.0 + Math.cos(t * 46.0) * 6.0) * rAmt * sc;
          flutterAmp = (9.0 + 18.0 * rAmt) * sc;
          state.glitch = Math.max(state.glitch, rAmt * 0.35);
          state.entitySurge = lerp(state.entitySurge, rAmt * 0.72, dt * 5.0);
        }
        if (CFG.auto_slam && state.openHoldTime >= CFG.slam_delay) {
          triggerSlam();
        }
      } else {
        state.openHoldTime = Math.max(0, state.openHoldTime - dt * 2.5);
        state.entitySurge = lerp(state.entitySurge, 0, dt * 6.0);
        if (peelFracNow < 0.25 && state.verityPlayed) {
          state.verityPlayed = false;
          SFX.stopCustomVerity();
        }
      }

      const kFollow = activePeel ? 26.0 : 9.0;
      state.tipX = lerp(state.tipX, state.targetTipX + resistOffsetX, Math.min(1, dt * kFollow));
      state.tipY = lerp(state.tipY, state.targetTipY + resistOffsetY, Math.min(1, dt * kFollow));

      // Progressive eyes & Verity ASCII reveal based on how far user peeled!
      const eyesTarget = smoothstep(0.20, 0.56, peelFracNow);
      const entTarget = smoothstep(0.40, 0.62, peelFracNow);
      state.eyesReveal = lerp(state.eyesReveal, eyesTarget, Math.min(1, dt * 4.2));
      state.entityAppear = lerp(state.entityAppear, entTarget, Math.min(1, dt * 3.4));
      if (state.entityAppear > 0.45 && !state.verityPlayed) {
        state.verityPlayed = true;
        SFX.startCustomVerity();
      }
      state.glitch = lerp(state.glitch, 0, Math.min(1, dt * 8.0));
      state.redFlash = lerp(state.redFlash, 0, Math.min(1, dt * 10.0));
    } else if (state.slamPhase === "tentacle_out") {
      state.slamT += dt;
      const u = clamp(state.slamT / 0.34, 0, 1);
      tentacleExt = 1.0 - Math.pow(1.0 - u, 2.6);
      tentacleClamp = smoothstep(0.68, 1.0, u);
      tentacleAlpha = smoothstep(0.0, 0.14, u);
      state.entitySurge = lerp(state.entitySurge, 1.0, Math.min(1, dt * 9.0));
      state.glitch = 0.45 + 0.55 * u;
      flutterAmp = 20.0 * sc;
      if (u >= 1.0) {
        state.slamPhase = "yanking";
        state.slamT = 0;
        state.slamStartTipX = state.tipX;
        state.slamStartTipY = state.tipY;
        SFX.play("sfx_crinkle", 0.85, 0.92);
      }
    } else if (state.slamPhase === "yanking") {
      state.slamT += dt;
      const u = clamp(state.slamT / 0.32, 0, 1);
      const ease = clamp(u * u * (2.1 - 1.1 * u), 0, 1);
      state.tipX = lerp(state.slamStartTipX, W, ease);
      state.tipY = lerp(state.slamStartTipY, 0, ease);
      tentacleExt = 1.0;
      tentacleClamp = 1.0;
      tentacleAlpha = 1.0 - smoothstep(0.84, 1.0, u);
      state.glitch = 0.85;
      flutterAmp = 22.0 * sc * (1.0 - ease);
      if (u >= 1.0) {
        // SLAM IMPACT!
        state.slamPhase = "rebound";
        state.slamT = 0;
        state.redFlash = 0.85;
        state.glitch = 1.1;
        state.eyesReveal = 0;
        state.entityAppear = 0;
        state.entitySurge = 0;
        state.openHoldTime = 0;
        state.verityPlayed = false;
        SFX.stopCustomVerity();
        SFX.play("sfx_slam", 1.05, 0.96);
      }
    } else if (state.slamPhase === "rebound") {
      state.slamT += dt;
      if (state.slamT < 0.22) {
        const reb = Math.sin((state.slamT / 0.22) * Math.PI) * 26.0 * sc * Math.exp(-state.slamT * 8.0);
        state.tipX = W - reb * 0.76;
        state.tipY = reb * 0.65;
      } else {
        state.tipX = W;
        state.tipY = 0;
      }
      state.redFlash = Math.exp(-state.slamT * 12.0) * 0.72;
      state.glitch = Math.exp(-state.slamT * 9.0) * 0.95;
      if (state.slamT >= 0.45) {
        state.slamPhase = "cooldown";
        state.slamT = 0;
      }
    } else if (state.slamPhase === "cooldown") {
      state.slamT += dt;
      state.redFlash = 0;
      state.glitch = 0;
      if (state.slamT > 0.9) {
        const cu = smoothstep(0.9, 1.8, state.slamT);
        state.tipX = lerp(W, idleTipX, cu);
        state.tipY = lerp(0, idleTipY, cu);
        if (cu >= 1.0) state.slamPhase = "none";
      }
    }

    // Peel vector & cylinder radius
    const vx = state.tipX - W;
    const vy = state.tipY;
    const peelDist = Math.hypot(vx, vy);
    const dirX = peelDist > 1.0 ? vx / peelDist : -0.76;
    const dirY = peelDist > 1.0 ? vy / peelDist : 0.65;
    const curlR = peelDist > 1.5 ? clamp(peelDist * 0.145, 10.0 * sc, 86.0 * sc) : 0.0;
    const abyssIntensity = clamp(peelDist / (780 * sc) * 0.85 + state.entitySurge * 0.55, 0, 1);

    // -------------------------------------------------------------------------
    // PASS 1: Render 3D Red Abyss + Eyes + Condensing ASCII Verity into abyssFbo
    // -------------------------------------------------------------------------
    if (peelDist > 1.5) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, abyssFbo);
      gl.viewport(0, 0, W, H);
      gl.disable(gl.BLEND);
      bindQuad(progAbyss);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, textures.code_atlas);
      gl.uniform1i(gl.getUniformLocation(progAbyss, "u_code_tex"), 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, textures.smiley_map);
      gl.uniform1i(gl.getUniformLocation(progAbyss, "u_smiley_tex"), 1);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, textures.ascii_ramp);
      gl.uniform1i(gl.getUniformLocation(progAbyss, "u_ascii_tex"), 2);

      gl.uniform2f(gl.getUniformLocation(progAbyss, "u_res"), W, H);
      gl.uniform1f(gl.getUniformLocation(progAbyss, "u_time"), t);
      gl.uniform2f(gl.getUniformLocation(progAbyss, "u_cursor_px"), state.mouseX, state.mouseY);
      gl.uniform1f(gl.getUniformLocation(progAbyss, "u_eyes_reveal"), state.eyesReveal);
      gl.uniform1f(gl.getUniformLocation(progAbyss, "u_entity_appear"), state.entityAppear);
      gl.uniform1f(gl.getUniformLocation(progAbyss, "u_entity_surge"), state.entitySurge);
      gl.uniform1f(gl.getUniformLocation(progAbyss, "u_glitch"), state.glitch);
      gl.uniform1f(gl.getUniformLocation(progAbyss, "u_verity_enabled"), CFG.verity_mode === "verity_smiley" ? 1.0 : 0.0);
      const pxPar = ((state.mouseX / W) - 0.5) * 1.4;
      const pyPar = ((state.mouseY / H) - 0.5) * 1.4;
      gl.uniform2f(gl.getUniformLocation(progAbyss, "u_parallax"), pxPar, pyPar);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // -------------------------------------------------------------------------
    // PASS 2: Cylindrical 3D Page-Curl Composite to Main Screen
    // -------------------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND);
    bindQuad(progCurl);

    const useCustom = !!textures.wp_custom;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, useCustom ? textures.wp_custom : textures.wp_front);
    gl.uniform1i(gl.getUniformLocation(progCurl, "u_front_tex"), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, textures.wp_back);
    gl.uniform1i(gl.getUniformLocation(progCurl, "u_back_tex"), 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, abyssTex);
    gl.uniform1i(gl.getUniformLocation(progCurl, "u_abyss_tex"), 2);

    const fRes = useCustom ? customRes : frontRes;
    gl.uniform2f(gl.getUniformLocation(progCurl, "u_res"), W, H);
    gl.uniform2f(gl.getUniformLocation(progCurl, "u_front_res"), fRes[0], fRes[1]);
    gl.uniform1f(gl.getUniformLocation(progCurl, "u_peel_dist"), peelDist);
    gl.uniform2f(gl.getUniformLocation(progCurl, "u_peel_dir"), dirX, dirY);
    gl.uniform1f(gl.getUniformLocation(progCurl, "u_curl_radius"), curlR);
    gl.uniform1f(gl.getUniformLocation(progCurl, "u_flutter_amp"), flutterAmp);
    gl.uniform1f(gl.getUniformLocation(progCurl, "u_time"), t);
    gl.uniform1f(gl.getUniformLocation(progCurl, "u_abyss_intensity"), abyssIntensity);
    gl.uniform1f(gl.getUniformLocation(progCurl, "u_glitch"), state.glitch);
    gl.uniform1f(gl.getUniformLocation(progCurl, "u_red_flash"), state.redFlash);
    gl.uniform1f(gl.getUniformLocation(progCurl, "u_crt_subtle"), CFG.crt_subtle ? 1.0 : 0.0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // -------------------------------------------------------------------------
    // PASS 3: Closing Pitch-Black & Red-ASCII Spiderweb Tentacles Overlay
    // -------------------------------------------------------------------------
    if (tentacleAlpha > 0.005 && tentacleExt > 0.01) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      bindQuad(progTentacle);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, textures.ascii_ramp);
      gl.uniform1i(gl.getUniformLocation(progTentacle, "u_ascii_tex"), 0);

      gl.uniform2f(gl.getUniformLocation(progTentacle, "u_res"), W, H);
      gl.uniform2f(gl.getUniformLocation(progTentacle, "u_peel_tip"), state.tipX, state.tipY);
      gl.uniform1f(gl.getUniformLocation(progTentacle, "u_peel_dist"), peelDist);
      gl.uniform1f(gl.getUniformLocation(progTentacle, "u_tentacle_ext"), tentacleExt);
      gl.uniform1f(gl.getUniformLocation(progTentacle, "u_tentacle_alpha"), tentacleAlpha);
      gl.uniform1f(gl.getUniformLocation(progTentacle, "u_tentacle_clamp"), tentacleClamp);
      gl.uniform1f(gl.getUniformLocation(progTentacle, "u_time"), t);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  const isDemo = new URLSearchParams(window.location.search).get("demo") === "1";
  if (isDemo) {
    state.dragging = true;
    state.mouseX = W - 620 * (Math.min(W, H) / 1080);
    state.mouseY = 540 * (Math.min(W, H) / 1080);
    state.tipX = state.mouseX;
    state.tipY = state.mouseY;
    state.eyesReveal = 1.0;
    state.entityAppear = 1.0;
    CFG.auto_slam = false;
  }

  requestAnimationFrame(frame);
})();
