/* game.js - mission layout, physics, signals, stations, obstacles and scoring */
(function (TS) {
  'use strict';
  const round10 = (v) => Math.round(v / 10) * 10;

  /* build the route for a given map and train */
  TS.makeLayout = function (mapKey, trainKey) {
    const map = TS.MAPS[mapKey], spec = TS.TRAINS[trainKey];
    const f = Math.min(2, Math.max(1, spec.max / 140));
    const L = Math.round(1350 * f), start = 300, trainLen = spec.cars * 23;
    const stations = map.stations.map((name, i) => {
      const mark = start + i * L;
      return { name, mark, from: mark - trainLen - 10, to: mark + 25, done: i === 0 };
    });
    const limits = [], bridges = [], crossings = [], signals = [], obstacles = [];
    const slow = round10(spec.max * 0.5), mid = round10(spec.max * 0.7), top = spec.max;
    for (let i = 0; i < 3; i++) {
      const a = start + i * L;
      limits.push({ s: a - (i ? 0 : 60), limit: slow }, { s: a + 120, limit: top }, { s: a + L * 0.46, limit: mid }, { s: a + L * 0.66, limit: top }, { s: a + L - 320, limit: slow });
    }
    limits.push({ s: start + 3 * L + 60, limit: slow });
    /* one river bridge in the first and last section */
    bridges.push([start + L * 0.48, start + L * 0.48 + 170], [start + 2 * L + L * 0.3, start + 2 * L + L * 0.3 + 150]);

    signals.push({ s: start + L * 0.42, hold: false }, { s: start + L + L * 0.28, hold: false },
      { s: start + L + L * 0.62, hold: true }, { s: start + 2 * L + L * 0.22, hold: false }, { s: start + 2 * L + L * 0.55, hold: false });

    const animal = mapKey === 'city' ? 'car' : 'cow';
    obstacles.push({ s: start + L * 0.75, type: animal }, { s: start + 2 * L + L * 0.68, type: 'rocks' });
    if (mapKey === 'city') crossings.push(obstacles[0].s);
    else crossings.push(start + L + L * 0.14);
    return { L, start, end: start + 3 * L, stations, limits, bridges, crossings, signals, obstacles };
  };

  class Game {
    constructor(world, train, layout, ui) {
      this.world = world; this.train = train; this.layout = layout; this.ui = ui;
      this.s = layout.start; this.v = 0; this.dir = 1; this.throttle = 0; this.braking = 0; this.emergency = false;
      this.score = 0; this.time = 0; this.state = 'running'; this.boarding = null; this.dwell = 0;
      this.overTime = 0; this.overTotal = 0; this.hornCool = 0; this.clackAt = 0; this.distScore = 0;
      this.stats = { distance: 0, top: 0, stations: 0, obstacles: 0, horns: 0, emergencies: 0, penalties: 0, accuracy: [] };
      this.signals = layout.signals.map((d) => ({ s: d.s, hold: d.hold, timer: null, passed: false, aspect: 'green', obj: world.makeSignal(d.s) }));
      this.obstacles = layout.obstacles.map((d) => ({ s: d.s, type: d.type, gone: false, moving: 0, wait: 0, warned: false, obj: world.makeObstacle(d.type, d.s) }));
      this.warned = {};
      this.refreshSignals(0);
      ui.message('Doors closed. Press <b>W</b> to depart ' + layout.stations[0].name + '.', 'info', 6);
    }

    nextStation() { return this.layout.stations.find((s) => !s.done); }
    limit() {
      let v = this.layout.limits[0].limit;
      for (const l of this.layout.limits) if (l.s <= this.s) v = l.limit;
      return v;
    }
    nextSignal() { return this.signals.find((g) => !g.passed); }
    /* distance needed to stop with the service brake */
    stopDistance() { return this.v * this.v / (2 * this.train.spec.brake * 0.85); }

    add(points, text, kind) {
      this.score = Math.max(0, this.score + points);
      if (points < 0) this.stats.penalties -= points;
      if (text) this.ui.message(text + ' <b>' + (points >= 0 ? '+' : '') + Math.round(points) + '</b>', kind || (points >= 0 ? 'good' : 'bad'), 3.5);
    }

    horn() {
      if (this.hornCool > 0 || this.state !== 'running') return;
      this.hornCool = 1.1; this.stats.horns++;
      TS.Sound.horn(this.train.spec.horn);
      for (const o of this.obstacles) if (!o.gone && !o.moving && o.type !== 'rocks' && o.s > this.s && o.s - this.s < Math.max(450, this.v * 9)) {
        o.moving = 0.001;
        this.add(150, o.type === 'cow' ? 'The cattle heard you and are moving off.' : 'The car is clearing the crossing.');
      }
    }
    emergencyStop() {
      if (this.state !== 'running' || this.emergency || this.v < 0.3) return;
      this.emergency = true; this.stats.emergencies++;
      this.ui.message('EMERGENCY BRAKE applied', 'bad', 3);
    }
    reverse() {
      if (this.state !== 'running') return;
      if (this.v > 0.2) return this.ui.message('Stop the train before changing direction.', 'info', 2.5);
      this.dir *= -1;
      this.ui.message(this.dir < 0 ? 'Reverser set to BACKWARD (max 25 km/h)' : 'Reverser set to FORWARD', 'info', 3);
    }

    refreshSignals(dt) {
      const spec = this.train.spec;
      const sight = spec.max / 3.6 * (spec.max / 3.6) / (2 * spec.brake * 0.85) + 350;
      for (const g of this.signals) {
        if (g.passed || !g.hold) continue;
        const d = g.s - this.s;
        if (d < sight && g.timer === null) g.timer = 0;
        if (g.timer !== null) {
          /* clears after a wait at the signal, or eventually anyway */
          g.timer += (this.v < 0.3 && d < 160) ? dt * 6 : dt;
          if (g.timer > 30) { g.hold = false; this.ui.message('Signal cleared. You may proceed.', 'good', 3); TS.Sound.beep(); if (this.v < 0.3) this.add(200, 'Held correctly at red.'); }
        }
      }
      this.signals.forEach((g, i) => {
        const next = this.signals[i + 1];
        g.aspect = g.passed ? 'red' : g.hold ? 'red' : next && next.hold ? 'yellow' : 'green';
        g.obj.set(g.aspect);
      });
    }

    update(dt, controls) {
      if (this.state !== 'running') return;
      const spec = this.train.spec, st = this.nextStation();
      this.time += dt; this.hornCool -= dt;

      /* dwell at platform */
      if (this.boarding) {
        this.dwell -= dt; this.v = 0; this.throttle = 0; this.braking = 1;
        if (this.dwell <= 0) {
          this.boarding = null;
          this.ui.message('All aboard! Next stop: <b>' + st.name + '</b>. Press <b>W</b> to depart.', 'info', 5);
          TS.Sound.chime();
        }
        this.refreshSignals(dt);
        return;
      }

      /* driver inputs */
      const up = controls.held.up && !this.emergency, down = controls.held.down;
      this.throttle = Math.max(0, Math.min(1, this.throttle + dt * (up && !down ? 0.9 : -2.5)));
      this.braking = Math.max(0, Math.min(1, this.braking + dt * (down || this.emergency ? 2.5 : -3)));

      /* physics */
      const max = (this.dir > 0 ? spec.max : 25) / 3.6, r = this.v / max;
      let a = this.throttle * spec.accel * Math.max(0, 1 - r * r * r * 0.85);
      let drag = 0.03 + this.v * this.v * 0.000012 + this.braking * spec.brake + (this.emergency ? spec.brake * 1.2 : 0);
      a -= this.world.slope(this.s) * 3 * this.dir;
      if (this.v <= 0.02 && this.throttle < 0.05) a = 0; else a -= drag;
      this.v = Math.max(0, this.v + a * dt);
      if (this.v > max) this.v = Math.max(max, this.v - 2 * dt);
      if (this.emergency && this.v < 0.05) { this.emergency = false; this.v = 0; }

      const step = this.v * dt * this.dir;
      this.s = Math.max(this.layout.start - 120, this.s + step);
      this.stats.distance += Math.abs(step);
      const kmh = this.v * 3.6;
      this.stats.top = Math.max(this.stats.top, kmh);
      if (this.dir > 0) {
        this.distScore += step;
        while (this.distScore >= 10) { this.distScore -= 10; this.score += spec.mult * (kmh <= this.limit() + 5 ? 2 : 0.5); }
      }

      /* rail-joint clicks */
      this.clackAt += Math.abs(step);
      if (this.clackAt > 24) { this.clackAt = 0; TS.Sound.clack(Math.min(0.5, 0.08 + this.v / 90)); }

      /* speed limit */
      const lim = this.limit();
      if (kmh > lim + 5) {
        this.overTime += dt; this.overTotal += dt;
        if (this.overTime > 4) {
          this.score = Math.max(0, this.score - 12 * dt); this.stats.penalties += 12 * dt;
          if (!this.warned.speed) { this.warned.speed = true; this.ui.message('Over the speed limit! Brake now.', 'bad', 3); TS.Sound.beep(); }
        }
        if (this.overTime > 18 && kmh > lim * 1.4) return this.end(false, 'Derailed', 'The train was driven far above the speed limit for too long.');
      } else { this.overTime = Math.max(0, this.overTime - dt * 2); this.warned.speed = false; }

      /* signals */
      this.refreshSignals(dt);
      for (const g of this.signals) if (!g.passed && this.s > g.s) {
        if (g.hold) return this.end(false, 'Signal passed at danger', 'You ran through a red signal. Stop before the signal and wait for it to clear.');
        g.passed = true;
        if (g.aspect === 'green') this.add(50 * spec.mult);
      }
      const sg = this.nextSignal();
      if (sg && sg.hold && sg.s - this.s < Math.max(500, this.stopDistance() + 300) && !this.warned['sig' + sg.s]) {
        this.warned['sig' + sg.s] = true; TS.Sound.beep();
        this.ui.message('🔴 RED SIGNAL ahead. Stop before it.', 'bad', 5);
      }

      /* obstacles and collisions */
      for (const o of this.obstacles) {
        if (o.gone) continue;
        const d = o.s - this.s;
        if (!o.warned && d < Math.max(650, this.stopDistance() + 350)) {
          o.warned = true; TS.Sound.beep();
          this.ui.message(o.type === 'rocks' ? '⚠️ Rockfall on the track! Stop before it.' : '⚠️ ' + (o.type === 'cow' ? 'Cattle' : 'A car') + ' on the track! Sound the horn <b>(H)</b>.', 'bad', 5);
        }
        if (o.moving) {
          o.moving += dt;
          o.obj.position.x -= dt * 3.4;
          if (o.moving > 2.2) { o.gone = true; this.stats.obstacles++; if (o.moving > 5) o.obj.visible = false; }
        } else if (o.type === 'rocks' && this.v < 0.3 && d > 0 && d < 200) {
          o.wait += dt;
          if (!this.warned.crew) { this.warned.crew = true; this.ui.message('Track crew is clearing the rocks…', 'info', 3); }
          if (o.wait > 4) { o.gone = true; o.obj.visible = false; this.stats.obstacles++; this.add(300, 'Track cleared. Well stopped.'); }
        }
        const hit = d <= 2.5 && d > -5 && (!o.moving || o.moving < 0.8);
        if (hit) {
          TS.Sound.crash();
          if (kmh > 20) return this.end(false, 'Collision', 'The train hit ' + (o.type === 'rocks' ? 'a rockfall' : o.type === 'cow' ? 'cattle' : 'a car') + ' at ' + Math.round(kmh) + ' km/h.');
          o.gone = true; o.obj.visible = false; this.v = 0;
          this.add(-500, 'Minor collision!');
        }
      }
      /* keep animating things that have already been cleared */
      for (const o of this.obstacles) if (o.gone && o.moving && o.obj.visible) { o.moving += dt; o.obj.position.x -= dt * 3.4; if (o.moving > 6) o.obj.visible = false; }

      this.checkStation(st);
    }

    checkStation(st) {
      if (!st) return;
      const d = st.mark - this.s, last = st === this.layout.stations[this.layout.stations.length - 1];
      if (d < Math.max(550, this.stopDistance() + 250) && !this.warned['st' + st.name]) {
        this.warned['st' + st.name] = true; TS.Sound.chime();
        this.ui.message('🚉 Approaching <b>' + st.name + '</b>. Stop at the STOP board.', 'info', 5);
      }
      if (this.v < 0.1 && Math.abs(d) <= 25 && this.throttle < 0.3) {
        st.done = true; this.v = 0; this.dir = 1; this.emergency = false; this.stats.stations++;
        const acc = Math.abs(d), expected = this.layout.L / (this.train.spec.max / 3.6 * 0.5) + 45;
        this.stats.accuracy.push(acc);
        const onTime = this.time <= expected * this.stats.stations + 20;
        this.add((500 + Math.round((25 - acc) * 12) + (onTime ? 200 : 0)) * this.train.spec.mult,
          'Arrived at <b>' + st.name + '</b> (' + acc.toFixed(1) + ' m from mark' + (onTime ? ', on time' : '') + ')');
        TS.Sound.chime();
        if (last) return this.end(true, 'Mission Complete', 'You brought the ' + this.train.spec.name + ' safely into ' + st.name + '.');
        this.boarding = st; this.dwell = 7;
        return;
      }
      if (d < -25 && d > -140 && !this.warned['over' + st.name]) {
        this.warned['over' + st.name] = true;
        this.ui.message('You overshot the mark. Stop, press <b>X</b> and reverse.', 'bad', 6);
      }
      if (d < -140) {
        st.done = true; this.dir = 1;
        if (last) return this.end(false, 'Terminal overrun', 'The train ran past the end of the line at ' + st.name + '.');
        this.add(-600, 'Missed station ' + st.name + '!');
      }
    }

    end(success, title, reason) {
      if (success) { this.score += 1000 * this.train.spec.mult; TS.Sound.win(); }
      this.state = 'over';
      this.ui.result(success, title, reason, this);
    }

    /* short driving advice for the HUD */
    hint() {
      const st = this.nextStation(), sg = this.nextSignal(), need = this.stopDistance();
      if (this.boarding) return 'Passengers boarding… ' + Math.ceil(this.dwell) + ' s';
      const targets = [];
      if (st) targets.push(st.mark - this.s);
      if (sg && sg.hold) targets.push(sg.s - this.s - 25);
      for (const o of this.obstacles) if (!o.gone && !o.moving) targets.push(o.s - this.s - 40);
      const near = Math.min(...targets.filter((d) => d > -25));
      if (near < 25 && st && Math.abs(st.mark - this.s) <= 25) return this.v > 0.1 ? 'HOLD THE BRAKE' : '';
      if (this.v > 3 && near <= need + this.v * 1.5) return 'BRAKE NOW';
      if (this.v < 0.3 && sg && sg.hold && sg.s - this.s < 200) return 'Waiting at red signal…';
      return '';
    }
  }
  TS.Game = Game;
})(window.TS = window.TS || {});
