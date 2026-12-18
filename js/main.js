/* main.js - renderer, screens, HUD and the main loop */
(function (TS) {
  'use strict';
  const T = THREE, $win = $(window);
  const settings = { quality: 'high', time: 'day', weather: 'dynamic', volume: 70, sound: true, hints: true, train: 'indian', map: 'indian' };
  try { Object.assign(settings, JSON.parse(localStorage.getItem('uts-settings') || '{}')); } catch (e) { /* storage unavailable */ }
  if (!TS.TRAINS[settings.train]) settings.train = 'indian';
  if (!TS.MAPS[settings.map]) settings.map = 'indian';
  const save = () => { try { localStorage.setItem('uts-settings', JSON.stringify(settings)); } catch (e) { /* ignore */ } };

  let renderer, scene, camera, sky, rig, world, train, game = null, oncoming = null;
  let screen = 'menu', flow = null, backTo = 'menu', clockTime = 0, last = null, demoS = 300, msgTimer = 0, oncomingWait = 14;
  const gauge = document.getElementById('speedo').getContext('2d');

  const UI = {
    message(html, kind, seconds) { $('#message').attr('class', 'show ' + (kind || 'info')).html(html); msgTimer = seconds || 3; },
    result(success, title, reason, g) {
      TS.Controls.release(); TS.Sound.silence();
      const s = g.stats, mins = Math.floor(g.time / 60), secs = Math.floor(g.time % 60);
      const acc = s.accuracy.length ? (s.accuracy.reduce((a, b) => a + b, 0) / s.accuracy.length).toFixed(1) + ' m' : '–';
      const rows = [['Final score', Math.round(g.score)], ['Distance travelled', (s.distance / 1000).toFixed(2) + ' km'], ['Journey time', mins + 'm ' + secs + 's'],
        ['Average speed', Math.round(s.distance / Math.max(1, g.time) * 3.6) + ' km/h'], ['Top speed', Math.round(s.top) + ' km/h'], ['Stations served', s.stations + ' / 3'],
        ['Avg stopping accuracy', acc], ['Obstacles cleared', s.obstacles + ' / ' + g.obstacles.length], ['Horn uses', s.horns], ['Emergency brakes', s.emergencies],
        ['Time over limit', Math.round(g.overTotal) + ' s'], ['Penalty points', Math.round(s.penalties)]];
      $('#result-title').text(title); $('#result-reason').text(reason);
      $('#result').toggleClass('fail', !success);
      const stars = success ? 1 + (s.penalties < 300 ? 1 : 0) + (s.stations === 3 && s.penalties < 50 ? 1 : 0) : 0;
      $('#result-stars').text(success ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : 'GAME OVER');
      $('#result-stats').html(rows.map((r) => '<div><span>' + r[0] + '</span><b>' + r[1] + '</b></div>').join(''));
      setTimeout(() => { if (game === g) show('result'); }, success ? 900 : 1400);
    }
  };

  function show(name) {
    screen = name;
    $('.screen').removeClass('active'); $('#' + name).addClass('active');
    const inGame = !!game && (name === 'play' || name === 'pause' || name === 'result' || (backTo === 'pause' && (name === 'settings' || name === 'help')));
    $('body').toggleClass('ingame', inGame).toggleClass('playing', name === 'play').attr('data-screen', name);
    last = null;
  }

  /* (re)build the 3D world and train */
  function build(layout) {
    if (world) world.dispose();
    if (train) { scene.remove(train.group); train.dispose(); }
    if (oncoming) { scene.remove(oncoming.train.group); oncoming.train.dispose(); oncoming = null; }
    /* signals and obstacles live in world.group, so they are removed with it */
    world = new TS.World(scene, settings.map, layout || demoLayout(), settings.quality);
    train = new TS.Train(settings.train); scene.add(train.group);
    applyQuality();
  }
  function demoLayout() {
    const l = TS.makeLayout(settings.map, settings.train);
    return { stations: l.stations, bridges: l.bridges, limits: l.limits, crossings: l.crossings };
  }
  function attract() {
    game = null; backTo = 'menu';
    build(); demoS = 340; train.place(world, demoS); world.fill(demoS);
    sky.configure(settings.time === 'cycle' ? 'cycle' : settings.time, 'clear');
    rig.set('follow'); rig.snap(); refreshPickers();
  }

  function applyQuality() {
    const q = settings.quality;
    renderer.setPixelRatio(q === 'low' ? Math.min(1, devicePixelRatio) * 0.8 : Math.min(devicePixelRatio, q === 'high' ? 2 : 1.25));
    renderer.shadowMap.enabled = q !== 'low';
    sky.sun.castShadow = q !== 'low';
    sky.viewFar = q === 'low' ? 520 : q === 'medium' ? 700 : 880;
    renderer.setSize(window.innerWidth, window.innerHeight);
    scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
  }

  function startJourney() {
    TS.Sound.init(); save(); TS.Controls.release();
    game = null; backTo = 'menu'; show('loading');
    const map = TS.MAPS[settings.map], spec = TS.TRAINS[settings.train];
    $('#load-title').text(map.name); $('#load-sub').text(spec.name + ' · ' + map.stations[0] + ' → ' + map.stations[3]);
    const tips = ['Start braking early: trains are heavy.', 'Press H to scare cattle off the line.', 'Never pass a red signal.', 'Stop with the loco nose at the STOP board.', 'Overshot a station? Stop, press X, and reverse.'];
    $('#load-tip').text('Tip: ' + tips[Math.floor(Math.random() * tips.length)]);
    const bar = $('#load-bar').css('width', '0%');
    let step = 0;
    const next = () => {
      step++;
      bar.css('width', Math.min(100, step * 25) + '%');
      if (step === 2) {
        const layout = TS.makeLayout(settings.map, settings.train);
        build(layout); world.fill(layout.start);
        game = new TS.Game(world, train, layout, UI);
        train.place(world, game.s);
        sky.configure(settings.time, settings.weather);
        rig.set('follow'); rig.snap(); oncomingWait = 14;
        $('#h-train').text(spec.name); $('#h-route').text(map.name);
        $('#h-max').text(spec.max); $('#view-name').text(TS.VIEW_NAMES.follow);
      }
      if (step < 5) setTimeout(next, 260); else { show('play'); game.ui.message('Doors closed. Press <b>W</b> (or the ▲ button) to depart ' + map.stations[0] + '.', 'info', 6); }
    };
    setTimeout(next, 120);
  }

  /* ---------- menus ---------- */
  function refreshPickers() {
    $('#train-cards').html(Object.entries(TS.TRAINS).map(([k, t]) => {
      const bar = (label, v) => '<div class="stat"><span>' + label + '</span><i><em style="width:' + Math.round(v * 100) + '%"></em></i></div>';
      return '<button class="card ' + (k === settings.train ? 'selected' : '') + '" data-train="' + k + '"><div class="icon">' + t.icon + '</div><h3>' + t.name + '</h3><p>' + t.desc + '</p>' +
        bar('Top ' + t.max, t.max / 320) + bar('Power', t.accel / 2.8) + bar('Brakes', t.brake / 3.4) + '<div class="mult">Score ×' + t.mult + '</div></button>';
    }).join(''));
    $('#map-cards').html(Object.entries(TS.MAPS).map(([k, m]) =>
      '<button class="card ' + (k === settings.map ? 'selected' : '') + '" data-map="' + k + '"><div class="icon">' + m.icon + '</div><h3>' + m.name + '</h3><p>' + m.desc + '</p><small>' + m.stations.join(' → ') + '</small></button>').join(''));
    $('#menu-choice').text(TS.TRAINS[settings.train].name + '  •  ' + TS.MAPS[settings.map].name);
  }
  function soundLabel() {
    $('.sound-btn').text(settings.sound ? '🔊 Sound On' : '🔇 Sound Off');
    $('#h-sound').text(settings.sound ? '🔊' : '🔇');
  }
  function pause() {
    if (screen === 'play' && game && game.state === 'running') { TS.Controls.release(); TS.Sound.silence(); show('pause'); }
    else if (screen === 'pause') show('play');
    else if (screen === 'settings' || screen === 'help') show(backTo);
  }

  function bindUI() {
    const C = TS.Controls;
    const actions = {
      play() { flow = 'play'; $('#train-next').text('Next: Choose Route →'); $('#map-next').text('Start Journey ▶'); show('trains'); },
      trains() { flow = null; $('#train-next').text('Done'); show('trains'); },
      maps() { flow = null; $('#map-next').text('Done'); show('maps'); },
      trainNext() { if (flow) show('maps'); else show('menu'); },
      mapNext() { if (flow) startJourney(); else show('menu'); },
      settings() { backTo = screen === 'pause' ? 'pause' : 'menu'; show('settings'); },
      help() { backTo = screen === 'pause' ? 'pause' : 'menu'; show('help'); },
      back() { show(screen === 'maps' && flow ? 'trains' : screen === 'settings' || screen === 'help' ? backTo : 'menu'); },
      sound() { TS.Sound.init(); settings.sound = TS.Sound.toggle(); soundLabel(); save(); },
      pause, resume() { show('play'); },
      restart() { if (game && ['play', 'pause', 'result'].includes(screen)) startJourney(); },
      menu() { attract(); show('menu'); },
      horn() { if (screen === 'play' && game) game.horn(); },
      emergency() { if (screen === 'play' && game) game.emergencyStop(); },
      reverse() { if (screen === 'play' && game) game.reverse(); },
      camera() { if (screen === 'play') { const v = rig.next(); $('#view-name').text(TS.VIEW_NAMES[v]); UI.message('📷 ' + TS.VIEW_NAMES[v], 'info', 1.5); } }
    };
    for (const k in actions) C.on(k, () => { if (!['horn', 'emergency'].includes(k)) TS.Sound.click(); actions[k](); });
    $(document).one('pointerdown keydown', () => TS.Sound.init());

    $('#train-cards').on('click', '.card', function () {
      settings.train = $(this).data('train'); save(); TS.Sound.init(); TS.Sound.click();
      scene.remove(train.group); train.dispose(); train = new TS.Train(settings.train); scene.add(train.group); train.place(world, demoS);
      refreshPickers();
    });
    $('#map-cards').on('click', '.card', function () {
      settings.map = $(this).data('map'); save(); TS.Sound.init(); TS.Sound.click();
      build(); demoS = 340; train.place(world, demoS); world.fill(demoS); rig.snap(); refreshPickers();
    });

    for (const k of ['quality', 'time', 'weather']) $('#set-' + k).val(settings[k]).on('change', function () {
      settings[k] = this.value; save();
      if (k === 'quality') { applyQuality(); if (world) world.quality = settings.quality; }
      else if (game) sky.configure(settings.time, settings.weather);
      else sky.configure(settings.time, settings.weather === 'dynamic' ? 'clear' : settings.weather);
    });
    $('#set-volume').val(settings.volume).on('input', function () { settings.volume = +this.value; TS.Sound.setVolume(settings.volume / 100); save(); });
    $('#set-hints').prop('checked', settings.hints).on('change', function () { settings.hints = this.checked; save(); });

    $win.on('resize', () => { camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth, window.innerHeight); });
    $(document).on('visibilitychange', () => { if (document.hidden && screen === 'play') pause(); });
  }

  /* ---------- HUD ---------- */
  function drawGauge(kmh, limit, max) {
    const c = gauge, W = 220, top = Math.ceil(max / 40) * 40 + 20, a0 = Math.PI * 0.75, span = Math.PI * 1.5;
    const ang = (v) => a0 + span * Math.min(1, v / top);
    c.clearRect(0, 0, W, W); c.save(); c.translate(W / 2, W / 2);
    c.lineWidth = 12; c.strokeStyle = 'rgba(255,255,255,.12)'; c.beginPath(); c.arc(0, 0, 92, a0, a0 + span); c.stroke();
    c.strokeStyle = kmh > limit + 5 ? '#ff4d4d' : '#35e0ff'; c.beginPath(); c.arc(0, 0, 92, a0, ang(kmh)); c.stroke();
    c.strokeStyle = '#ff4d4d'; c.lineWidth = 5; c.beginPath(); c.arc(0, 0, 103, ang(limit) - 0.03, ang(limit) + 0.03); c.stroke();
    c.fillStyle = '#9fb3c8'; c.font = '11px Rajdhani, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const step = top > 220 ? 40 : 20;
    for (let v = 0; v <= top; v += step) { const a = ang(v); c.fillText(v, Math.cos(a) * 72, Math.sin(a) * 72); }
    c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.moveTo(Math.cos(ang(kmh)) * 58, Math.sin(ang(kmh)) * 58); c.lineTo(Math.cos(ang(kmh)) * 86, Math.sin(ang(kmh)) * 86); c.stroke();
    c.fillStyle = '#fff'; c.font = 'bold 44px Orbitron, sans-serif'; c.fillText(Math.round(kmh), 0, 2);
    c.fillStyle = '#35e0ff'; c.font = 'bold 13px Rajdhani, sans-serif'; c.fillText('KM/H', 0, 32);
    c.restore();
  }

  let hudClock = 0;
  function updateHUD(dt) {
    if (msgTimer > 0) { msgTimer -= dt; if (msgTimer <= 0) $('#message').removeClass('show'); }
    hudClock -= dt;
    if (hudClock > 0) return;
    hudClock = 0.05;
    const kmh = game.v * 3.6, lim = game.limit(), st = game.nextStation(), sg = game.nextSignal();
    drawGauge(kmh, lim, train.spec.max);
    $('#h-speed').text(Math.round(kmh)); $('#h-limit').text(lim).parent().toggleClass('over', kmh > lim + 5);
    $('#h-dist').text((game.stats.distance / 1000).toFixed(2) + ' km'); $('#h-score').text(Math.round(game.score));
    $('#h-accel').css('height', game.throttle * 100 + '%');
    $('#h-brake').css('height', (game.emergency ? 100 : game.braking * 100) + '%');
    $('#h-dir').text((game.v < 0.1 ? '■ Stopped' : game.dir > 0 ? '▲ Forward' : '▼ Backward') + ' · ' + world.heading(game.s));
    const at = game.layout.stations.find((s) => Math.abs(s.mark - game.s) < 40 || (game.s > s.from && game.s < s.to));
    $('#h-station').text(at ? at.name : 'En route');
    $('#h-next').text(st ? st.name + ' · ' + (st.mark - game.s > 999 ? ((st.mark - game.s) / 1000).toFixed(2) + ' km' : Math.round(st.mark - game.s) + ' m') : 'Terminus');
    $('#h-signal').attr('class', sg ? sg.aspect : 'green');
    $('#h-signal-dist').text(sg ? Math.round(sg.s - game.s) + ' m' : 'clear');
    $('#h-clock').text(sky.label());
    $('#progress em').css('width', Math.max(0, Math.min(100, (game.s - game.layout.start) / (game.layout.end - game.layout.start) * 100)) + '%');
    $('#hint').text(settings.hints ? game.hint() : '');
    train.drawDash(kmh, lim, sg ? sg.aspect : 'green');
  }

  /* a train passing the other way on the second line */
  function updateOncoming(dt, frontS) {
    if (!oncoming) {
      oncomingWait -= dt;
      if (oncomingWait > 0) return;
      const keys = Object.keys(TS.TRAINS).filter((k) => k !== settings.train);
      const t = new TS.Train(keys[Math.floor(Math.random() * keys.length)]);
      t.spot.visible = false; scene.add(t.group);
      oncoming = { train: t, s: frontS + 750 };
    }
    const o = oncoming;
    o.s -= 22 * dt;
    o.train.place(world, o.s, 5.6, -1);
    o.train.update(22 * dt, sky.dark, clockTime, 0, 0);
    if (o.s + o.train.length < frontS - 220) { scene.remove(o.train.group); o.train.dispose(); oncoming = null; oncomingWait = 30 + Math.random() * 30; }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = last === null ? 0.016 : Math.min(0.05, (now - last) / 1000);
    last = now;
    const paused = screen === 'pause' || (backTo === 'pause' && (screen === 'settings' || screen === 'help'));
    if (!paused) clockTime += dt;
    const step = paused ? 0 : dt;
    let frontS, speed;
    if (game) {
      if (screen === 'play') game.update(dt, TS.Controls);
      frontS = game.s; speed = game.v;
      train.update(screen === 'play' && game.state === 'running' ? game.v * dt * game.dir : 0, sky.dark, clockTime, game.braking, game.throttle);
      if (game.boarding === null) train.wiper.rotation.z = sky.rain > 0.2 ? Math.sin(clockTime * 4) * 0.9 : -1.2;
    } else {
      speed = 16; demoS += speed * dt; frontS = demoS;
      train.update(speed * dt, sky.dark, clockTime, 0, 0.5);
    }
    train.place(world, frontS);
    world.update(frontS);
    if (step) updateOncoming(step, frontS);

    const drag = TS.Controls.drag; TS.Controls.drag = 0;
    if (game) { rig.yaw += drag; rig.update(dt, world, train, frontS, speed, screen === 'play' ? TS.Controls.look() : 0); }
    else {
      /* slow orbit around the train behind the menus */
      const side = screen === 'trains' ? 0.45 : 0.35;
      const a = Math.sin(clockTime * 0.12) * side + 0.75, r = screen === 'trains' ? 30 : 34;
      camera.position.set(world.x(frontS - 8) + Math.sin(a) * r, world.y(frontS) + 8, -(frontS - 8) - Math.cos(a) * r);
      camera.fov = camera.aspect < 1 ? 80 : 50; camera.updateProjectionMatrix();
      const low = screen === 'trains' || screen === 'maps' ? -5 : 1.5;
      rig.look.set(world.x(frontS - 14) - (screen === 'menu' && camera.aspect > 1.1 ? 8 : 0), world.y(frontS) + low, -(frontS - 14));
      camera.lookAt(rig.look);
      train.setCabView(false);
    }

    sky.update(step, camera, world.point(frontS - 20, 0, 0), settings.map);
    sky.tintBackdrop(world);
    world.animate(step, clockTime, camera, frontS, game && game.boarding);
    TS.Sound.update({ active: screen === 'play' && game && game.state === 'running', speed: speed * 1, max: train.spec.max / 3.6, throttle: game ? game.throttle : 0, braking: game ? game.braking : 0, emergency: game && game.emergency, rain: sky.rain, sound: train.spec.sound });
    if (game && !paused) updateHUD(dt);
    renderer.render(scene, camera);
  }

  $(function () {
    try {
      renderer = new T.WebGLRenderer({ canvas: document.getElementById('view'), antialias: true, powerPreference: 'high-performance' });
    } catch (e) {
      $('#fatal').show(); return;
    }
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.15, 2500);
    sky = new TS.Sky(scene, renderer);
    rig = new TS.CameraRig(camera);
    TS.Sound.enabled = settings.sound; TS.Sound.volume = settings.volume / 100;
    TS.Controls.init(); bindUI(); soundLabel(); applyQuality();
    attract(); show('menu');
    requestAnimationFrame(frame);
    /* handle for debugging in the browser console */
    TS.debug = () => ({ game, world, train, sky, rig, renderer, screen });
  });
})(window.TS = window.TS || {});
