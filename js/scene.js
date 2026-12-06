// SteerNest 3D hero: stylised learner car on an endless glowing road
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function initScene(canvas) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x070a10, 14, 46);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 120);
  camera.position.set(7.5, 3.4, 8.5);

  // Lights
  scene.add(new THREE.HemisphereLight(0x9fb7ff, 0x0b0d12, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(6, 10, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -6; key.shadow.camera.right = 6;
  key.shadow.camera.top = 6; key.shadow.camera.bottom = -6;
  scene.add(key);
  const rim = new THREE.PointLight(0xc8ff3d, 40, 18);
  rim.position.set(-4, 2.5, -3);
  scene.add(rim);
  const warm = new THREE.PointLight(0xff9d3d, 18, 14);
  warm.position.set(4, 1.5, -6);
  scene.add(warm);

  // Ground + road
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x080b11, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(200, 100, 0x1b2333, 0x111722);
  grid.position.y = 0.002;
  scene.add(grid);

  const road = new THREE.Mesh(new THREE.PlaneGeometry(5, 200), new THREE.MeshStandardMaterial({ color: 0x141922, roughness: 0.55, metalness: 0.1 }));
  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.01;
  road.receiveShadow = true;
  scene.add(road);

  const edgeMat = new THREE.MeshBasicMaterial({ color: 0xc8ff3d });
  for (const x of [-2.45, 2.45]) {
    const e = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 200), edgeMat);
    e.rotation.x = -Math.PI / 2;
    e.position.set(x, 0.02, 0);
    scene.add(e);
  }

  // Lane dashes (instanced, scroll toward the camera)
  const DASHES = 40, GAP = 3;
  const dashes = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.12, 1.3), new THREE.MeshBasicMaterial({ color: 0xf4f6fb }), DASHES);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), one = new THREE.Vector3(1, 1, 1);
  const dashZ = Array.from({ length: DASHES }, (_, i) => -60 + i * GAP);
  scene.add(dashes);

  // Car
  const car = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color: 0xf2f4f7, metalness: 0.35, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 });
  const accent = new THREE.MeshPhysicalMaterial({ color: 0xc8ff3d, metalness: 0.2, roughness: 0.35, clearcoat: 1 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0c1220, metalness: 0.1, roughness: 0.05, transmission: 0, clearcoat: 1, opacity: 0.92, transparent: true });
  const tyre = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xb8c0cc, metalness: 0.9, roughness: 0.25 });

  const body = new THREE.Mesh(new RoundedBoxGeometry(2.0, 0.62, 4.1, 6, 0.26), paint);
  body.position.y = 0.62; body.castShadow = true;
  car.add(body);
  const cabin = new THREE.Mesh(new RoundedBoxGeometry(1.72, 0.6, 2.2, 6, 0.28), glass);
  cabin.position.set(0, 1.12, -0.15); cabin.castShadow = true;
  car.add(cabin);
  const roof = new THREE.Mesh(new RoundedBoxGeometry(1.6, 0.08, 1.7, 4, 0.04), paint);
  roof.position.set(0, 1.43, -0.2);
  car.add(roof);
  const stripe = new THREE.Mesh(new RoundedBoxGeometry(2.03, 0.1, 3.6, 3, 0.04), accent);
  stripe.position.set(0, 0.55, 0);
  car.add(stripe);

  // Roof sign with brand text
  const signTex = makeSignTexture();
  const sign = new THREE.Mesh(new RoundedBoxGeometry(1.15, 0.34, 0.42, 4, 0.08), [
    accent, accent, accent, accent,
    new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.35 }),
    new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.35 }),
  ]);
  sign.position.set(0, 1.66, -0.2);
  sign.rotation.y = Math.PI / 2;
  car.add(sign);

  // L plates
  const lTex = makeLPlateTexture();
  const lMat = new THREE.MeshBasicMaterial({ map: lTex });
  const lf = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), lMat);
  lf.position.set(0, 0.66, 2.07);
  car.add(lf);
  const lb = lf.clone(); lb.position.z = -2.07; lb.rotation.y = Math.PI;
  car.add(lb);

  // Lights
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff6d8 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2d4a });
  for (const x of [-0.7, 0.7]) {
    const h = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.1, 0.06, 2, 0.03), headMat);
    h.position.set(x, 0.74, 2.05); car.add(h);
    const t = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.1, 0.06, 2, 0.03), tailMat);
    t.position.set(x, 0.74, -2.05); car.add(t);
  }
  const beam = new THREE.SpotLight(0xfff3d1, 60, 22, 0.45, 0.6, 1.2);
  beam.position.set(0, 0.8, 2.1);
  beam.target.position.set(0, 0, 10);
  car.add(beam, beam.target);

  // Wheels
  const wheels = [];
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 32);
  const hubGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.3, 6);
  for (const [x, z] of [[-1, 1.3], [1, 1.3], [-1, -1.35], [1, -1.35]]) {
    const w = new THREE.Group();
    const t = new THREE.Mesh(wheelGeo, tyre); t.castShadow = true;
    const h = new THREE.Mesh(hubGeo, rimMat);
    w.add(t, h);
    w.rotation.z = Math.PI / 2;
    w.position.set(x, 0.36, z);
    car.add(w);
    wheels.push(w);
  }
  scene.add(car);

  // Glow under the car
  const glow = new THREE.Mesh(new THREE.CircleGeometry(2.6, 48), new THREE.MeshBasicMaterial({ color: 0xc8ff3d, transparent: true, opacity: 0.08 }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.015; glow.scale.set(1, 1.7, 1);
  scene.add(glow);

  // Floating instructor pins around the road
  const pins = [];
  const pinMat = new THREE.MeshStandardMaterial({ color: 0xc8ff3d, emissive: 0x6a9a00, emissiveIntensity: 0.6, metalness: 0.3, roughness: 0.3 });
  const pinMat2 = new THREE.MeshStandardMaterial({ color: 0xff9d3d, emissive: 0x8a3a00, emissiveIntensity: 0.6, metalness: 0.3, roughness: 0.3 });
  const pinPositions = [[-5, -4], [5.5, -9], [-6.5, -14], [6, 2], [-4.5, 4], [4, -18], [-7, -22]];
  pinPositions.forEach(([x, z], i) => {
    const g = new THREE.Group();
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 32, 16), i % 3 ? pinMat : pinMat2);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.6, 32), i % 3 ? pinMat : pinMat2);
    tip.rotation.x = Math.PI; tip.position.y = -0.38; head.position.y = 0.0;
    const hole = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 8), new THREE.MeshBasicMaterial({ color: 0x070a10 }));
    hole.position.z = 0.24;
    g.add(head, tip, hole);
    g.position.set(x, 1.4, z);
    g.userData.phase = i * 1.3;
    scene.add(g);
    pins.push(g);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.42, 40), new THREE.MeshBasicMaterial({ color: i % 3 ? 0xc8ff3d : 0xff9d3d, transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.03, z);
    scene.add(ring);
    g.userData.ring = ring;
  });

  // Traffic light
  const tl = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.2, 12), new THREE.MeshStandardMaterial({ color: 0x2a313d, metalness: 0.6, roughness: 0.4 }));
  pole.position.y = 1.6;
  const box = new THREE.Mesh(new RoundedBoxGeometry(0.42, 1.1, 0.36, 3, 0.08), new THREE.MeshStandardMaterial({ color: 0x151a22, roughness: 0.6 }));
  box.position.y = 3.3;
  tl.add(pole, box);
  const lamps = [0xff2d4a, 0xffb02e, 0xc8ff3d].map((c, i) => {
    const l = new THREE.Mesh(new THREE.CircleGeometry(0.12, 24), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.15 }));
    l.position.set(0, 3.62 - i * 0.32, 0.19);
    tl.add(l);
    return l;
  });
  tl.position.set(3.3, 0, -7);
  scene.add(tl);

  // Speed particles
  const P = 500;
  const pGeo = new THREE.BufferGeometry();
  const pos = new Float32Array(P * 3);
  for (let i = 0; i < P; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 40;
    pos[i * 3 + 1] = Math.random() * 8 + 0.2;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 80;
  }
  pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const particles = new THREE.Points(pGeo, new THREE.PointsMaterial({ color: 0xc8ff3d, size: 0.04, transparent: true, opacity: 0.6, depthWrite: false }));
  scene.add(particles);

  // Interaction
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener('pointermove', (e) => {
    pointer.tx = (e.clientX / innerWidth) * 2 - 1;
    pointer.ty = (e.clientY / innerHeight) * 2 - 1;
  }, { passive: true });

  let scrollK = 0;
  addEventListener('scroll', () => { scrollK = Math.min(1, scrollY / innerHeight); }, { passive: true });

  function resize() {
    const r = canvas.parentElement.getBoundingClientRect();
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / r.height;
    // keep car in frame on narrow screens
    camera.fov = r.width < 700 ? 50 : 36;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas.parentElement);
  resize();

  let visible = true, running = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);

  const clock = new THREE.Clock();
  let t = 0;
  function frame() {
    requestAnimationFrame(frame);
    if (!visible || !running) { clock.getDelta(); return; }
    const dt = Math.min(clock.getDelta(), 0.05);
    t += dt;
    const speed = reduce ? 0 : 9;

    for (let i = 0; i < DASHES; i++) {
      dashZ[i] -= speed * dt;
      if (dashZ[i] < -60) dashZ[i] += DASHES * GAP;
      m4.compose(new THREE.Vector3(0, 0.025, dashZ[i]), q, one);
      dashes.setMatrixAt(i, m4);
    }
    dashes.instanceMatrix.needsUpdate = true;

    const arr = pGeo.attributes.position.array;
    for (let i = 0; i < P; i++) {
      arr[i * 3 + 2] -= speed * 1.4 * dt;
      if (arr[i * 3 + 2] < -40) arr[i * 3 + 2] += 80;
    }
    pGeo.attributes.position.needsUpdate = true;

    wheels.forEach((w) => { w.children[0].rotation.y += speed * dt * 2.6; w.children[1].rotation.y += speed * dt * 2.6; });
    car.position.y = reduce ? 0 : Math.sin(t * 6) * 0.012;
    car.rotation.z = reduce ? 0 : Math.sin(t * 1.3) * 0.006;
    car.position.x = Math.sin(t * 0.4) * 0.25;
    glow.position.x = car.position.x;

    pins.forEach((p) => {
      p.position.y = 1.4 + Math.sin(t * 1.6 + p.userData.phase) * 0.18;
      p.rotation.y = t * 0.8 + p.userData.phase;
      const s = 1 + ((t * 0.7 + p.userData.phase) % 1) * 1.6;
      p.userData.ring.scale.set(s, s, s);
      p.userData.ring.material.opacity = 0.55 * (1 - ((t * 0.7 + p.userData.phase) % 1));
    });

    const phase = Math.floor((t / 2.2) % 3);
    lamps.forEach((l, i) => { l.material.opacity = i === phase ? 1 : 0.12; });

    pointer.x += (pointer.tx - pointer.x) * 0.05;
    pointer.y += (pointer.ty - pointer.y) * 0.05;
    const ang = 0.75 + pointer.x * 0.25 + scrollK * 0.9;
    const rad = 10.5 + scrollK * 3;
    camera.position.set(Math.sin(ang) * rad, 3.2 - pointer.y * 0.6 + scrollK * 2.5, Math.cos(ang) * rad);
    camera.lookAt(0, 0.9, -1.2);

    renderer.render(scene, camera);
  }
  frame();

  return {
    pause() { running = false; },
    resume() { running = true; clock.getDelta(); },
  };
}

function makeSignTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 160;
  const g = c.getContext('2d');
  g.fillStyle = '#0b0f17'; g.fillRect(0, 0, 512, 160);
  g.fillStyle = '#c8ff3d';
  g.font = '800 78px "Unbounded", "Arial Black", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('STEERNEST', 256, 84, 480);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeLPlateTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#e4002b';
  g.fillRect(34, 18, 22, 92);
  g.fillRect(34, 88, 62, 22);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
