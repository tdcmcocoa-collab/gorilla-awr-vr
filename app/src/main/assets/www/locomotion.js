/* Arm-swing locomotion (Gorilla Tag style). Written from scratch, plain math, no three.js,
   so it can be unit-tested in Node. Rig only ever rotates around Y (yaw).

   How it works:
   - A hand that touches a surface "sticks" to that spot (its anchor) until you pull it away from the surface.
   - While a hand is stuck, the rig is moved every frame so the hand stays on its anchor.
     Moving your real hand = moving your body the opposite way.
   - When you let go you keep the speed you had (leap). Hands still on the ground = you stop.
   - Head and a lower "body" ball are solid: walls, floors and boxes push you out.
*/
(function (root) {
  'use strict';
  const G = 9.8, HAND_R = 0.06, HEAD_R = 0.2, BODY_R = 0.2, BODY_DROP = 0.35;
  const RELEASE = 0.015, MAX_V = 14, AIR_DRAG = 0.12, SLIDE = 5;

  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const len = a => Math.hypot(a[0], a[1], a[2]);
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const rotY = (v, yaw) => { const c = Math.cos(yaw), s = Math.sin(yaw); return [c * v[0] + s * v[2], v[1], -s * v[0] + c * v[2]]; };

  /* world = { groundY:number, boxes:[{min:[x,y,z], max:[x,y,z]}] }
     Returns the deepest overlap of a sphere (center p, radius r) with the world, or null. */
  function probe(world, p, r) {
    let best = null;
    const gd = world.groundY - (p[1] - r);
    if (gd > 0) best = { n: [0, 1, 0], depth: gd };
    for (const b of world.boxes) {
      const c = [clamp(p[0], b.min[0], b.max[0]), clamp(p[1], b.min[1], b.max[1]), clamp(p[2], b.min[2], b.max[2])];
      const d = sub(p, c), dist = len(d);
      let hit = null;
      if (dist > 1e-6) {
        if (dist < r) hit = { n: mul(d, 1 / dist), depth: r - dist };
      } else {                         // centre is inside the box: leave through the nearest face
        let axis = 0, exit = Infinity, sign = 1;
        for (let a = 0; a < 3; a++) {
          const lo = p[a] - b.min[a], hi = b.max[a] - p[a];
          if (lo < exit) { exit = lo; axis = a; sign = -1; }
          if (hi < exit) { exit = hi; axis = a; sign = 1; }
        }
        const n = [0, 0, 0]; n[axis] = sign; hit = { n, depth: exit + r };
      }
      if (hit && (!best || hit.depth > best.depth)) best = hit;
    }
    return best;
  }

  class Locomotion {
    constructor(world) {
      this.world = world;
      this.pos = [0, 0, 0];            // rig position in the world
      this.yaw = 0;                    // rig rotation around Y
      this.vel = [0, 0, 0];
      this.grounded = false;
      this.hands = [0, 1].map(() => ({ held: false, anchor: [0, 0, 0], n: [0, 1, 0] }));
    }
    toWorld(local) { return add(this.pos, rotY(local, this.yaw)); }
    get holding() { return this.hands.filter(h => h.held).length; }

    /* Turn by dYaw radians around the player's head, so you don't swing around the rig origin. */
    turn(dYaw, headLocal) {
      const before = this.toWorld(headLocal);
      this.yaw += dYaw;
      this.pos = add(this.pos, sub(before, this.toWorld(headLocal)));
    }

    /* headLocal / handsLocal[i]: tracked positions in the rig's own space (what three.js gives
       you as camera.position and grip.position). A null hand = controller not tracked. */
    update(dt, headLocal, handsLocal) {
      dt = Math.min(Math.max(dt, 1e-4), 0.05);
      let held = 0, corr = [0, 0, 0];
      for (let i = 0; i < 2; i++) {
        const h = this.hands[i], l = handsLocal[i];
        if (!l) { h.held = false; continue; }
        const wp = this.toWorld(l);
        if (h.held) {
          if (dot(sub(wp, h.anchor), h.n) > RELEASE) h.held = false;       // pulled away from the surface
          else { corr = add(corr, sub(h.anchor, wp)); held++; continue; }   // still stuck: drag the body
        }
        const hit = probe(this.world, wp, HAND_R);
        if (hit) {
          h.held = true; h.n = hit.n; h.anchor = add(wp, mul(hit.n, hit.depth));
          corr = add(corr, sub(h.anchor, wp)); held++;
        }
      }

      if (held) {
        const d = mul(corr, 1 / held);
        this.pos = add(this.pos, d);
        const s = mul(d, 1 / dt);
        this.vel = add(mul(this.vel, 0.5), mul(s, 0.5));      // smoothed, becomes your leap speed
        const sp = len(this.vel); if (sp > MAX_V) this.vel = mul(this.vel, MAX_V / sp);
      } else {
        this.vel[1] -= G * dt;
        const f = Math.exp(-(this.grounded ? SLIDE : AIR_DRAG) * dt);
        this.vel[0] *= f; this.vel[2] *= f;
        this.pos = add(this.pos, mul(this.vel, dt));
      }

      // solid head + body
      this.grounded = false;
      for (let it = 0; it < 3; it++) {
        const head = this.toWorld(headLocal);
        const balls = [[head, HEAD_R], [sub(head, [0, BODY_DROP, 0]), BODY_R]];
        for (const [c, r] of balls) {
          const hit = probe(this.world, c, r);
          if (!hit) continue;
          this.pos = add(this.pos, mul(hit.n, hit.depth));
          const into = dot(this.vel, hit.n);
          if (into < 0) this.vel = sub(this.vel, mul(hit.n, into));
          if (hit.n[1] > 0.6) this.grounded = true;
        }
      }
      return this;
    }
  }

  const api = { Locomotion, probe, HAND_R, HEAD_R, BODY_R, BODY_DROP };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Loco = api;
})(typeof window !== 'undefined' ? window : globalThis);
