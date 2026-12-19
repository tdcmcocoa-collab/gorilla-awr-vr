/* Procedural gorilla (no downloaded models), Gorilla-Tag style: big head, huge shoulders,
   long stretchy arms, NO legs (a floating torso with a rounded rump).
   Front of the gorilla is -Z, like three.js cameras.

   const g = createGorilla(THREE, { fur: 0x3b3b40 });
   scene.add(g.root);
   g.pose(headPos, headQuat, leftHand, rightHand, dt)   // hand = { pos, quat } or null
   g.setFur(0xaa5522);  g.setFirstPerson(true) hides your own head.
*/
(function (root) {
  'use strict';
  function createGorilla(THREE, opts) {
    opts = opts || {};
    const V3 = THREE.Vector3, UP = new V3(0, 1, 0);
    const group = new THREE.Group(); group.name = 'gorilla';

    // ---- materials ----
    const fur = new THREE.MeshStandardMaterial({ color: 0x3b3b40, roughness: 0.95 });
    const furDark = new THREE.MeshStandardMaterial({ color: 0x222226, roughness: 0.95 });
    const furLight = new THREE.MeshStandardMaterial({ color: 0x55555a, roughness: 0.95 });
    const skin = new THREE.MeshStandardMaterial({ color: 0x2b2220, roughness: 0.7 });
    const white = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.4 });
    const black = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.3 });
    function setFur(hex) {
      const c = new THREE.Color(hex);
      fur.color.copy(c);
      furDark.color.copy(c).multiplyScalar(0.55);
      furLight.color.copy(c).lerp(new THREE.Color(0xffffff), 0.22);
    }
    setFur(opts.fur !== undefined ? opts.fur : 0x3b3b40);

    const SPH = new THREE.SphereGeometry(1, 20, 14);
    const CYL = new THREE.CylinderGeometry(0.1, 0.075, 1, 12);   // +Y end is the thick one
    function ell(parent, mat, sx, sy, sz, x, y, z) {
      const m = new THREE.Mesh(SPH, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z);
      m.castShadow = false; parent.add(m); return m;
    }

    // ---- torso (no legs) ----
    const body = new THREE.Group(); group.add(body);
    ell(body, fur, 0.34, 0.38, 0.26, 0, 0, 0);               // chest
    ell(body, fur, 0.44, 0.2, 0.3, 0, 0.2, 0.02);            // shoulder hump
    ell(body, furDark, 0.3, 0.3, 0.25, 0, -0.33, 0.04);      // rump: ends the body, no legs
    ell(body, furLight, 0.26, 0.3, 0.05, 0, -0.18, -0.2);    // belly fur
    ell(body, skin, 0.2, 0.2, 0.05, 0, 0.1, -0.225);         // bare chest patch
    for (const s of [-1, 1]) ell(body, fur, 0.13, 0.13, 0.13, s * 0.36, 0.2, 0);   // shoulder balls

    // ---- head (origin = headset; eyes sit at the origin) ----
    const head = new THREE.Group(); group.add(head);
    const skull = new THREE.Group(); skull.position.set(0, -0.04, 0.145); head.add(skull);
    ell(skull, fur, 0.16, 0.15, 0.17, 0, 0, 0);                   // skull
    ell(skull, furDark, 0.075, 0.1, 0.15, 0, 0.13, 0.03);         // crest
    ell(skull, furDark, 0.17, 0.05, 0.07, 0, 0.055, -0.125);      // heavy brow ridge
    ell(skull, skin, 0.115, 0.1, 0.06, 0, -0.01, -0.135);         // bare face
    ell(skull, skin, 0.09, 0.07, 0.07, 0, -0.06, -0.165);         // muzzle
    ell(skull, furDark, 0.1, 0.06, 0.1, 0, -0.1, -0.1);           // jaw
    ell(skull, black, 0.012, 0.008, 0.01, -0.025, -0.045, -0.225);  // nostrils
    ell(skull, black, 0.012, 0.008, 0.01, 0.025, -0.045, -0.225);
    ell(skull, black, 0.04, 0.006, 0.01, 0, -0.1, -0.2);          // mouth line
    for (const s of [-1, 1]) {
      ell(skull, white, 0.026, 0.022, 0.02, s * 0.05, 0.03, -0.146);   // eyes
      ell(skull, black, 0.013, 0.013, 0.012, s * 0.05, 0.03, -0.162);
      ell(skull, skin, 0.03, 0.05, 0.02, s * 0.165, 0, 0.0);           // ears
    }

    // ---- arms: two stretchy segments between shoulder and hand ----
    const arms = [-1, 1].map(side => {
      const upper = new THREE.Mesh(CYL, fur), fore = new THREE.Mesh(CYL, fur);
      const elbow = new THREE.Mesh(SPH, fur); elbow.scale.setScalar(0.085);
      const fist = new THREE.Group();
      ell(fist, skin, 0.085, 0.075, 0.1, 0, 0, 0);
      for (let k = -1.5; k <= 1.5; k++) ell(fist, skin, 0.026, 0.026, 0.026, k * 0.03, 0.035, -0.085);   // knuckles
      ell(fist, skin, 0.03, 0.03, 0.045, side * -0.07, 0.0, -0.04);                                       // thumb
      group.add(upper, fore, elbow, fist);
      return { side, upper, fore, elbow, fist };
    });

    // ---- posing ----
    let bodyYaw = 0;
    const SHOULDER_Y = 0.2, SHOULDER_X = 0.36, L1 = 0.4, L2 = 0.42;
    const f = new V3(), sh = new V3(), hp = new V3(), dir = new V3(), mid = new V3(), pole = new V3(),
      el = new V3(), tmp = new V3(), q = new THREE.Quaternion();

    function seg(mesh, from, to, thickEnd) {          // stretch a unit cylinder from..to (thick end at `thickEnd`)
      dir.subVectors(thickEnd, from === thickEnd ? to : from);   // points toward the thick end
      const lenSeg = from.distanceTo(to) || 1e-4;
      mesh.position.addVectors(from, to).multiplyScalar(0.5);
      mesh.scale.set(1, lenSeg, 1);
      mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
    }

    function pose(headPos, headQuat, handL, handR, dt) {
      head.position.copy(headPos); head.quaternion.copy(headQuat);
      f.set(0, 0, -1).applyQuaternion(headQuat);
      if (Math.abs(f.x) + Math.abs(f.z) > 0.2) {      // not looking straight up/down
        let d = Math.atan2(-f.x, -f.z) - bodyYaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        bodyYaw += d * Math.min(1, (dt || 0.016) * 8);
      }
      body.position.set(headPos.x, headPos.y - 0.42, headPos.z);
      body.rotation.y = bodyYaw;

      const hands = [handL, handR];
      arms.forEach((a, i) => {
        sh.set(a.side * SHOULDER_X, SHOULDER_Y, 0).applyAxisAngle(UP, bodyYaw).add(body.position);
        const h = hands[i];
        if (h) { hp.copy(h.pos); a.fist.quaternion.copy(h.quat); }
        else { hp.set(a.side * 0.18, -0.7, -0.15).applyAxisAngle(UP, bodyYaw).add(sh); a.fist.quaternion.setFromAxisAngle(UP, bodyYaw); }
        a.fist.position.copy(hp);

        // two-bone IK, elbow bends down/out/back; arm stretches if the hand is out of reach
        const dist = sh.distanceTo(hp);
        dir.subVectors(hp, sh);
        if (dist < 1e-4) dir.set(0, -1, 0); else dir.multiplyScalar(1 / dist);
        if (dist >= L1 + L2 - 1e-3) {
          el.copy(sh).addScaledVector(dir, dist * L1 / (L1 + L2));
        } else {
          const aa = (L1 * L1 - L2 * L2 + dist * dist) / (2 * Math.max(dist, 1e-3));
          const hh = Math.sqrt(Math.max(L1 * L1 - aa * aa, 0));
          pole.set(a.side * 0.7, -1, 0.5).applyAxisAngle(UP, bodyYaw);
          pole.addScaledVector(dir, -pole.dot(dir));
          if (pole.lengthSq() < 1e-6) pole.set(a.side, 0, 0);
          pole.normalize();
          el.copy(sh).addScaledVector(dir, aa).addScaledVector(pole, hh);
        }
        a.elbow.position.copy(el);
        tmp.copy(sh);
        // upper arm: thick end at shoulder; forearm: thick end at elbow
        seg(a.upper, el, tmp, tmp);
        seg(a.fore, hp, el, el);
      });
    }

    function setFirstPerson(on) { head.visible = !on; }
    return { root: group, head, body, skull, pose, setFur, setFirstPerson, materials: { fur, furDark, furLight, skin } };
  }
  const api = { createGorilla };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.GorillaModel = api;
})(typeof window !== 'undefined' ? window : globalThis);
