/* camera.js - five smooth camera views */
(function (TS) {
  'use strict';
  const T = THREE;
  TS.VIEWS = ['follow', 'cab', 'side', 'front', 'cinematic'];
  TS.VIEW_NAMES = { follow: 'Follow Camera', cab: 'Driver Cabin', side: 'Side View', front: 'Front Camera', cinematic: 'Cinematic' };

  class CameraRig {
    constructor(camera) {
      this.camera = camera; this.view = 'follow'; this.blend = 1;
      this.from = { pos: new T.Vector3(), look: new T.Vector3(), fov: 60 };
      this.pos = new T.Vector3(); this.look = new T.Vector3();
      this.yaw = 0; this.shot = 0; this.shotTime = 0; this.anchor = new T.Vector3();
    }
    set(view) {
      this.from.pos.copy(this.camera.position); this.from.look.copy(this.look); this.from.fov = this.camera.fov;
      this.view = view; this.blend = 0; this.yaw = 0; this.shotTime = 0; this.shot = 0;
    }
    next() { this.set(TS.VIEWS[(TS.VIEWS.indexOf(this.view) + 1) % TS.VIEWS.length]); return this.view; }
    snap() { this.blend = 1; this.shotTime = 0; }

    update(dt, world, train, frontS, speed, lookInput) {
      this.yaw += lookInput * dt * 1.6;
      if (this.view === 'cab') this.yaw = Math.max(-1.4, Math.min(1.4, this.yaw));
      const pos = this.pos, look = this.look, head = world.yaw(frontS);
      let fov = 60;
      /* offset (right, up, back) from a track point, rotated by the look angle around a pivot */
      const orbit = (pivotS, right, up, back, lookAheadS, lookUp) => {
        world.point(lookAheadS, 0, lookUp, look);
        const pivot = world.point(pivotS, 0, 0);
        const v = new T.Vector3(right, up, back).applyAxisAngle(new T.Vector3(0, 1, 0), head + this.yaw);
        pos.copy(pivot).add(v);
        if (this.yaw) look.sub(pivot).applyAxisAngle(new T.Vector3(0, 1, 0), this.yaw * 0.6).add(pivot);
      };

      if (this.view === 'cab') {
        const loco = train.cars[0];
        loco.group.updateMatrixWorld();
        const z = -loco.len / 2 + 2.25;
        pos.set(-0.55, 3.2, z).applyMatrix4(loco.group.matrixWorld);
        look.set(-0.55 - Math.sin(this.yaw) * 30, 2.35, z - Math.cos(this.yaw) * 30).applyMatrix4(loco.group.matrixWorld);
        pos.y += Math.sin(performance.now() * 0.02) * Math.min(speed, 40) * 0.0002;
        fov = 68;
      } else if (this.view === 'follow') {
        orbit(frontS - 12, 7, 9.5, 27, frontS + 6, 2);
      } else if (this.view === 'side') {
        const mid = frontS - Math.min(train.length, 60) / 2;
        orbit(mid, 33, 6, 4, mid, 2.5); fov = 55;
      } else if (this.view === 'front') {
        orbit(frontS + 22, -6.5, 4.2, -6, frontS - 9, 2.5); fov = 52;
      } else {
        this.shotTime -= dt;
        const passed = this.shot === 0 && this.shotTime < 6 && this.anchor.z - (-(frontS - train.length)) > 45;
        if (this.shotTime <= 0 || passed) {
          this.shot = (this.shot + 1) % 4; this.shotTime = 8;
          const ahead = frontS + Math.max(35, speed * 3.5), side = Math.random() < 0.5 ? -13 : 17;
          world.point(ahead, side, 3 + Math.random() * 6, this.anchor);
          this.anchor.y = Math.max(this.anchor.y, world.groundY(ahead, side) + 2);
          this.blend = 1; // cinematic shots cut rather than sweep
        }
        if (this.shot === 0 || this.shot === 2) {
          if (this.shot === 2) { orbit(frontS - 4, -4.5, 1.2, -9, frontS - 14, 2.2); }
          else { pos.copy(this.anchor); world.point(frontS - 10, 0, 2.5, look); }
          fov = 48;
        } else if (this.shot === 1) {
          const a = this.shotTime * 0.22;
          orbit(frontS - 30, Math.cos(a) * 34, 17, Math.sin(a) * 40, frontS - 20, 2);
        } else {
          orbit(frontS - train.length - 10, -9, 7, 14, frontS - 20, 2);
        }
      }

      const cam = this.camera;
      if (this.blend < 1) {
        this.blend = Math.min(1, this.blend + dt / 1.1);
        const e = TS.util.smooth(0, 1, this.blend);
        cam.position.lerpVectors(this.from.pos, pos, e);
        cam.lookAt(new T.Vector3().lerpVectors(this.from.look, look, e));
        cam.fov = this.from.fov + (fov - this.from.fov) * e;
      } else {
        cam.position.copy(pos); cam.lookAt(look); cam.fov = fov;
      }
      /* widen on portrait screens */
      if (cam.aspect < 1) cam.fov = Math.min(95, cam.fov / Math.max(0.65, cam.aspect));
      cam.updateProjectionMatrix();
      train.setCabView(this.view === 'cab' && this.blend > 0.7);
    }
  }
  TS.CameraRig = CameraRig;
})(window.TS = window.TS || {});
