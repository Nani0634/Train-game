/* train.js - train specifications and procedural 3D train models */
(function (TS) {
  'use strict';
  const T = THREE;
  const { canvasTex, mat, mesh } = TS.util;
  const G = TS.G, M = TS.M;

  TS.TRAINS = {
    indian: { name: 'Indian Passenger', icon: '🚂', desc: 'Classic electric loco hauling blue sleeper coaches.',
      max: 130, accel: 1.5, brake: 2.4, mult: 1.1, horn: [311, 370, 466], sound: 'electric', cars: 5, len: 19, body: 0x1f56a8, stripe: '#9fd0ff', loco: 0xb3261e, accent: '#ffd9a0' },
    bullet: { name: 'Bullet Train', icon: '🚄', desc: 'Aerodynamic high-speed set. Very fast, long braking.',
      max: 320, accel: 2.8, brake: 3.4, mult: 1.3, horn: [440, 554], sound: 'highspeed', cars: 6, len: 21, body: 0xf1f4f8, stripe: '#1565c0', loco: 0xf1f4f8, accent: '#1565c0' },
    metro: { name: 'Metro Train', icon: '🚇', desc: 'Nimble city unit with quick acceleration and brakes.',
      max: 100, accel: 2.3, brake: 3.0, mult: 1.0, horn: [523, 659], sound: 'metro', cars: 5, len: 17, body: 0xc9d1d9, stripe: '#7b1fa2', loco: 0xc9d1d9, accent: '#7b1fa2' },
    express: { name: 'Express Train', icon: '🚆', desc: 'Powerful diesel express with red-and-silver coaches.',
      max: 160, accel: 1.8, brake: 2.6, mult: 1.2, horn: [277, 349, 415], sound: 'diesel', cars: 6, len: 19, body: 0xb71c1c, stripe: '#e0e0e0', loco: 0xef6c00, accent: '#263238' },
    freight: { name: 'Freight Train', icon: '🚛', desc: 'Heavy goods train. Slow to start and slow to stop.',
      max: 80, accel: 0.8, brake: 1.3, mult: 1.6, horn: [185, 233, 277], sound: 'diesel', cars: 7, len: 15, body: 0x6d4c41, stripe: '#ffb300', loco: 0x2e7d32, accent: '#ffeb3b' }
  };

  const hex = (n) => '#' + n.toString(16).padStart(6, '0');

  /* painted side of a car, including windows and doors */
  function sideTexture(spec, isLoco, lit) {
    return canvasTex(1024, 192, (g, w, h) => {
      const base = isLoco ? spec.loco : spec.body;
      g.fillStyle = lit ? '#000' : hex(base); g.fillRect(0, 0, w, h);
      if (!lit) {
        g.fillStyle = spec.stripe; g.fillRect(0, h * 0.7, w, h * 0.08);
        g.fillRect(0, h * 0.82, w, h * 0.025);
        g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, h * 0.9, w, h * 0.1);
      }
      const win = (x, y, ww, hh) => {
        g.fillStyle = lit ? '#ffdc99' : '#1b2a3c';
        g.beginPath(); g.moveTo(x + 6, y);
        g.arcTo(x + ww, y, x + ww, y + hh, 6); g.arcTo(x + ww, y + hh, x, y + hh, 6); g.arcTo(x, y + hh, x, y, 6); g.arcTo(x, y, x + ww, y, 6); g.fill();
        if (!lit) { g.fillStyle = 'rgba(160,210,255,.25)'; g.fillRect(x + 4, y + 4, ww - 8, hh * 0.35); }
      };
      if (isLoco) {
        if (!lit) {
          g.fillStyle = 'rgba(0,0,0,.35)';
          for (let x = 250; x < 760; x += 16) g.fillRect(x, 34, 8, 62);
          g.fillStyle = spec.accent; g.font = 'bold 34px Arial'; g.textAlign = 'center';
          g.fillText(spec.name.toUpperCase(), w / 2, h * 0.66);
        }
        win(40, 40, 70, 56); win(w - 110, 40, 70, 56);
      } else if (spec.sound === 'highspeed') {
        for (let x = 60; x < w - 90; x += 62) win(x, 56, 46, 40);
      } else if (spec.sound === 'metro') {
        for (let x = 30; x < w - 100; x += 250) { win(x, 46, 80, 70); win(x + 92, 46, 42, 120); win(x + 138, 46, 42, 120); win(x + 192, 46, 50, 70); }
      } else {
        for (let x = 100; x < w - 130; x += 74) win(x, 46, 52, 52);
        for (const x of [24, w - 72]) { if (!lit) { g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x, 30, 48, 150); } win(x + 10, 46, 28, 44); }
      }
    });
  }

  /* loft rounded cross-sections along Z: used for bodies, roofs and noses */
  function loft(sections, material) {
    const N = 20, pos = [], idx = [];
    for (const s of sections) for (let i = 0; i <= N; i++) {
      const a = i / N * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), e = 0.45;
      pos.push(Math.sign(c) * Math.pow(Math.abs(c), e) * s.w, s.y + Math.sign(sn) * Math.pow(Math.abs(sn), e) * s.h, s.z);
    }
    for (let j = 0; j < sections.length - 1; j++) for (let i = 0; i < N; i++) {
      const k = j * (N + 1) + i, n = k + N + 1;
      idx.push(k, k + 1, n, k + 1, n + 1, n);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const m = new T.Mesh(geo, material); m.castShadow = true; m.receiveShadow = true;
    return m;
  }

  const wheelGeo = new T.CylinderGeometry(0.46, 0.46, 0.16, 20).rotateZ(Math.PI / 2);
  const flangeGeo = new T.CylinderGeometry(0.52, 0.52, 0.04, 20).rotateZ(Math.PI / 2);
  const wheelMat = mat(0x2b2d31, { metalness: 0.8, roughness: 0.4 });
  const hubMat = mat(0xb9bdc4, { metalness: 0.9, roughness: 0.3 });
  const underMat = mat(0x202226, { metalness: 0.5, roughness: 0.6 });

  class Train {
    constructor(key) {
      this.key = key; this.spec = TS.TRAINS[key];
      this.group = new T.Group(); this.cars = []; this.wheels = []; this.glassMats = []; this.angle = 0;
      const s = this.spec;
      this.locoSide = this.paint(true); this.coachSide = this.paint(false);
      this.locoPaint = mat(s.loco, { metalness: 0.35, roughness: 0.4 });
      this.roofMat = mat(s.sound === 'highspeed' ? 0xd7dde5 : 0x8d949e, { metalness: 0.5, roughness: 0.45 });
      this.glass = mat(0x0d1722, { metalness: 0.9, roughness: 0.08 });
      this.headMat = mat(0xfffbe8, { emissive: 0xfff2c4, emissiveIntensity: 0.6 });
      this.tailMat = mat(0x8b0000, { emissive: 0xff0000, emissiveIntensity: 0.8 });

      let offset = 0;
      for (let i = 0; i < s.cars; i++) {
        const isLoco = i === 0, len = isLoco ? (key === 'bullet' ? 24 : 18) : s.len;
        const car = isLoco ? this.buildLoco(len) : this.buildCar(len, i, i === s.cars - 1);
        this.group.add(car.group);
        this.cars.push({ group: car.group, body: car.body, len, offset });
        offset += len + 0.9;
      }
      this.length = offset - 0.9;
      this.buildLights();
      this.buildCab();
    }

    paint(isLoco) {
      const m = mat(0xffffff, { map: sideTexture(this.spec, isLoco, false), emissiveMap: sideTexture(this.spec, isLoco, true), emissive: 0xffffff, emissiveIntensity: 0, metalness: 0.3, roughness: 0.4 });
      this.glassMats.push(m);
      return m;
    }

    box(parent, m, x, y, z, sx, sy, sz) { const b = mesh(G.box, m, x, y, z, parent, true); b.scale.set(sx, sy, sz); return b; }

    bogie(group, z) {
      this.box(group, underMat, 0, 0.98, z, 1.5, 0.28, 3.5);
      for (const x of [-0.84, 0.84]) {
        this.box(group, underMat, x * 1.3, 0.85, z, 0.12, 0.24, 3.2);
        for (const dz of [-1.1, 1.1]) {
          const w = new T.Group(); w.position.set(x, 0.79, z + dz); group.add(w);
          mesh(wheelGeo, wheelMat, 0, 0, 0, w, true);
          mesh(flangeGeo, wheelMat, x < 0 ? 0.08 : -0.08, 0, 0, w);
          for (let k = 0; k < 3; k++) { const sp = mesh(G.box, hubMat, Math.sign(x) * 0.09, 0, 0, w); sp.scale.set(0.03, 0.7, 0.09); sp.rotation.x = k * Math.PI / 3; }
          this.wheels.push(w);
        }
      }
    }

    /* two textured side panels so lettering reads correctly on both sides */
    sides(body, material, len, y, h, z, halfW) {
      for (const d of [-1, 1]) {
        const p = mesh(new T.PlaneGeometry(len, h), material, d * halfW, y, z || 0, body, true);
        p.rotation.y = d * Math.PI / 2;
      }
    }

    buildCar(len, i, isLast) {
      const g = new T.Group(), body = new T.Group(); g.add(body);
      const s = this.spec, half = len / 2;
      this.bogie(g, -half + 3); this.bogie(g, half - 3);
      this.box(body, underMat, 0, 1.25, 0, 2.7, 0.3, len);
      this.box(body, underMat, 0, 0.95, 0, 2.2, 0.55, len * 0.32);
      this.box(body, underMat, 0, 1.3, -half - 0.45, 0.3, 0.2, 0.95);
      if (this.key === 'freight') this.freightLoad(body, len, i);
      else {
        const paint = mat(s.body, { metalness: 0.35, roughness: 0.4 });
        this.box(body, paint, 0, 2.55, 0, 2.9, 2.3, len - 0.04);
        this.sides(body, this.coachSide, len - 0.04, 2.55, 2.3, 0, 1.462);
        body.add(loft([{ z: -half, w: 1.45, h: 0.36, y: 3.66 }, { z: half, w: 1.45, h: 0.36, y: 3.66 }], this.roofMat));
        for (const d of [-1, 1]) this.box(body, underMat, 0, 2.5, d * (half - 0.02), 1.3, 2.1, 0.12);
        for (let k = -1; k <= 1; k += 2) this.box(body, this.roofMat, 0, 4.08, k * len * 0.22, 1.8, 0.2, 3);
        if (isLast && this.key === 'bullet') this.nose(body, half, 1);
        if (isLast && this.key === 'metro') this.cabFace(body, half, 1);
      }
      if (isLast) for (const x of [-1, 1]) this.box(body, this.tailMat, x, 1.55, half + (this.key === 'bullet' ? 1.2 : 0.14), 0.22, 0.22, 0.1);
      return { group: g, body };
    }

    freightLoad(body, len, i) {
      const kind = i % 3, half = len / 2;
      this.box(body, underMat, 0, 1.55, 0, 2.9, 0.3, len);
      if (kind === 1) {
        const cols = [0xb23b2e, 0x1e5f8a, 0x2f7d4f, 0xc27c0e];
        for (const d of [-1, 1]) {
          const m = mat(cols[(i + (d > 0 ? 1 : 0)) % 4], { metalness: 0.3, roughness: 0.55 });
          this.box(body, m, 0, 3.05, d * len * 0.245, 2.8, 2.7, len * 0.47);
          for (let z = -3; z <= 3; z++) for (const x of [-1.42, 1.42]) this.box(body, m, x, 3.05, d * len * 0.245 + z * len * 0.062, 0.06, 2.5, 0.16);
        }
      } else if (kind === 2) {
        const tank = mesh(G.cyl, mat(0x9aa4ad, { metalness: 0.75, roughness: 0.3 }), 0, 3, 0, body, true);
        tank.scale.set(1.35, len - 2, 1.35); tank.rotation.x = Math.PI / 2;
        for (const d of [-1, 1]) { const cap = mesh(G.sphere, tank.material, 0, 3, d * (half - 1), body, true); cap.scale.set(1.35, 1.35, 0.7); }
        this.box(body, underMat, 0, 4.45, 0, 1, 0.3, 1.4);
      } else {
        const m = mat(0x6d4c41, { metalness: 0.4, roughness: 0.7 });
        for (const x of [-1.38, 1.38]) this.box(body, m, x, 2.55, 0, 0.16, 1.8, len - 0.3);
        for (const d of [-1, 1]) this.box(body, m, 0, 2.55, d * (half - 0.2), 2.9, 1.8, 0.16);
        const coal = mat(0x17171a, { flatShading: true });
        for (let z = -half + 1.5; z < half - 1; z += 2) { const c = mesh(G.rock, coal, 0, 3.2, z, body, true); c.scale.set(1.35, 0.8, 1.3); c.rotation.y = z; }
      }
    }

    /* streamlined nose; dir -1 = front, 1 = rear */
    nose(body, half, dir) {
      const paint = mat(this.spec.loco, { metalness: 0.45, roughness: 0.25, side: T.DoubleSide });
      const prof = [[0, 1.45, 1.5, 2.6], [1.6, 1.43, 1.38, 2.48], [3.4, 1.3, 1.1, 2.18], [5.2, 1.02, 0.74, 1.84], [6.6, 0.66, 0.45, 1.6], [7.4, 0.25, 0.22, 1.5], [7.55, 0.02, 0.02, 1.5]];
      body.add(loft(prof.map((p) => ({ z: dir * (half + p[0]), w: p[1], h: p[2], y: p[3] })), paint));
      const wind = mesh(G.sphere, this.glass, 0, 3.22, dir * (half + 2.7), body); wind.scale.set(0.86, 0.42, 1.75); wind.rotation.x = dir * 0.36;
      for (const x of [-1, 1]) {
        const st = this.box(body, mat(0x1565c0), x * 1.36, 2.2, dir * (half + 2), 0.1, 0.16, 4.2); st.rotation.y = -x * dir * 0.07;
        this.box(body, dir < 0 ? this.headMat : this.tailMat, x * 0.6, 1.93, dir * (half + 5.7), 0.4, 0.14, 0.3);
      }
    }

    cabFace(body, half, dir) {
      this.box(body, this.glass, 0, 2.95, dir * (half + 0.03), 2.4, 1.2, 0.08);
      this.box(body, mat(0x7b1fa2), 0, 1.95, dir * (half + 0.04), 2.9, 0.45, 0.08);
      for (const x of [-0.9, 0.9]) this.box(body, dir < 0 ? this.headMat : this.tailMat, x, 1.6, dir * (half + 0.08), 0.35, 0.2, 0.08);
    }

    buildLoco(len) {
      const g = new T.Group(), body = new T.Group(); g.add(body);
      const half = len / 2, paint = this.locoPaint, k = this.key;
      this.bogie(g, -half + 3.4); this.bogie(g, half - 3);
      this.box(body, underMat, 0, 1.28, k === 'bullet' ? 1.5 : 0, 2.8, 0.34, k === 'bullet' ? len - 3 : len);
      this.box(body, underMat, 0, 0.95, 0, 2.3, 0.55, len * 0.3);

      if (k === 'bullet') {
        const rear = len - 7.5, z = half - rear / 2;
        this.box(body, paint, 0, 2.55, z, 2.9, 2.3, rear);
        this.sides(body, this.coachSide, rear, 2.55, 2.3, z, 1.462);
        body.add(loft([{ z: half - rear, w: 1.45, h: 0.36, y: 3.66 }, { z: half, w: 1.45, h: 0.36, y: 3.66 }], this.roofMat));
        this.nose(body, rear - half, -1);
      } else if (k === 'metro') {
        this.box(body, paint, 0, 2.55, 0, 2.9, 2.3, len);
        this.sides(body, this.coachSide, len, 2.55, 2.3, 0, 1.462);
        body.add(loft([{ z: -half, w: 1.45, h: 0.4, y: 3.68 }, { z: half, w: 1.45, h: 0.4, y: 3.68 }], this.roofMat));
        this.cabFace(body, half, -1);
      } else {
        const diesel = this.spec.sound === 'diesel';
        this.box(body, paint, 0, 2.6, 0.2, 2.9, 2.4, len - 2);
        this.sides(body, this.locoSide, len - 2, 2.6, 2.4, 0.2, 1.462);
        body.add(loft([{ z: -half + 1.2, w: 1.45, h: 0.35, y: 3.76 }, { z: half - 0.8, w: 1.45, h: 0.35, y: 3.76 }], this.roofMat));
        /* sloped front cab */
        const front = [{ z: -half + 1.2, w: 1.45, h: 1.3, y: 2.7 }, { z: -half + 0.3, w: 1.4, h: 1.15, y: 2.55 }, { z: -half - 0.05, w: 1.3, h: 0.7, y: 2.1 }, { z: -half - 0.1, w: 0.02, h: 0.02, y: 2.1 }];
        body.add(loft(front, mat(this.spec.loco, { metalness: 0.35, roughness: 0.4, side: T.DoubleSide })));
        for (const x of [-0.62, 0.62]) { const w = this.box(body, this.glass, x, 3.25, -half + 0.28, 1.05, 0.75, 0.1); w.rotation.x = -0.3; }
        this.box(body, mat(new T.Color(this.spec.accent).getHex()), 0, 2.35, -half + 0.0, 2.55, 0.3, 0.14);
        this.box(body, underMat, 0, 1.25, -half - 0.2, 2.9, 0.4, 0.35);
        for (const x of [-1, 1]) {
          const b = mesh(G.cyl, hubMat, x, 1.35, -half - 0.6, body, true); b.scale.set(0.24, 0.3, 0.24); b.rotation.x = Math.PI / 2;
          this.box(body, this.headMat, x * 0.75, 1.9, -half - 0.08, 0.35, 0.25, 0.12);
        }
        const guard = this.box(body, mat(0xb71c1c), 0, 0.82, -half - 0.1, 2.6, 0.5, 0.25); guard.rotation.x = 0.3;
        if (diesel) {
          for (let z = -2; z <= 6; z += 2.6) { const f = mesh(G.cyl, underMat, 0, 4.16, z, body); f.scale.set(0.75, 0.16, 0.75); }
        } else {
          /* pantograph reaching the overhead wire */
          for (const [y, z, rx] of [[4.75, 2.6, 0.75], [5.75, 2.6, -0.75]]) for (const x of [-0.45, 0.45]) { const a = this.box(body, underMat, x, y, z, 0.07, 1.5, 0.07); a.rotation.x = rx; }
          this.box(body, underMat, 0, 6.42, 2.1, 2.1, 0.08, 0.2);
          for (let z = -3; z <= 5; z += 2) { const ins = mesh(G.cyl, mat(0x8d2f1f), 0.7, 4.22, z, body); ins.scale.set(0.14, 0.34, 0.14); }
        }
      }
      return { group: g, body };
    }

    buildLights() {
      const front = -this.cars[0].len / 2;
      const loco = this.cars[0].group;
      this.spot = new T.SpotLight(0xfff0c8, 0, 180, 0.34, 0.5, 1);
      this.spot.position.set(0, 2.6, front - 0.6); this.spot.target.position.set(0, 0, front - 45);
      loco.add(this.spot, this.spot.target);
      this.flare = new T.Sprite(new T.SpriteMaterial({ map: TS.glowTex, color: 0xfff2cc, blending: T.AdditiveBlending, depthWrite: false, transparent: true }));
      this.flare.position.set(0, this.key === 'bullet' ? 1.95 : 2, front - (this.key === 'bullet' ? 0 : 0.5)); this.flare.scale.set(3.5, 3.5, 1);
      loco.add(this.flare);
    }

    /* driver's cabin interior, shown only in first-person view */
    buildCab() {
      const cab = new T.Group(), front = -this.cars[0].len / 2;
      cab.visible = false; this.cars[0].group.add(cab); this.cab = cab;
      const dark = mat(0x23272e, { roughness: 0.7 }), trim = mat(0x3a414c, { metalness: 0.5, roughness: 0.45 });
      const z = front + 1.0;
      const b = (m, x, y, zz, sx, sy, sz) => { const o = mesh(G.box, m, x, y, zz, cab); o.scale.set(sx, sy, sz); return o; };
      b(dark, 0, 1.55, z + 1.4, 3, 0.1, 3.4);
      b(dark, 0, 2.05, z - 0.05, 3, 0.85, 0.1);
      const desk = b(trim, 0, 2.47, z + 0.33, 2.9, 0.1, 0.72); desk.rotation.x = 0.12;
      for (const x of [-1.46, 0.28, 1.46]) b(dark, x, 3.3, z - 0.05, x === 0.28 ? 0.07 : 0.16, 1.7, 0.1);
      b(dark, 0, 4.1, z, 3, 0.22, 0.2); b(dark, 0, 4.25, z + 1.5, 3, 0.1, 3.2);
      for (const x of [-1.5, 1.5]) { b(dark, x, 2.1, z + 1.5, 0.08, 1.1, 3.1); b(dark, x, 3.4, z + 1.7, 0.08, 1.6, 0.16); b(dark, x, 3.4, z + 3, 0.08, 1.6, 0.4); }
      this.dashCanvas = document.createElement('canvas'); this.dashCanvas.width = 512; this.dashCanvas.height = 160;
      this.dashTex = new T.CanvasTexture(this.dashCanvas); this.dashTex.encoding = T.sRGBEncoding;
      const screen = mesh(new T.PlaneGeometry(0.95, 0.3), new T.MeshBasicMaterial({ map: this.dashTex }), -0.55, 2.66, z + 0.22, cab);
      screen.rotation.x = -0.45;
      this.levers = [];
      for (const x of [-1.2, 0.1]) {
        const p = new T.Group(); p.position.set(x, 2.5, z + 0.5); cab.add(p); this.levers.push(p);
        const stick = mesh(G.cyl, trim, 0, 0.11, 0, p); stick.scale.set(0.025, 0.22, 0.025);
        const knob = mesh(G.sphere, x < 0 ? M.red : M.black, 0, 0.23, 0, p); knob.scale.setScalar(0.055);
      }
      ['#3dff7a', '#ffc400', '#ff4040', '#44aaff'].forEach((c, i) => {
        const l = mesh(G.sphere, new T.MeshBasicMaterial({ color: c }), 0.55 + i * 0.16, 2.54, z + 0.28, cab); l.scale.setScalar(0.035);
      });
      this.wiper = new T.Group(); this.wiper.position.set(-0.55, 2.55, z - 0.12); cab.add(this.wiper);
      const arm = mesh(G.box, M.black, 0, 0.55, 0, this.wiper); arm.scale.set(0.03, 1.1, 0.03);
    }

    drawDash(kmh, limit, signal) {
      const g = this.dashCanvas.getContext('2d');
      g.fillStyle = '#06131c'; g.fillRect(0, 0, 512, 160);
      g.fillStyle = '#4ff3ff'; g.font = 'bold 76px monospace'; g.fillText(String(Math.round(kmh)).padStart(3, '0'), 20, 90);
      g.font = '22px sans-serif'; g.fillText('KM/H', 40, 128);
      g.fillStyle = '#fff'; g.fillText('LIMIT ' + limit, 220, 60);
      g.fillStyle = { red: '#ff4040', yellow: '#ffc400', green: '#3dff7a' }[signal];
      g.beginPath(); g.arc(440, 80, 34, 0, 7); g.fill(); g.fillText('SIGNAL', 220, 110);
      this.dashTex.needsUpdate = true;
    }

    setCabView(on) {
      this.cab.visible = on;
      this.cars[0].body.visible = !on;
      this.flare.visible = !on;
    }

    /* put every car on the track; frontS is the head of the train. dir=-1 for oncoming trains */
    place(world, frontS, off, dir) {
      dir = dir || 1; off = off || 0;
      const a = new T.Vector3(), b = new T.Vector3();
      for (const car of this.cars) {
        const c = frontS - dir * (car.offset + car.len / 2), h = car.len / 2 - 3;
        world.point(c + dir * h, off, 0, a); world.point(c - dir * h, off, 0, b);
        car.group.position.addVectors(a, b).multiplyScalar(0.5);
        /* Object3D.lookAt aims +Z at the target, so aim at the rear bogie */
        car.group.lookAt(b);
      }
    }

    update(distance, dark, time, braking, throttle) {
      this.angle -= distance / 0.46;
      for (const w of this.wheels) w.rotation.x = this.angle;
      for (const m of this.glassMats) m.emissiveIntensity = dark * 0.9;
      this.spot.intensity = dark > 0.15 ? 2.2 * dark : 0;
      this.flare.material.opacity = 0.25 + dark * 0.75;
      this.headMat.emissiveIntensity = 0.5 + dark * 1.5;
      this.levers[0].rotation.x = 0.5 - throttle; this.levers[1].rotation.x = -0.5 + braking;
    }

    dispose() {
      const shared = new Set([G.box, G.cyl, G.cone, G.sphere, G.rock, wheelGeo, flangeGeo]);
      this.group.traverse((o) => { if (o.geometry && !shared.has(o.geometry) && !o.isSprite) o.geometry.dispose(); });
      for (const m of this.glassMats) { m.map.dispose(); m.emissiveMap.dispose(); m.dispose(); }
      this.dashTex.dispose();
    }
  }
  TS.Train = Train;
})(window.TS = window.TS || {});
