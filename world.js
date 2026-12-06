import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

export function createWorld(host, onMove) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9bc8e8);
  scene.fog = new THREE.Fog(0x9bc8e8, 28, 85);
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 150);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.replaceChildren(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xeaf6ff, 0x62745e, 2));
  const sun = new THREE.DirectionalLight(0xfff1d5, 2.4);
  sun.position.set(-8, 16, 7); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); scene.add(sun);
  const material = color => new THREE.MeshStandardMaterial({ color, roughness: .9 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), material(0x75ad78));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(13, 64), material(0xc9c7b8));
  plaza.rotation.x = -Math.PI / 2; plaza.position.y = .025; plaza.receiveShadow = true; scene.add(plaza);
  const path = new THREE.Mesh(new THREE.PlaneGeometry(5, 55), material(0xd8d0b7));
  path.rotation.x = -Math.PI / 2; path.position.set(0, .035, -23); scene.add(path);
  const crossPath = new THREE.Mesh(new THREE.PlaneGeometry(48, 4), material(0xd8d0b7));
  crossPath.rotation.x = -Math.PI / 2; crossPath.position.set(0, .04, -9); scene.add(crossPath);

  function building(x, z, w, h, d, color) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material(color));
    body.position.set(x, h / 2, z); body.castShadow = true; body.receiveShadow = true; scene.add(body);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * .78, h * .22, 4), material(0x604e68));
    roof.position.set(x, h + h * .11, z); roof.rotation.y = Math.PI / 4; roof.castShadow = true; scene.add(roof);
    const door = new THREE.Mesh(new THREE.BoxGeometry(w * .18, h * .38, .08), material(0x594a43));
    door.position.set(x, h * .19, z + d / 2 + .045); scene.add(door);
    for (let yy = 0; yy < 2; yy++) for (let xx of [-1, 1]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(w * .2, h * .16, .09), material(0xbde8f5));
      win.position.set(x + xx * w * .27, h * (.48 + yy * .27), z + d / 2 + .05); scene.add(win);
    }
  }
  building(-18, -18, 8, 8, 8, 0xf2b8a0); building(18, -19, 9, 11, 8, 0xf4d27d);
  building(-22, 5, 8, 10, 9, 0xa9c9ee); building(23, 4, 10, 8, 9, 0xc6a8e8);
  building(-17, 24, 10, 7, 8, 0xf0a9c4); building(18, 25, 9, 9, 9, 0x9bd9c2);
  for (let i = 0; i < 34; i++) {
    const a = i * 2.399, r = 17 + (i % 4) * 4, x = Math.cos(a) * r, z = Math.sin(a) * r - 5;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.18, .25, 1.8, 7), material(0x79543b));
    trunk.position.set(x, .9, z); trunk.castShadow = true; scene.add(trunk);
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15 + (i % 3) * .18, 1), material(i % 2 ? 0x398d65 : 0x55a878));
    crown.position.set(x, 2.35, z); crown.castShadow = true; scene.add(crown);
  }

  const player = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.48, .85, 4, 8), material(0x6655d9));
  body.position.y = 1.05; body.castShadow = true; player.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.38, 20, 16), material(0xffd4ad));
  head.position.y = 1.95; head.castShadow = true; player.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(.4, 16, 10, 0, Math.PI * 2, 0, Math.PI * .55), material(0x332b3a));
  hair.position.y = 2.08; player.add(hair);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x24212a });
  for (const x of [-.13, .13]) { const eye = new THREE.Mesh(new THREE.SphereGeometry(.035, 8, 8), eyeMat); eye.position.set(x, 1.98, .345); player.add(eye); }
  player.position.set(0, 0, 3); scene.add(player);

  const keys = new Set(), touch = new Set();
  addEventListener("keydown", e => { const k = e.key.toLowerCase(); if (["arrowup","arrowdown","arrowleft","arrowright"," "].includes(k)) e.preventDefault(); keys.add(k); });
  addEventListener("keyup", e => keys.delete(e.key.toLowerCase()));
  document.querySelectorAll("[data-move]").forEach(button => {
    const keyMap = { forward: "w", back: "s", left: "a", right: "d" };
    const key = keyMap[button.dataset.move];
    button.addEventListener("pointerdown", e => { e.preventDefault(); touch.add(key); button.setPointerCapture(e.pointerId); });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(type => button.addEventListener(type, () => touch.delete(key)));
  });
  let yaw = 0, dragging = false, lastX = 0;
  renderer.domElement.addEventListener("pointerdown", e => { dragging = true; lastX = e.clientX; renderer.domElement.setPointerCapture(e.pointerId); });
  renderer.domElement.addEventListener("pointerup", () => dragging = false);
  renderer.domElement.addEventListener("pointercancel", () => dragging = false);
  renderer.domElement.addEventListener("pointermove", e => { if (dragging) { yaw -= (e.clientX - lastX) * .005; lastX = e.clientX; } });

  let frame = 0;
  const clock = new THREE.Clock();
  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), .05);
    const has = k => keys.has(k) || touch.has(k);
    let forward = (has("w") || has("arrowup") ? 1 : 0) - (has("s") || has("arrowdown") ? 1 : 0);
    let side = (has("d") || has("arrowright") ? 1 : 0) - (has("a") || has("arrowleft") ? 1 : 0);
    if (forward || side) {
      const len = Math.hypot(forward, side); forward /= len; side /= len;
      const speed = 7 * dt;
      player.position.x += (side * Math.cos(yaw) + forward * Math.sin(yaw)) * speed;
      player.position.z += (side * Math.sin(yaw) - forward * Math.cos(yaw)) * speed;
      player.rotation.y = yaw + Math.atan2(side, forward);
      body.position.y = 1.05 + Math.sin(performance.now() * .012) * .06;
    } else body.position.y = 1.05;
    const desired = new THREE.Vector3(player.position.x + Math.sin(yaw) * 9, 6, player.position.z + Math.cos(yaw) * 9);
    camera.position.lerp(desired, .08);
    camera.lookAt(player.position.x, player.position.y + 1, player.position.z);
    if (++frame % 8 === 0) onMove({ x: player.position.x, y: player.position.z });
    renderer.render(scene, camera);
  }
  camera.position.set(0, 6, 10); animate();
  addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
  return { getPosition: () => ({ x: player.position.x, y: player.position.z }) };
}
