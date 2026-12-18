/* environment.js - maps, track geometry, streamed scenery, sky, weather */
(function (TS) {
  'use strict';
  const T = THREE;
  if (T.ColorManagement) T.ColorManagement.legacyMode = false;

  TS.MAPS = {
    indian: { name: 'Indian Railway Route', icon: '🛕', desc: 'Green fields, palm trees, temples and busy junctions.',
      stations: ['New Delhi Jn', 'Mathura', 'Agra Cantt', 'Gwalior Jn'],
      ground: [0x6f9a3d, 0x8fb04a, 0xb39a5c], hill: 12, curve: 1.0, climb: 1, trees: ['round', 'palm'], treeCount: 34, houses: 7, style: 'indian', far: 0x6f86a0, farH: 50 },
    mountain: { name: 'Mountain Railway Route', icon: '🏔️', desc: 'Pine forests, deep gorges, snowy peaks and sharp bends.',
      stations: ['Kalka', 'Pine Ridge', 'Eagle Pass', 'Shimla Summit'],
      ground: [0x46703a, 0x5d7f48, 0x7d776c], hill: 75, curve: 1.45, climb: 2.6, trees: ['pine'], treeCount: 90, houses: 2, style: 'chalet', far: 0x5a6f8c, farH: 210 },
    city: { name: 'City Railway Route', icon: '🏙️', desc: 'Skyscrapers, roads with traffic and lit-up nights.',
      stations: ['Central Terminus', 'Tech Park', 'Harbour View', 'Grand City'],
      ground: [0x6d7276, 0x5e6468, 0x5a7a4a], hill: 0, curve: 0.6, climb: 0.4, trees: ['round'], treeCount: 10, houses: 26, style: 'tower', far: 0x66758c, farH: 45, road: true },
    countryside: { name: 'Countryside Railway Route', icon: '🌾', desc: 'Rolling hills, farmhouses and spinning windmills.',
      stations: ['Meadowbrook', 'Willow Creek', 'Oakfield', 'Riverside'],
      ground: [0x67a843, 0x8cc152, 0xd2bd55], hill: 22, curve: 1.0, climb: 1.3, trees: ['round', 'pine'], treeCount: 30, houses: 4, style: 'farm', windmills: true, far: 0x7694b0, farH: 75 },
    desert: { name: 'Desert Railway Route', icon: '🏜️', desc: 'Golden dunes, cacti, rock mesas and shimmering heat.',
      stations: ['Jodhpur', 'Sand Wells', 'Camel Point', 'Jaisalmer Fort'],
      ground: [0xd9a862, 0xe6bd78, 0xc98c4e], hill: 16, curve: 0.8, climb: 0.8, trees: ['cactus', 'rock'], treeCount: 24, houses: 2, style: 'adobe', far: 0xb5764e, farH: 80 }
  };

  /* ---------- helpers ---------- */
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
  function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return (hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u) * (1 - v) + (hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u) * v;
  }
  function canvasTex(w, h, draw, repeat) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const tex = new T.CanvasTexture(c); tex.encoding = T.sRGBEncoding; tex.anisotropy = 4;
    if (repeat) tex.wrapS = tex.wrapT = T.RepeatWrapping;
    return tex;
  }
  const mat = (color, extra) => new T.MeshStandardMaterial(Object.assign({ color, roughness: 0.85, metalness: 0.05 }, extra || {}));
  function mesh(geo, material, x, y, z, parent, shadow) {
    const m = new T.Mesh(geo, material); m.position.set(x || 0, y || 0, z || 0);
    if (shadow) { m.castShadow = true; m.receiveShadow = true; }
    if (parent) parent.add(m);
    return m;
  }
  TS.util = { rng, smooth, canvasTex, mat, mesh };

  /* ---------- shared geometry and materials ---------- */
  const G = {
    box: new T.BoxGeometry(1, 1, 1),
    cyl: new T.CylinderGeometry(1, 1, 1, 10),
    cone: new T.ConeGeometry(1, 1, 8),
    sphere: new T.IcosahedronGeometry(1, 1),
    rock: new T.DodecahedronGeometry(1, 0),
    roof: new T.ConeGeometry(0.72, 1, 4).rotateY(Math.PI / 4)
  };
  const windowTex = (lit) => canvasTex(64, 128, (g) => {
    g.fillStyle = lit ? '#000' : '#cfd4da'; g.fillRect(0, 0, 64, 128);
    for (let y = 6; y < 124; y += 14) for (let x = 6; x < 60; x += 14) {
      const on = hash(x, y) > 0.4;
      g.fillStyle = lit ? (on ? '#ffd98a' : '#111') : '#35506b';
      g.fillRect(x, y, 9, 9);
    }
  });
  const M = {
    rail: mat(0x8d8f94, { metalness: 0.85, roughness: 0.35 }),
    sleeper: mat(0x6b5647), ballast: mat(0x77706a, { roughness: 1 }),
    trunk: mat(0x6b4a2f), leaf: mat(0x3f7d32), leaf2: mat(0x558f3a), pine: mat(0x275a34), palm: mat(0x3e8f3f),
    cactus: mat(0x3f7a45), rock: mat(0x8a7662, { flatShading: true }),
    wall: mat(0xffffff), roof: mat(0xa4473a, { flatShading: true }),
    tower: mat(0xffffff, { map: windowTex(false), emissiveMap: windowTex(true), emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.5, metalness: 0.2 }),
    window: mat(0x27394d, { emissive: 0xffc874, emissiveIntensity: 0, roughness: 0.3 }),
    pole: mat(0x565d66, { metalness: 0.6, roughness: 0.5 }), wire: mat(0x222222),
    platform: mat(0xb9b2a6), edge: mat(0xf2c200), canopy: mat(0x2f5f86, { metalness: 0.3 }),
    bridge: mat(0x8d3b2f, { metalness: 0.5, roughness: 0.6 }), pier: mat(0x9a948a),
    water: mat(0x2e6f93, { metalness: 0.6, roughness: 0.15, transparent: true, opacity: 0.92 }),
    skin: mat(0xb47c57), cloth: mat(0xffffff), white: mat(0xf4f4f4), black: mat(0x15161a), red: mat(0xc62828),
    road: mat(0x33363b, { roughness: 0.95 }), lamp: mat(0xfff3cf, { emissive: 0xffe2a0, emissiveIntensity: 0 }),
    cow: mat(0xe8dcc8), cowSpot: mat(0x5a3f2e), hazard: mat(0xff9800, { emissive: 0x552800 })
  };
  const groundUniforms = { uSnow: { value: 0 }, uWet: { value: 0 } };
  const groundMat = mat(0xffffff, { vertexColors: true, roughness: 1 });
  groundMat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, groundUniforms);
    s.fragmentShader = 'uniform float uSnow; uniform float uWet;\n' + s.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - uWet*0.35), vec3(0.82,0.86,0.92), uSnow);');
  };
  TS.M = M; TS.G = G;

  /* ---------- world (streamed in 100 m chunks along -Z) ---------- */
  const CHUNK = 100;
  const OFFSETS = [-420, -300, -210, -145, -100, -68, -44, -28, -16, -8, 0, 8, 16, 28, 44, 68, 100, 145, 210, 300, 420];

  class World {
    constructor(scene, mapKey, layout, quality) {
      this.scene = scene; this.key = mapKey; this.map = TS.MAPS[mapKey];
      this.layout = layout || { stations: [], bridges: [], limits: [], crossings: [] };
      this.quality = quality || 'high';
      this.chunks = new Map(); this.group = new T.Group(); scene.add(this.group);
      this.seed = Object.keys(TS.MAPS).indexOf(mapKey) * 1000 + 7;
      this.spinners = []; this.cars = []; this.people = [];
      this.birds = this.makeBirds(); this.group.add(this.birds);
      this.backdrop = this.makeBackdrop(); this.group.add(this.backdrop);
    }

    /* track centre line */
    x(s) { const c = this.map.curve; return c * (38 * Math.sin(s / 390) + 16 * Math.sin(s / 173 + 1.3) - 16 * Math.sin(1.3)); }
    y(s) { const c = this.map.climb; return c * (3 * Math.sin(s / 520) + 1.2 * Math.sin(s / 217)); }
    point(s, off, h, out) { return (out || new T.Vector3()).set(this.x(s) + (off || 0), this.y(s) + (h || 0), -s); }
    slope(s) { return (this.y(s + 2) - this.y(s - 2)) / 4; }
    yaw(s) { return -Math.atan((this.x(s + 1) - this.x(s - 1)) / 2); }
    heading(s) {
      const deg = (-this.yaw(s) * 180 / Math.PI + 360) % 360;
      return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8];
    }

    valley(s) {
      let d = 0;
      for (const b of this.layout.bridges) d = Math.max(d, 16 * smooth(b[0] - 45, b[0] + 15, s) * (1 - smooth(b[1] - 15, b[1] + 45, s)));
      return d;
    }
    groundY(s, off) {
      const a = Math.abs(off), m = this.map;
      let h = -0.1;
      const k = smooth(24, 100, a);
      if (k > 0 && m.hill) {
        const n = noise(s / 90 + this.seed, off / 80) * 0.75 + noise(s / 31, off / 27 + 9) * 0.25;
        let amp = m.hill;
        if (this.key === 'mountain') amp = off > 0 ? m.hill : -m.hill * 0.35;
        h += k * amp * (n - (this.key === 'mountain' ? 0.1 : 0.3)) * 1.4;
      }
      return this.y(s) + h - this.valley(s);
    }

    update(frontS) {
      const ahead = this.quality === 'low' ? 6 : this.quality === 'medium' ? 8 : 10;
      const lo = Math.floor((frontS - 400) / CHUNK), hi = Math.floor(frontS / CHUNK) + ahead;
      for (const [i, c] of this.chunks) if (i < lo || i > hi) { this.dropChunk(c); this.chunks.delete(i); }
      let built = 0;
      for (let i = lo; i <= hi; i++) if (!this.chunks.has(i)) {
        this.chunks.set(i, this.buildChunk(i));
        if (++built >= (this.chunks.size < 4 ? 99 : 2)) break;
      }
    }
    fill(frontS) { let n = -1; while (n !== this.chunks.size) { n = this.chunks.size; this.update(frontS); } }

    dropChunk(c) {
      this.group.remove(c.group);
      c.group.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
        if (o.userData.own) { o.geometry.dispose(); if (o.userData.ownMat) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }
      });
      this.spinners = this.spinners.filter((s) => s.chunk !== c.index);
      this.cars = this.cars.filter((s) => s.chunk !== c.index);
      this.people = this.people.filter((s) => s.chunk !== c.index);
    }
    dispose() {
      for (const c of this.chunks.values()) this.dropChunk(c);
      this.chunks.clear(); this.scene.remove(this.group);
    }

    /* a ribbon strip following the track between two cross-section points */
    ribbon(group, s0, s1, a, b, material, step, lift) {
      const pos = [], idx = [];
      let n = 0;
      for (let s = s0; s <= s1 + 0.01; s += step) {
        const x = this.x(s), y = this.y(s) + (lift || 0);
        pos.push(x + a[0], y + a[1], -s, x + b[0], y + b[1], -s); n++;
      }
      for (let i = 0; i < n - 1; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
      const m = mesh(geo, material, 0, 0, 0, group); m.receiveShadow = true; m.userData.own = true;
      return m;
    }

    instanced(group, geo, material, list, shadow) {
      if (!list.length) return null;
      const im = new T.InstancedMesh(geo, material, list.length), d = new T.Object3D(), col = new T.Color();
      list.forEach((it, i) => {
        d.position.set(it.p[0], it.p[1], it.p[2]); d.scale.set(it.s[0], it.s[1], it.s[2]);
        d.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0); d.updateMatrix(); im.setMatrixAt(i, d.matrix);
        if (it.c !== undefined) im.setColorAt(i, col.setHex(it.c));
      });
      im.castShadow = !!shadow && this.quality !== 'low'; im.receiveShadow = true; im.frustumCulled = false;
      group.add(im);
      return im;
    }

    buildChunk(index) {
      const g = new T.Group(); this.group.add(g);
      const s0 = index * CHUNK, s1 = s0 + CHUNK, rand = rng(this.seed + index * 7919);
      this.buildTerrain(g, s0, s1);
      this.buildTrack(g, s0, s1);
      this.buildScenery(g, s0, s1, rand, index);
      this.buildBridges(g, s0, s1);
      this.buildStations(g, s0, s1, rand, index);
      this.buildSigns(g, s0, s1);
      return { group: g, index };
    }

    buildTerrain(g, s0, s1) {
      const step = 10, rows = (s1 - s0) / step + 1, cols = OFFSETS.length;
      const pos = [], colr = [], idx = [], c = new T.Color(), tmp = new T.Color(), pal = this.map.ground;
      for (let r = 0; r < rows; r++) {
        const s = s0 + r * step;
        for (let i = 0; i < cols; i++) {
          const o = OFFSETS[i], h = this.groundY(s, o);
          pos.push(this.x(s) + o, h, -s);
          c.setHex(pal[0]).lerp(tmp.setHex(pal[1]), noise(s / 25, o / 18));
          const patch = noise(s / 60 + 40, o / 45);
          if (patch > 0.58 && Math.abs(o) > 12) c.lerp(tmp.setHex(pal[2]), (patch - 0.58) * 3);
          if (this.key === 'mountain') {
            const rel = h - this.y(s);
            if (rel > 24) c.lerp(tmp.setHex(0x7d776c), smooth(24, 34, rel));
            if (rel > 44) c.lerp(tmp.setHex(0xf2f5fa), smooth(44, 54, rel));
          }
          if (this.valley(s) > 4) c.lerp(tmp.setHex(0x8a7350), 0.6);
          colr.push(c.r, c.g, c.b);
        }
      }
      for (let r = 0; r < rows - 1; r++) for (let i = 0; i < cols - 1; i++) {
        const k = r * cols + i; idx.push(k, k + 1, k + cols, k + 1, k + cols + 1, k + cols);
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new T.Float32BufferAttribute(colr, 3));
      geo.setIndex(idx); geo.computeVertexNormals();
      const m = mesh(geo, groundMat, 0, 0, 0, g); m.receiveShadow = true; m.userData.own = true;
    }

    buildTrack(g, s0, s1) {
      const sleepers = [], poles = [], arms = [];
      for (const off of [0, 5.6]) {
        /* ballast bed */
        this.ribbon(g, s0, s1, [off - 2.2, -0.08], [off - 1.5, 0.14], M.ballast, 5);
        this.ribbon(g, s0, s1, [off - 1.5, 0.14], [off + 1.5, 0.14], M.ballast, 5);
        this.ribbon(g, s0, s1, [off + 1.5, 0.14], [off + 2.2, -0.08], M.ballast, 5);
        for (const r of [-0.84, 0.84]) {
          const x = off + r;
          this.ribbon(g, s0, s1, [x - 0.06, 0.32], [x + 0.06, 0.32], M.rail, 4);
          this.ribbon(g, s0, s1, [x - 0.06, 0.18], [x - 0.06, 0.32], M.rail, 4);
          this.ribbon(g, s0, s1, [x + 0.06, 0.32], [x + 0.06, 0.18], M.rail, 4);
        }
        for (let s = s0; s < s1; s += 1.25) sleepers.push({ p: [this.x(s) + off, this.y(s) + 0.17, -s], s: [2.6, 0.1, 0.34], ry: this.yaw(s) });
      }
      this.instanced(g, G.box, M.sleeper, sleepers);
      for (let s = s0; s < s1; s += 50) {
        const x = this.x(s), y = this.y(s);
        poles.push({ p: [x + 8.6, y + 3.6, -s], s: [0.12, 7.6, 0.12] });
        arms.push({ p: [x + 4.1, y + 6.6, -s], s: [9.2, 0.09, 0.09] });
      }
      this.instanced(g, G.cyl, M.pole, poles, true);
      this.instanced(g, G.box, M.pole, arms);
      for (const off of [0, 5.6]) this.ribbon(g, s0, s1, [off - 0.02, 6.5], [off + 0.02, 6.5], M.wire, 10);
    }

    nearStation(s, pad) { return this.layout.stations.some((st) => s > st.from - (pad || 30) && s < st.to + (pad || 30)); }

    buildScenery(g, s0, s1, rand, index) {
      const m = this.map, L = {};
      const push = (k, o) => (L[k] = L[k] || []).push(o);
      const dense = this.quality === 'low' ? 0.45 : this.quality === 'medium' ? 0.7 : 1;
      const place = (minOff) => {
        const s = s0 + rand() * CHUNK;
        let side = rand() < 0.5 ? -1 : 1;
        let off = side * (minOff + Math.pow(rand(), 1.6) * 130);
        if (side > 0) off += 6;
        return { s, off, x: this.x(s) + off, y: this.groundY(s, off), z: -s };
      };
      const blocked = (p) => (this.valley(p.s) > 1) || (this.nearStation(p.s) && Math.abs(p.off) < 48) ||
        (m.road && p.off > 14 && p.off < 27) || this.layout.crossings.some((c) => Math.abs(c - p.s) < 9);

      for (let i = 0; i < m.treeCount * dense; i++) {
        const p = place(m.style === 'tower' ? 13 : 12);
        if (blocked(p)) continue;
        const type = m.trees[Math.floor(rand() * m.trees.length)], k = 0.7 + rand() * 0.8;
        if (type === 'pine') {
          push('trunk', { p: [p.x, p.y + 1.2 * k, p.z], s: [0.25 * k, 2.4 * k, 0.25 * k] });
          push('pine', { p: [p.x, p.y + 3.6 * k, p.z], s: [2.1 * k, 4.2 * k, 2.1 * k] });
          push('pine', { p: [p.x, p.y + 5.6 * k, p.z], s: [1.5 * k, 3.4 * k, 1.5 * k] });
        } else if (type === 'round') {
          push('trunk', { p: [p.x, p.y + 1.4 * k, p.z], s: [0.3 * k, 2.8 * k, 0.3 * k] });
          push(rand() < 0.5 ? 'leaf' : 'leaf2', { p: [p.x, p.y + 3.8 * k, p.z], s: [2.2 * k, 1.9 * k, 2.2 * k], ry: rand() * 6 });
          push('leaf', { p: [p.x + 0.9 * k, p.y + 3.1 * k, p.z + 0.5], s: [1.4 * k, 1.2 * k, 1.4 * k] });
        } else if (type === 'palm') {
          push('trunk', { p: [p.x, p.y + 3 * k, p.z], s: [0.22 * k, 6 * k, 0.22 * k], rz: (rand() - 0.5) * 0.12 });
          for (let f = 0; f < 6; f++) {
            const a = f / 6 * Math.PI * 2;
            push('palm', { p: [p.x + Math.cos(a) * 1.3 * k, p.y + 5.9 * k, p.z + Math.sin(a) * 1.3 * k], s: [1.7 * k, 0.14 * k, 0.45 * k], ry: -a, rz: -0.35 });
          }
        } else if (type === 'cactus') {
          push('cactus', { p: [p.x, p.y + 1.8 * k, p.z], s: [0.45 * k, 3.6 * k, 0.45 * k] });
          push('cactus', { p: [p.x + 0.8 * k, p.y + 2.2 * k, p.z], s: [0.25 * k, 1.5 * k, 0.25 * k] });
          push('cactus', { p: [p.x + 0.45 * k, p.y + 1.55 * k, p.z], s: [0.25 * k, 0.9 * k, 0.25 * k], rz: 1.57 });
        } else {
          const big = rand() < 0.12 ? 5 : 1;
          push('rock', { p: [p.x + (big > 1 ? Math.sign(p.off) * 30 : 0), p.y + 0.4 * k * big, p.z], s: [1.4 * k * big, k * big, 1.2 * k * big], ry: rand() * 6 });
        }
      }

      for (let i = 0; i < m.houses * dense; i++) {
        const p = place(m.style === 'tower' ? 20 : 22);
        if (blocked(p)) continue;
        if (m.style === 'tower') {
          const w = 7 + rand() * 9, h = 10 + Math.pow(rand(), 2) * 48 * (Math.abs(p.off) > 40 ? 1 : 0.5);
          push('tower', { p: [p.x + Math.sign(p.off) * 5, p.y + h / 2, p.z], s: [w, h, w], c: [0xffffff, 0xb8c7d9, 0xd9c7ae, 0x9fb4c0][Math.floor(rand() * 4)] });
        } else {
          const w = 4 + rand() * 4, h = 2.8 + rand() * 1.8, ry = rand() * 0.6 - 0.3;
          const cols = { indian: [0xf6c28b, 0x9fd3c7, 0xf4a6a6, 0xfff1c9], chalet: [0xc9a27a, 0xe8ddc8], farm: [0xf4efe2, 0xc7503f, 0xe9d9a8], adobe: [0xd99b64, 0xc98552, 0xe7b884] }[m.style];
          push('wall', { p: [p.x, p.y + h / 2, p.z], s: [w, h, w * 0.85], ry, c: cols[Math.floor(rand() * cols.length)] });
          if (m.style === 'adobe') push('wall', { p: [p.x, p.y + h + 0.2, p.z], s: [w * 1.06, 0.4, w * 0.92], ry, c: 0xb8744a });
          else push('roof', { p: [p.x, p.y + h + 1, p.z], s: [w * 1.05, 2.1, w * 0.92], ry });
          push('window', { p: [p.x - Math.sign(p.off) * w * 0.51, p.y + h * 0.55, p.z], s: [0.08, 0.9, 1.1], ry });
          push('window', { p: [p.x, p.y + h * 0.55, p.z + w * 0.44], s: [1.1, 0.9, 0.08], ry });
        }
      }

      /* landmarks */
      if (m.style === 'indian' && index % 5 === 2 && !this.nearStation(s0 + 50, 80) && !this.valley(s0 + 50)) {
        const s = s0 + 50, off = -48, x = this.x(s) + off, y = this.groundY(s, off);
        push('wall', { p: [x, y + 2, -s], s: [11, 4, 11], c: 0xf2e2c4 });
        for (let t = 0; t < 4; t++) push('wall', { p: [x, y + 5 + t * 2.1, -s], s: [7.5 - t * 1.7, 2, 7.5 - t * 1.7], c: t % 2 ? 0xe8833a : 0xf6d9a8 });
        push('dome', { p: [x, y + 13.6, -s], s: [1.3, 1.8, 1.3], c: 0xffb300 });
      }
      if (m.windmills && index % 3 === 1) this.windmill(g, s0 + 40, index % 2 ? 55 : -55, index);
      if (m.style === 'adobe' && index % 7 === 3) for (let i = 0; i < 5; i++) {
        const s = s0 + 20 + i * 9, off = -36 - i % 2 * 4, x = this.x(s) + off, y = this.groundY(s, off);
        push('camel', { p: [x, y + 2, -s], s: [0.8, 0.9, 2.1] });
        push('camel', { p: [x, y + 2.9, -s], s: [0.45, 0.6, 0.6] });
        push('camel', { p: [x, y + 3, -s - 1.5], s: [0.3, 1.5, 0.3], rx: -0.5 });
        for (const dz of [-0.8, 0.8]) for (const dx of [-0.25, 0.25]) push('camel', { p: [x + dx, y + 0.8, -s + dz], s: [0.14, 1.6, 0.14] });
      }

      this.instanced(g, G.cyl, M.trunk, L.trunk || [], true);
      this.instanced(g, G.cone, M.pine, L.pine || [], true);
      this.instanced(g, G.sphere, M.leaf, L.leaf || [], true);
      this.instanced(g, G.sphere, M.leaf2, L.leaf2 || [], true);
      this.instanced(g, G.box, M.palm, L.palm || [], true);
      this.instanced(g, G.cyl, M.cactus, L.cactus || [], true);
      this.instanced(g, G.rock, M.rock, L.rock || [], true);
      this.instanced(g, G.box, M.tower, L.tower || [], true);
      this.instanced(g, G.box, M.wall, L.wall || [], true);
      this.instanced(g, G.roof, M.roof, L.roof || [], true);
      this.instanced(g, G.box, M.window, L.window || []);
      this.instanced(g, G.cone, M.wall, L.dome || [], true);
      this.instanced(g, G.box, M.trunk, L.camel || [], true);

      /* road with moving traffic */
      if (m.road && !this.valley(s0 + 50)) {
        this.ribbon(g, s0, s1, [15, 0.02], [26, 0.02], M.road, 5);
        this.ribbon(g, s0, s1, [20.4, 0.05], [20.6, 0.05], M.edge, 5);
        for (let i = 0; i < 2; i++) {
          const car = new T.Group(), color = [0xd32f2f, 0x1976d2, 0xfbc02d, 0xeeeeee][Math.floor(rand() * 4)];
          const body = mesh(G.box, mat(color, { metalness: 0.5, roughness: 0.35 }), 0, 0.7, 0, car, true); body.scale.set(2, 0.8, 4.2);
          const top = mesh(G.box, M.window, 0, 1.35, 0.2, car); top.scale.set(1.8, 0.6, 2);
          g.add(car);
          this.cars.push({ obj: car, chunk: index, s: s0 + rand() * CHUNK, off: i ? 23 : 18, v: (i ? -1 : 1) * (9 + rand() * 8), s0, s1 });
        }
      }
      /* level crossings */
      for (const c of this.layout.crossings) if (c >= s0 && c < s1) {
        this.ribbon(g, c - 4, c + 4, [-22, 0.25], [-2.4, 0.25], M.road, 4);
        this.ribbon(g, c - 4, c + 4, [-2.4, 0.3], [-0.95, 0.3], M.road, 4);
        this.ribbon(g, c - 4, c + 4, [-0.7, 0.3], [0.7, 0.3], M.road, 4);
        this.ribbon(g, c - 4, c + 4, [8, 0.25], [22, 0.25], M.road, 4);
        for (const d of [-5, 5]) {
          const p = this.point(c + d, -3.8, 0);
          const post = mesh(G.cyl, M.white, p.x, p.y + 1, p.z, g, true); post.scale.set(0.12, 2, 0.12);
          for (let i = 0; i < 6; i++) { const b = mesh(G.box, i % 2 ? M.white : M.red, p.x - 0.4 - i * 0.7, p.y + 1.6 + i * 0.55, p.z, g); b.scale.set(0.75, 0.16, 0.16); b.rotation.z = -0.66; }
        }
      }
    }

    windmill(g, s, off, index) {
      const p = new T.Vector3(this.x(s) + off, this.groundY(s, off), -s);
      const tower = mesh(G.cyl, M.white, p.x, p.y + 9, p.z, g, true); tower.scale.set(0.55, 18, 0.55);
      const rotor = new T.Group(); rotor.position.set(p.x, p.y + 18, p.z + 0.9); g.add(rotor);
      for (let i = 0; i < 3; i++) {
        const arm = new T.Group(); arm.rotation.z = i * Math.PI * 2 / 3; rotor.add(arm);
        const blade = mesh(G.box, M.white, 0, 4.2, 0, arm, true); blade.scale.set(0.7, 8.4, 0.12);
      }
      this.spinners.push({ obj: rotor, speed: 1.1, chunk: index });
    }

    buildBridges(g, s0, s1) {
      for (const b of this.layout.bridges) {
        const a = Math.max(s0, b[0] - 40), z = Math.min(s1, b[1] + 40);
        if (a >= z) continue;
        const water = [], iron = [], piers = [];
        for (let s = Math.ceil(a / 10) * 10; s < z; s += 10) {
          water.push({ p: [this.x(s + 5), this.y((b[0] + b[1]) / 2) - 11, -s - 5], s: [500, 0.2, 10.4] });
          const x = this.x(s + 5), y = this.y(s + 5), ry = this.yaw(s + 5);
          for (const off of [-2.6, 8.2]) {
            iron.push({ p: [x + off, y - 0.35, -s - 5], s: [0.35, 0.9, 10.2], ry });
            iron.push({ p: [x + off, y + 3.9, -s - 5], s: [0.25, 0.25, 10.2], ry });
            iron.push({ p: [this.x(s) + off, this.y(s) + 2, -s], s: [0.25, 4, 0.25] });
            iron.push({ p: [x + off, y + 2, -s - 5], s: [0.18, 0.18, 10.6], rx: (s / 10) % 2 ? 0.38 : -0.38, ry });
          }
          iron.push({ p: [x + 2.8, y - 0.35, -s - 5], s: [11.2, 0.3, 10.1], ry });
          if (s % 30 === 0) piers.push({ p: [this.x(s) + 2.8, this.y(s) - 9, -s], s: [9, 17, 2] });
        }
        this.instanced(g, G.box, M.water, water);
        this.instanced(g, G.box, M.bridge, iron, true);
        this.instanced(g, G.box, M.pier, piers, true);
      }
    }

    textBoard(text, sub, w, h, bg, fg) {
      const tex = canvasTex(512, Math.round(512 * h / w), (c, cw, ch) => {
        c.fillStyle = bg; c.fillRect(0, 0, cw, ch);
        c.strokeStyle = fg; c.lineWidth = 10; c.strokeRect(8, 8, cw - 16, ch - 16);
        c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle';
        let size = ch * (sub ? 0.4 : 0.6);
        do { c.font = 'bold ' + size + 'px Arial'; size -= 4; } while (c.measureText(text).width > cw - 40);
        c.fillText(text, cw / 2, sub ? ch * 0.38 : ch / 2);
        if (sub) { c.font = 'bold ' + ch * 0.2 + 'px Arial'; c.fillText(sub, cw / 2, ch * 0.74); }
      });
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tex, side: T.DoubleSide }));
      m.userData.own = true; m.userData.ownMat = true;
      return m;
    }

    buildStations(g, s0, s1, rand, index) {
      for (const st of this.layout.stations) {
        const a = Math.max(s0, st.from), z = Math.min(s1, st.to);
        if (a < z) {
          this.ribbon(g, a, z, [-9.5, 1.05], [-2.05, 1.05], M.platform, 2.5);
          this.ribbon(g, a, z, [-2.05, 1.05], [-2.05, 0], M.platform, 2.5);
          this.ribbon(g, a, z, [-9.5, 0], [-9.5, 1.05], M.platform, 2.5);
          this.ribbon(g, a, z, [-2.6, 1.07], [-2.2, 1.07], M.edge, 2.5);
          this.ribbon(g, a, z, [-8.6, 4.55], [-3, 4.25], new T.MeshStandardMaterial({ color: 0x2f5f86, side: T.DoubleSide, metalness: 0.3 }), 5).userData.ownMat = true;
          const posts = [], benches = [], lamps = [], bodies = [], heads = [];
          for (let s = Math.ceil(a / 10) * 10; s < z; s += 10) {
            const x = this.x(s), y = this.y(s);
            posts.push({ p: [x - 6, y + 2.7, -s], s: [0.13, 3.4, 0.13] });
            benches.push({ p: [x - 7.6, y + 1.55, -s - 4], s: [0.6, 0.12, 2.4], ry: this.yaw(s) });
            benches.push({ p: [x - 7.9, y + 1.95, -s - 4], s: [0.12, 0.6, 2.4], ry: this.yaw(s) });
            lamps.push({ p: [x - 4.6, y + 4.2, -s - 5], s: [0.5, 0.12, 1.4] });
          }
          const count = Math.floor((z - a) * 0.28);
          for (let i = 0; i < count; i++) {
            const s = a + rand() * (z - a), off = -(3 + rand() * 4.5);
            const col = [0xd84343, 0x2e7dd1, 0xf2b134, 0x4caf7a, 0x8e5bd0, 0xf0f0f0, 0x333a55][Math.floor(rand() * 7)];
            const p = [this.x(s) + off, this.y(s) + 1.75, -s];
            bodies.push({ p, s: [0.26, 1.0, 0.2], c: col, off, ss: s });
            heads.push({ p: [p[0], p[1] + 0.7, p[2]], s: [0.2, 0.22, 0.2] });
          }
          this.instanced(g, G.cyl, M.pole, posts, true);
          this.instanced(g, G.box, M.trunk, benches, true);
          this.instanced(g, G.box, M.lamp, lamps);
          const b = this.instanced(g, G.cyl, M.cloth, bodies, true);
          const h = this.instanced(g, G.sphere, M.skin, heads);
          if (b) this.people.push({ chunk: index, station: st, b, h, list: bodies, board: 0 });
          for (let s = Math.ceil((a - st.from - 20) / 60) * 60 + st.from + 20; s < z; s += 60) {
            const board = this.textBoard(st.name.toUpperCase(), 'PLATFORM 1', 6, 1.8, '#ffd400', '#111111');
            board.position.copy(this.point(s, -6.2, 3.3)); g.add(board);
          }
        }
        if (st.mark >= s0 && st.mark < s1) {
          const p = this.point(st.mark, 2.6, 0);
          const post = mesh(G.cyl, M.pole, p.x, p.y + 1.2, p.z, g); post.scale.set(0.09, 2.4, 0.09);
          const stop = this.textBoard('STOP', null, 1.3, 0.8, '#c62828', '#ffffff'); stop.position.set(p.x, p.y + 2.6, p.z); g.add(stop);
          /* station building */
          const bs = st.mark - 60, q = this.point(bs, -17, 0);
          const hall = mesh(G.box, mat(0xe7d3b0), q.x, q.y + 4, q.z, g, true); hall.scale.set(10, 8, 34); hall.userData.ownMat = false;
          const roof = mesh(G.box, M.roof, q.x, q.y + 8.4, q.z, g, true); roof.scale.set(11.5, 0.8, 36);
          const tower = mesh(G.box, mat(0xd9b98a), q.x, q.y + 10, q.z, g, true); tower.scale.set(5, 6, 5);
          const cap = mesh(G.roof, M.roof, q.x, q.y + 14.4, q.z, g, true); cap.scale.set(6, 3, 6);
          const clock = mesh(new T.CircleGeometry(1.3, 24), M.white, q.x + 2.53, q.y + 11, q.z, g); clock.rotation.y = Math.PI / 2; clock.userData.own = true;
          for (const [hh, rot] of [[0.7, 1], [1.05, -0.6]]) { const hand = mesh(G.box, M.black, q.x + 2.57, q.y + 11 + Math.cos(rot) * hh / 2, q.z + Math.sin(rot) * hh / 2, g); hand.scale.set(0.04, hh, 0.09); hand.rotation.x = rot; }
          for (let i = -14; i <= 14; i += 4) { const w = mesh(G.box, M.window, q.x + 5.03, q.y + 3.4, q.z + i, g); w.scale.set(0.1, 2.4, 1.8); }
          const name = this.textBoard(st.name, null, 16, 2.4, '#0b3d6e', '#ffffff');
          name.position.set(q.x + 5.2, q.y + 6.5, q.z); name.rotation.y = Math.PI / 2; g.add(name);
        }
      }
    }

    buildSigns(g, s0, s1) {
      for (const l of this.layout.limits) if (l.s >= s0 && l.s < s1) {
        const p = this.point(l.s, -3.9, 0);
        const post = mesh(G.cyl, M.pole, p.x, p.y + 1.3, p.z, g); post.scale.set(0.07, 2.6, 0.07);
        const b = this.textBoard(String(l.limit), 'KM/H', 1.3, 1.3, '#ffffff', '#c62828'); b.position.set(p.x, p.y + 3, p.z); g.add(b);
      }
    }

    makeBirds() {
      const g = new T.Group(), wing = new T.BufferGeometry();
      wing.setAttribute('position', new T.Float32BufferAttribute([0, 0, -0.25, 1.1, 0, 0, 0, 0, 0.25], 3)); wing.computeVertexNormals();
      const m = new T.MeshBasicMaterial({ color: 0x1c1f24, side: T.DoubleSide });
      for (let i = 0; i < 11; i++) {
        const b = new T.Group(), l = new T.Mesh(wing, m), r = new T.Mesh(wing, m); r.scale.x = -1; b.add(l, r);
        b.position.set((i % 2 ? 1 : -1) * Math.ceil(i / 2) * 2.2, Math.sin(i) * 0.8, Math.ceil(i / 2) * 2); g.add(b);
      }
      return g;
    }

    makeBackdrop() {
      const g = new T.Group(), r = rng(this.seed + 5), m = this.map;
      this.farMat = new T.MeshBasicMaterial({ color: m.far, fog: false });
      this.capMat = new T.MeshBasicMaterial({ color: 0xffffff, fog: false });
      for (let i = 0; i < 44; i++) {
        const a = i / 44 * Math.PI * 2 + r() * 0.1, d = 1250 + r() * 150, h = m.farH * (0.45 + r());
        const w = this.key === 'city' ? 40 + r() * 40 : h * (this.key === 'desert' ? 2.4 : 1.7) + 60;
        const geo = this.key === 'city' ? G.box : this.key === 'desert' && i % 2 ? G.cyl : G.cone;
        const p = mesh(geo, this.farMat, Math.cos(a) * d, h / 2 - 25, Math.sin(a) * d, g);
        if (this.key === 'city') p.scale.set(w, h * 2, w); else if (geo === G.cyl) p.scale.set(w * 0.3, h * 0.7, w * 0.3); else p.scale.set(w, h, w);
        if (this.key === 'mountain' && h > m.farH * 0.8) {
          const c = mesh(G.cone, this.capMat, p.position.x * 0.997, h - 25 - h * 0.15, p.position.z * 0.997, g);
          c.scale.set(w * 0.31, h * 0.31, w * 0.31);
        }
      }
      return g;
    }

    animate(dt, time, camera, trainS, boarding) {
      this.backdrop.position.set(camera.position.x, this.y(trainS) - 5, camera.position.z);
      for (const s of this.spinners) s.obj.rotation.z += s.speed * dt;
      for (const c of this.cars) {
        c.s += c.v * dt;
        if (c.s > c.s1) c.s = c.s0; if (c.s < c.s0) c.s = c.s1;
        this.point(c.s, c.off, 0.02, c.obj.position); c.obj.rotation.y = this.yaw(c.s);
      }
      /* flock of birds circles ahead of the train */
      const a = time * 0.09;
      this.birds.position.set(this.x(trainS) + Math.cos(a) * 80, this.y(trainS) + 34 + Math.sin(time * 0.3) * 4, -trainS - 90 + Math.sin(a) * 80);
      this.birds.rotation.y = -a;
      this.birds.children.forEach((b, i) => { const f = Math.sin(time * 7 + i) * 0.55; b.children[0].rotation.z = f; b.children[1].rotation.z = -f; });
      /* passengers walk to the doors while the train is boarding */
      if (boarding) {
        const d = new T.Object3D();
        for (const p of this.people) if (p.station === boarding && p.board < 1) {
          p.board = Math.min(1, p.board + dt / 6);
          p.list.forEach((it, i) => {
            const x = this.x(it.ss) + it.off + (-2.2 - it.off) * p.board, gone = p.board > 0.96 ? 0 : 1;
            d.position.set(x, it.p[1] + Math.abs(Math.sin(time * 8 + i)) * 0.07, it.p[2]);
            d.scale.set(it.s[0] * gone, it.s[1] * gone, it.s[2] * gone); d.updateMatrix(); p.b.setMatrixAt(i, d.matrix);
            d.position.y += 0.7; d.scale.set(0.2 * gone, 0.22 * gone, 0.2 * gone); d.updateMatrix(); p.h.setMatrixAt(i, d.matrix);
          });
          p.b.instanceMatrix.needsUpdate = p.h.instanceMatrix.needsUpdate = true;
        }
      }
    }

    /* ---------- signals and obstacles ---------- */
    makeSignal(s) {
      const g = new T.Group(); g.position.copy(this.point(s, -3.3, 0));
      const post = mesh(G.cyl, M.pole, 0, 2.6, 0, g, true); post.scale.set(0.13, 5.2, 0.13);
      const head = mesh(G.box, M.black, 0, 5.8, 0, g, true); head.scale.set(0.75, 2, 0.5);
      const lamps = {};
      [['red', 0xff2020, 6.45], ['yellow', 0xffc400, 5.8], ['green', 0x20ff66, 5.15]].forEach(([k, c, y]) => {
        const lm = new T.MeshBasicMaterial({ color: c });
        const l = mesh(G.sphere, lm, 0, y, 0.27, g); l.scale.set(0.24, 0.24, 0.12);
        const halo = new T.Sprite(new T.SpriteMaterial({ map: TS.glowTex, color: c, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
        halo.position.set(0, y, 0.45); halo.scale.set(2.4, 2.4, 1); g.add(halo);
        lamps[k] = { l, halo, on: new T.Color(c), lm };
      });
      this.group.add(g);
      let current;
      return {
        obj: g,
        set(aspect) {
          if (aspect === current) return; current = aspect;
          for (const k in lamps) { const on = k === aspect; lamps[k].halo.visible = on; lamps[k].lm.color.copy(lamps[k].on).multiplyScalar(on ? 1 : 0.08); }
        }
      };
    }

    makeObstacle(type, s) {
      const g = new T.Group(); g.position.copy(this.point(s, 0, 0.32)); g.rotation.y = this.yaw(s);
      const box = (m, x, y, z, sx, sy, sz, parent) => { const b = mesh(G.box, m, x, y, z, parent || g, true); b.scale.set(sx, sy, sz); return b; };
      if (type === 'cow') {
        for (const [x, z] of [[-0.5, 0.8], [1.0, -1.1]]) {
          const c = new T.Group(); c.position.set(x, 0, z); g.add(c);
          box(M.cow, 0, 1.15, 0, 2.1, 1, 0.85, c); box(M.cowSpot, 0.2, 1.3, 0, 0.7, 0.75, 0.88, c);
          box(M.cow, -1.25, 1.65, 0, 0.6, 0.65, 0.55, c); box(M.black, -1.4, 2.05, 0, 0.1, 0.22, 0.8, c);
          for (const lx of [-0.75, 0.75]) for (const lz of [-0.28, 0.28]) box(M.cowSpot, lx, 0.35, lz, 0.2, 0.7, 0.2, c);
        }
      } else if (type === 'car') {
        const m = mat(0xc62828, { metalness: 0.5, roughness: 0.35 });
        box(m, 0, 0.75, 0, 4.2, 0.8, 1.9); box(M.window, -0.2, 1.45, 0, 2.2, 0.65, 1.75);
        for (const x of [-1.4, 1.4]) for (const z of [-0.95, 0.95]) { const w = mesh(G.cyl, M.black, x, 0.4, z, g, true); w.scale.set(0.42, 0.28, 0.42); w.rotation.x = Math.PI / 2; }
      } else {
        const r = rng(42);
        for (let i = 0; i < 9; i++) { const k = 0.4 + r() * 0.7, o = mesh(G.rock, M.rock, (r() - 0.5) * 3, k * 0.6, (r() - 0.5) * 3, g, true); o.scale.set(k, k, k); }
        const log = mesh(G.cyl, M.trunk, 0.5, 1.1, 1.4, g, true); log.scale.set(0.35, 5, 0.35); log.rotation.z = 1.45;
      }
      for (const x of [-2.6, 2.6]) { box(M.pole, x, 0.4, 3, 0.08, 0.8, 0.08); box(M.hazard, x, 1, 3, 0.45, 0.45, 0.1).rotation.z = Math.PI / 4; }
      this.group.add(g);
      return g;
    }
  }
  TS.World = World;

  /* ---------- sky, lights, clouds, weather, day/night ---------- */
  TS.glowTex = canvasTex(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 1, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  });

  /* keyframes by hour: top, horizon, sun colour, sun intensity, ambient */
  const KEYS = [
    [0, 0x030817, 0x101b33, 0x8fa8ff, 0.22, 0.28], [5, 0x0b1636, 0x2a2b4d, 0x8fa8ff, 0.2, 0.3],
    [6.5, 0x41639b, 0xf3a277, 0xffb070, 0.8, 0.55], [9, 0x3f86d6, 0xbfdcf2, 0xfff1da, 1.6, 0.85],
    [12, 0x2f78d2, 0xc4e2f7, 0xffffff, 1.8, 0.95], [16, 0x3a7fca, 0xcfe0ee, 0xfff0d2, 1.6, 0.85],
    [18.2, 0x3c4a86, 0xff8f52, 0xff8a3c, 1.0, 0.55], [19.5, 0x111c42, 0x4a3560, 0x8fa8ff, 0.25, 0.35],
    [24, 0x030817, 0x101b33, 0x8fa8ff, 0.22, 0.28]
  ];

  class Sky {
    constructor(scene, renderer) {
      this.scene = scene; this.renderer = renderer;
      this.hour = 10; this.mode = 'day'; this.weatherMode = 'dynamic'; this.weather = 'clear'; this.timer = 40;
      this.rain = 0; this.snow = 0; this.cloud = 0.2; this.mist = 0; this.dark = 0; this.viewFar = 850;
      scene.fog = new T.Fog(0xbfdcf2, 120, 850);
      this.uniforms = { top: { value: new T.Color() }, horizon: { value: new T.Color() }, sunDir: { value: new T.Vector3(0, 1, 0) }, sunCol: { value: new T.Color() }, stars: { value: 0 }, glow: { value: 1 } };
      this.dome = new T.Mesh(new T.SphereGeometry(1600, 32, 16), new T.ShaderMaterial({
        uniforms: this.uniforms, side: T.BackSide, depthWrite: false, fog: false,
        vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: 'uniform vec3 top, horizon, sunDir, sunCol; uniform float stars, glow; varying vec3 vDir;' +
          'float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }' +
          'void main(){ vec3 d = normalize(vDir); float t = pow(clamp(d.y,0.0,1.0),0.55); vec3 c = mix(horizon, top, t);' +
          'float s = max(dot(d, sunDir),0.0); c += sunCol*(smoothstep(0.9993,0.9996,s) + pow(s,60.0)*0.35)*glow;' +
          'vec3 cell = floor(d*260.0); float st = step(0.9975, h(cell)); c += vec3(st*stars*clamp(d.y*3.0,0.0,1.0));' +
          'gl_FragColor = vec4(c,1.0); }'
      }));
      this.dome.renderOrder = -10; scene.add(this.dome);

      this.hemi = new T.HemisphereLight(0xcfe6ff, 0x6b5a45, 0.9); scene.add(this.hemi);
      this.sun = new T.DirectionalLight(0xffffff, 1.6);
      this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048);
      const c = this.sun.shadow.camera; c.left = c.bottom = -70; c.right = c.top = 70; c.near = 10; c.far = 400;
      this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.05;
      scene.add(this.sun, this.sun.target);

      /* clouds */
      const cloudTex = canvasTex(256, 128, (g) => {
        const r = rng(3);
        for (let i = 0; i < 38; i++) {
          const x = 50 + r() * 156, y = 48 + r() * 34, rad = 18 + r() * 26;
          const gr = g.createRadialGradient(x, y, 1, x, y, rad);
          gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
        }
      });
      this.cloudMat = new T.SpriteMaterial({ map: cloudTex, transparent: true, depthWrite: false, fog: false });
      this.clouds = new T.Group(); scene.add(this.clouds);
      const r = rng(11);
      for (let i = 0; i < 70; i++) {
        const s = new T.Sprite(this.cloudMat), a = r() * Math.PI * 2, d = 250 + r() * 800;
        s.position.set(Math.cos(a) * d, 150 + r() * 160, Math.sin(a) * d);
        const w = 130 + r() * 220; s.scale.set(w, w * 0.45, 1); this.clouds.add(s);
      }

      /* rain streaks and snow flakes around the camera */
      const RN = 2600, rp = new Float32Array(RN * 6);
      for (let i = 0; i < RN; i++) {
        const x = (r() - 0.5) * 70, y = r() * 35, z = (r() - 0.5) * 70;
        rp.set([x, y, z, x + 0.06, y + 0.85, z], i * 6);
      }
      this.rainGeo = new T.BufferGeometry(); this.rainGeo.setAttribute('position', new T.BufferAttribute(rp, 3));
      this.rainObj = new T.LineSegments(this.rainGeo, new T.LineBasicMaterial({ color: 0xaac4e8, transparent: true, opacity: 0.5 }));
      this.rainObj.frustumCulled = false; scene.add(this.rainObj);
      const SN = 3000, sp = new Float32Array(SN * 3);
      for (let i = 0; i < SN; i++) sp.set([(r() - 0.5) * 80, r() * 35, (r() - 0.5) * 80], i * 3);
      this.snowGeo = new T.BufferGeometry(); this.snowGeo.setAttribute('position', new T.BufferAttribute(sp, 3));
      this.snowObj = new T.Points(this.snowGeo, new T.PointsMaterial({ color: 0xffffff, size: 0.2, map: TS.glowTex, transparent: true, depthWrite: false }));
      this.snowObj.frustumCulled = false; scene.add(this.snowObj);
    }

    configure(time, weather) {
      this.mode = time; this.weatherMode = weather;
      this.hour = { day: 11, sunset: 18.1, night: 22.5, cycle: 8 }[time];
      this.weather = weather === 'dynamic' ? 'clear' : weather; this.timer = 30;
      const w = this.targets(); this.rain = w.rain; this.snow = w.snow; this.cloud = w.cloud; this.mist = w.mist;
    }
    targets() {
      return { clear: { rain: 0, snow: 0, cloud: 0.15, mist: 0 }, cloudy: { rain: 0, snow: 0, cloud: 0.8, mist: 0.15 },
        rain: { rain: 1, snow: 0, cloud: 1, mist: 0.35 }, snow: { rain: 0, snow: 1, cloud: 0.9, mist: 0.45 },
        fog: { rain: 0, snow: 0, cloud: 0.6, mist: 1 } }[this.weather];
    }
    label() {
      const h = Math.floor(this.hour), m = Math.floor((this.hour % 1) * 60);
      const icon = { clear: this.dark > 0.6 ? '🌙' : '☀️', cloudy: '☁️', rain: '🌧️', snow: '❄️', fog: '🌫️' }[this.weather];
      return icon + ' ' + String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
    }

    update(dt, camera, focus, mapKey) {
      if (this.mode === 'cycle') this.hour = (this.hour + dt / 14) % 24;
      if (this.weatherMode === 'dynamic') {
        this.timer -= dt;
        if (this.timer <= 0) {
          this.timer = 35 + Math.random() * 25;
          const pool = { indian: ['clear', 'cloudy', 'rain', 'clear'], mountain: ['clear', 'snow', 'fog', 'cloudy'], city: ['clear', 'rain', 'cloudy', 'fog'], countryside: ['clear', 'cloudy', 'rain', 'fog'], desert: ['clear', 'clear', 'cloudy'] }[mapKey].filter((w) => w !== this.weather);
          this.weather = pool[Math.floor(Math.random() * pool.length)] || 'clear';
        }
      }
      const tg = this.targets(), k = Math.min(1, dt * 0.35);
      for (const p of ['rain', 'snow', 'cloud', 'mist']) this[p] += (tg[p] - this[p]) * k;

      let i = 0; while (i < KEYS.length - 2 && this.hour >= KEYS[i + 1][0]) i++;
      const a = KEYS[i], b = KEYS[i + 1], f = (this.hour - a[0]) / (b[0] - a[0]);
      const top = new T.Color(a[1]).lerp(new T.Color(b[1]), f), hor = new T.Color(a[2]).lerp(new T.Color(b[2]), f);
      const sunCol = new T.Color(a[3]).lerp(new T.Color(b[3]), f);
      const sunI = a[4] + (b[4] - a[4]) * f, amb = a[5] + (b[5] - a[5]) * f;
      this.dark = 1 - smooth(0.3, 1.2, sunI);

      const lum = 0.2 + amb * 0.55, grey = new T.Color(0x8a96a6).multiplyScalar(lum);
      const over = Math.max(this.cloud - 0.15, 0) * 0.95;
      top.lerp(grey, over); hor.lerp(grey.clone().multiplyScalar(1.25), over);
      this.uniforms.top.value.copy(top).convertLinearToSRGB();
      this.uniforms.horizon.value.copy(hor).convertLinearToSRGB();
      this.uniforms.sunCol.value.copy(sunCol).convertLinearToSRGB();
      this.uniforms.stars.value = this.dark * (1 - this.cloud);
      this.uniforms.glow.value = 1 - this.cloud * 0.9;

      const night = this.hour < 6 || this.hour > 19;
      const ang = ((night ? this.hour + 12 : this.hour) % 24 - 6) / 13 * Math.PI;
      const dir = new T.Vector3(Math.cos(ang) * 0.75, Math.max(0.16, Math.sin(ang)), 0.35).normalize();
      this.uniforms.sunDir.value.copy(dir);
      this.sun.position.copy(focus).addScaledVector(dir, 180); this.sun.target.position.copy(focus);
      this.sun.color.copy(sunCol); this.sun.intensity = sunI * (1 - this.cloud * 0.65);
      this.hemi.intensity = amb * (1 - this.cloud * 0.12);
      this.hemi.color.copy(top).lerp(new T.Color(0xffffff), 0.55);

      this.scene.fog.color.copy(hor);
      this.scene.fog.near = 160 - this.mist * 145; this.scene.fog.far = this.viewFar - this.mist * (this.viewFar - 260);
      this.dome.position.copy(camera.position);

      this.cloudMat.opacity = 0.35 + this.cloud * 0.6;
      this.cloudMat.color.setScalar(Math.max(0.05, lum * (1.15 - this.cloud * 0.4)));
      this.cloudMat.color.lerp(sunCol, 0.15 * (1 - this.dark));
      this.clouds.position.set(camera.position.x, 0, camera.position.z);
      this.clouds.rotation.y += dt * 0.004;

      this.fall(this.rainObj, this.rainGeo, this.rain, 32 * dt, camera, 6);
      this.fall(this.snowObj, this.snowGeo, this.snow, 3.2 * dt, camera, 3, performance.now() / 1000);

      M.tower.emissiveIntensity = this.dark * 0.95; M.window.emissiveIntensity = this.dark * 1.1; M.lamp.emissiveIntensity = this.dark * 1.5;
      groundUniforms.uSnow.value = this.snow * 0.8; groundUniforms.uWet.value = this.rain;
    }
    /* darken distant scenery to match the sky */
    tintBackdrop(world) {
      const hor = this.scene.fog.color;
      world.farMat.color.setHex(world.map.far).lerp(hor, 0.55 + this.mist * 0.45).multiplyScalar(1 - this.dark * 0.5);
      world.capMat.color.setHex(0xffffff).lerp(hor, 0.3 + this.mist * 0.7).multiplyScalar(1 - this.dark * 0.6);
    }
    fall(obj, geo, amount, dy, camera, stride, time) {
      obj.visible = amount > 0.02;
      if (!obj.visible) return;
      obj.position.set(camera.position.x, camera.position.y - 14, camera.position.z);
      const a = geo.attributes.position.array, total = a.length / stride;
      geo.setDrawRange(0, Math.floor(total * amount) * (stride / 3));
      for (let i = 0; i < total; i++) {
        const k = i * stride;
        let y = a[k + 1] - dy;
        if (y < 0) y += 35;
        a[k + 1] = y;
        if (stride === 6) a[k + 4] = y + 0.85; else a[k] += Math.sin(time + i) * 0.006;
      }
      geo.attributes.position.needsUpdate = true;
    }
  }
  TS.Sky = Sky;
})(window.TS = window.TS || {});
