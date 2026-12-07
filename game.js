import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";

const canvas = document.getElementById("game");
const minimap = document.getElementById("minimap");
const mctx = minimap.getContext("2d");
const startScreen = document.getElementById("start-screen");
const startButton = document.getElementById("start-button");
const objectiveEl = document.getElementById("objective");
const districtEl = document.getElementById("district");
const moneyEl = document.getElementById("money");
const wantedEl = document.getElementById("wanted");
const speedEl = document.getElementById("speed");
const vehicleStatusEl = document.getElementById("vehicle-status");
const toastEl = document.getElementById("toast");

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07131d);
scene.fog = new THREE.FogExp2(0x07131d, 0.00115);

const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 1800);
camera.position.set(0, 8, 24);

const WORLD = 1800;
const ROAD = 54;
const BLOCK = 180;
const keys = {};
let running = false;
let money = 12450;
let wanted = 0;
let wantedTimer = 0;
let missionStage = 0;
let toastTimer = 0;
let yaw = Math.PI;
let pitch = 0.08;
let lastTime = performance.now();

const player = {
  position: new THREE.Vector3(900, 2.1, 960),
  velocity: new THREE.Vector3(),
  angle: 0,
  vehicle: null,
};

const cars = [];
const pedestrians = [];
const police = [];
const colliders = [];

function seeded(seed) {
  let value = seed % 2147483647;
  if (value <= 0) value += 2147483646;
  return () => (value = value * 16807 % 2147483647) / 2147483647;
}
const rand = seeded(6012);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(WORLD, WORLD),
  new THREE.MeshStandardMaterial({ color: 0x17282d, roughness: 0.95 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const hemi = new THREE.HemisphereLight(0x89b9dc, 0x10151a, 1.35);
scene.add(hemi);

const moon = new THREE.DirectionalLight(0xa8d9ff, 2);
moon.position.set(-400, 700, 250);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
moon.shadow.camera.left = -650;
moon.shadow.camera.right = 650;
moon.shadow.camera.top = 650;
moon.shadow.camera.bottom = -650;
scene.add(moon);

function box(x, y, z, sx, sy, sz, color, roughness = 0.85) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(sx, sy, sz),
    new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.08 })
  );
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildCity() {
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x252d31, roughness: 0.9 });
  for (let n = 0; n <= WORLD; n += BLOCK) {
    const roadX = box(n, 0.015, WORLD / 2, ROAD, 0.03, WORLD, 0x252d31);
    roadX.material = roadMat;
    scene.add(roadX);
    const roadZ = box(WORLD / 2, 0.018, n, WORLD, 0.03, ROAD, 0x252d31);
    roadZ.material = roadMat;
    scene.add(roadZ);

    for (let m = 0; m < WORLD; m += 24) {
      scene.add(box(n, 0.06, m, 0.22, 0.05, 8, 0xd1bca0));
      scene.add(box(m, 0.065, n, 8, 0.05, 0.22, 0xd1bca0));
    }
  }

  for (let bx = 90; bx < WORLD - 90; bx += BLOCK) {
    for (let bz = 90; bz < WORLD - 90; bz += BLOCK) {
      if (bx > 820 && bx < 1000 && bz > 880 && bz < 1060) continue;
      const count = rand() > 0.5 ? 2 : 1;
      for (let ix = 0; ix < count; ix++) {
        for (let iz = 0; iz < count; iz++) {
          const w = count === 1 ? 95 : 44;
          const d = count === 1 ? 95 : 44;
          const h = 35 + rand() * 90;
          const x = bx + ix * 56 - (count === 1 ? 0 : 25);
          const z = bz + iz * 56 - (count === 1 ? 0 : 25);
          const color = rand() > 0.5 ? 0x1d3542 : 0x263945;
          const building = box(x, h / 2, z, w, h, d, color);
          scene.add(building);
          colliders.push({ x, z, w: w / 2 + 3, d: d / 2 + 3 });

          for (let row = 8; row < h - 4; row += 11) {
            for (let px = x - w / 2 + 8; px < x + w / 2 - 4; px += 12) {
              if (rand() > 0.55) {
                const windowMesh = box(px, row, z + d / 2 + 0.06, 5, 3, 0.12,
                  rand() > 0.7 ? 0xffb66d : 0x63b7ca);
                windowMesh.castShadow = false;
                scene.add(windowMesh);
              }
            }
          }
        }
      }
    }
  }

  for (let n = 35; n < WORLD; n += 90) {
    for (const offset of [-27, 27]) {
      const lamp = new THREE.Group();
      const pole = box(n, 4.5, offset, 0.35, 9, 0.35, 0x1a2428);
      const bulb = box(n, 9.2, offset, 1.5, 0.25, 1.5, 0xffdd91);
      lamp.add(pole, bulb);
      scene.add(lamp);
    }
  }

  for (let i = 0; i < 24; i++) {
    const onXRoad = rand() > 0.5;
    const laneIndex = Math.floor(rand() * 9);
    const position = laneIndex * BLOCK + 108;
    const car = createCar(
      onXRoad ? 70 + rand() * (WORLD - 140) : position,
      onXRoad ? position : 70 + rand() * (WORLD - 140),
      ["#df4667", "#50b3c4", "#d7a62f", "#a48bd4", "#d8e3e4"][Math.floor(rand() * 5)]
    );
    car.userData.vertical = onXRoad ? false : true;
    car.userData.speed = 14 + rand() * 12;
    car.rotation.y = onXRoad ? (rand() > 0.5 ? 0 : Math.PI) : (rand() > 0.5 ? Math.PI / 2 : -Math.PI / 2);
    cars.push(car);
  }

  for (let i = 0; i < 32; i++) {
    const person = new THREE.Group();
    const body = box(0, 1.1, 0, 0.7, 1.8, 0.5, ["#e08072", "#73b3d1", "#91c887", "#b38bca"][Math.floor(rand() * 4)]);
    body.castShadow = true;
    person.add(body);
    person.position.set(70 + rand() * (WORLD - 140), 0, 70 + rand() * (WORLD - 140));
    person.userData.angle = rand() * Math.PI * 2;
    person.userData.timer = rand() * 4;
    scene.add(person);
    pedestrians.push(person);
  }
}

function createCar(x, z, color) {
  const car = new THREE.Group();
  const body = box(0, 0.75, 0, 3.4, 1.1, 6.2, color);
  const cabin = box(0, 1.65, -0.35, 2.8, 1.1, 3.2, 0x172732);
  const bumper = box(0, 0.55, -3.15, 3.2, 0.35, 0.25, 0x151a1c);
  car.add(body, cabin, bumper);
  car.position.set(x, 0, z);
  car.userData.angle = 0;
  car.userData.speed = 0;
  scene.add(car);
  return car;
}

buildCity();

const marker = new THREE.Mesh(
  new THREE.TorusGeometry(7, 0.7, 8, 32),
  new THREE.MeshBasicMaterial({ color: 0x54eaff })
);
marker.rotation.x = Math.PI / 2;
scene.add(marker);

const beacon = new THREE.PointLight(0x54eaff, 20, 40);
scene.add(beacon);

function missionMarker() {
  if (missionStage === 0) return new THREE.Vector3(1250, 2, 620);
  if (missionStage === 1) return new THREE.Vector3(360, 2, 1510);
  return new THREE.Vector3(900, 2, 960);
}

function collides(x, z, radius) {
  if (x < 8 || x > WORLD - 8 || z < 8 || z > WORLD - 8) return true;
  for (const collider of colliders) {
    if (Math.abs(x - collider.x) < collider.w + radius &&
        Math.abs(z - collider.z) < collider.d + radius) return true;
  }
  return false;
}

function moveObject(object, dx, dz, radius) {
  if (!collides(object.position.x + dx, object.position.z, radius)) object.position.x += dx;
  if (!collides(object.position.x, object.position.z + dz, radius)) object.position.z += dz;
}

function showToast(text) {
  toastEl.textContent = text;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 1800);
}

function enterVehicle() {
  if (player.vehicle) {
    player.vehicle = null;
    player.position.set(player.position.x + 5, 2.1, player.position.z + 5);
    vehicleStatusEl.textContent = "ON FOOT";
    showToast("Exited vehicle");
    return;
  }

  let nearest = null;
  let nearestDistance = 12;
  for (const car of cars) {
    const d = car.position.distanceTo(player.position);
    if (d < nearestDistance) {
      nearest = car;
      nearestDistance = d;
    }
  }

  if (nearest) {
    player.vehicle = nearest;
    wanted = 1;
    wantedTimer = 35;
    vehicleStatusEl.textContent = "STOLEN VEHICLE";
    showToast("Vehicle acquired");
  } else {
    showToast("No vehicle nearby");
  }
}

function interact() {
  if (missionStage < 2 && player.position.distanceTo(missionMarker()) < 18) {
    if (missionStage === 0) {
      missionStage = 1;
      money += 500;
      wanted = 2;
      wantedTimer = 28;
      objectiveEl.textContent = "Lose the patrol";
      showToast("Package secured — $500 earned");
    } else {
      missionStage = 2;
      money += 2500;
      wanted = 0;
      objectiveEl.textContent = "Explore NightHaven";
      showToast("Mission complete — $2,500 earned");
    }
  } else {
    showToast("Too far from the marker");
  }
}

function updatePlayer(dt) {
  if (keys.e) {
    keys.e = false;
    enterVehicle();
  }
  if (keys.k) {
    keys.k = false;
    interact();
  }

  if (player.vehicle) {
    const car = player.vehicle;
    const forward = keys.w || keys.arrowup;
    const backward = keys.s || keys.arrowdown;
    const left = keys.a || keys.arrowleft;
    const right = keys.d || keys.arrowright;
    if (forward) car.userData.speed += 28 * dt;
    if (backward) car.userData.speed -= 18 * dt;
    if (!forward && !backward) car.userData.speed *= Math.pow(0.982, dt * 60);
    car.userData.speed = THREE.MathUtils.clamp(car.userData.speed, -18, 54);
    if (Math.abs(car.userData.speed) > 1 && (left || right)) {
      car.rotation.y += (left ? -1 : 1) * 1.7 * dt * THREE.MathUtils.clamp(Math.abs(car.userData.speed) / 20, 0.4, 1);
    }

    const dx = -Math.sin(car.rotation.y) * car.userData.speed * dt;
    const dz = -Math.cos(car.rotation.y) * car.userData.speed * dt;
    if (!collides(car.position.x + dx, car.position.z + dz, 4.5)) {
      car.position.x += dx;
      car.position.z += dz;
    } else {
      car.userData.speed *= -0.25;
    }
    player.position.set(car.position.x, 2.1, car.position.z);
  } else {
    let dx = 0;
    let dz = 0;
    if (keys.w || keys.arrowup) dz -= 1;
    if (keys.s || keys.arrowdown) dz += 1;
    if (keys.a || keys.arrowleft) dx -= 1;
    if (keys.d || keys.arrowright) dx += 1;
    if (dx || dz) {
      const length = Math.hypot(dx, dz);
      dx /= length;
      dz /= length;
      const speed = keys.shift ? 22 : 13;
      const sin = Math.sin(yaw);
      const cos = Math.cos(yaw);
      const worldDx = (dx * cos - dz * sin) * speed * dt;
      const worldDz = (dz * cos + dx * sin) * speed * dt;
      moveObject({ position: player.position }, worldDx, worldDz, 1.1);
    }
  }

  if (player.vehicle) {
    yaw = player.vehicle.rotation.y + Math.PI;
  }
}

function updateTraffic(dt) {
  for (const car of cars) {
    if (car === player.vehicle) continue;
    const direction = car.rotation.y;
    car.position.x += Math.sin(direction) * car.userData.speed * dt;
    car.position.z += Math.cos(direction) * car.userData.speed * dt;
    if (car.position.x < 20 || car.position.x > WORLD - 20 ||
        car.position.z < 20 || car.position.z > WORLD - 20) {
      car.rotation.y += Math.PI;
    }
  }

  for (const person of pedestrians) {
    person.userData.timer -= dt;
    if (person.userData.timer <= 0) {
      person.userData.angle += (rand() - 0.5) * 2;
      person.userData.timer = 1 + rand() * 4;
    }
    const dx = Math.cos(person.userData.angle) * dt * 2;
    const dz = Math.sin(person.userData.angle) * dt * 2;
    if (!collides(person.position.x + dx, person.position.z + dz, 0.5)) {
      person.position.x += dx;
      person.position.z += dz;
    } else {
      person.userData.timer = 0;
    }
  }
}

function updatePolice(dt) {
  if (wanted > 0) {
    wantedTimer -= dt;
    if (wantedTimer <= 0) wanted = Math.max(0, wanted - 1);
  }

  while (police.length < wanted * 2) {
    const cop = createPolice();
    cop.position.set(
      THREE.MathUtils.clamp(player.position.x + (rand() - 0.5) * 500, 30, WORLD - 30),
      1.5,
      THREE.MathUtils.clamp(player.position.z + (rand() - 0.5) * 500, 30, WORLD - 30)
    );
    police.push(cop);
  }
  while (police.length > wanted * 2) scene.remove(police.pop());

  for (const cop of police) {
    const target = Math.atan2(player.position.x - cop.position.x, player.position.z - cop.position.z);
    cop.rotation.y = target;
    const speed = 10 + wanted * 2.5;
    const dx = Math.sin(target) * speed * dt;
    const dz = Math.cos(target) * speed * dt;
    if (!collides(cop.position.x + dx, cop.position.z + dz, 2.5)) {
      cop.position.x += dx;
      cop.position.z += dz;
    }
  }
}

function createPolice() {
  const cop = new THREE.Group();
  const body = box(0, 0.9, 0, 1.6, 1.8, 1, 0xe4edf0);
  const vest = box(0, 0.9, 0.52, 1.2, 1.2, 0.12, 0x315d91);
  cop.add(body, vest);
  scene.add(cop);
  return cop;
}

function updateCamera(dt) {
  if (player.vehicle) {
    const car = player.vehicle;
    const behind = new THREE.Vector3(
      Math.sin(car.rotation.y) * 16,
      9,
      Math.cos(car.rotation.y) * 16
    );
    const target = car.position.clone().add(behind);
    camera.position.lerp(target, 1 - Math.pow(0.01, dt));
    camera.lookAt(car.position.clone().add(new THREE.Vector3(0, 2, 0)));
  } else {
    const target = player.position.clone();
    target.y = 2.1;
    camera.position.lerp(target.clone().add(new THREE.Vector3(
      -Math.sin(yaw) * 0.1,
      7,
      -Math.cos(yaw) * 0.1
    )), 1 - Math.pow(0.001, dt));
    const look = target.clone();
    look.x -= Math.sin(yaw) * 30;
    look.z -= Math.cos(yaw) * 30;
    look.y += pitch * 12;
    camera.lookAt(look);
  }
}

function updateHud() {
  moneyEl.textContent = `$${money.toLocaleString("en-US")}`;
  wantedEl.textContent = wanted ? "★".repeat(wanted) : "";
  speedEl.textContent = player.vehicle ? Math.round(Math.abs(player.vehicle.userData.speed) * 3.6) : "0";
  districtEl.textContent =
    player.position.z < 540 ? "PORT NORTH" :
    player.position.z > 1320 ? "SOUTH MARKET" : "HARBOR DISTRICT";
}

function drawMinimap() {
  minimap.width = 190 * devicePixelRatio;
  minimap.height = 190 * devicePixelRatio;
  const size = 190;
  mctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  mctx.fillStyle = "#14252b";
  mctx.fillRect(0, 0, size, size);
  mctx.strokeStyle = "#52666a";
  mctx.lineWidth = 7;
  const scale = size / WORLD;
  for (let n = 0; n <= WORLD; n += BLOCK) {
    mctx.beginPath();
    mctx.moveTo(n * scale, 0);
    mctx.lineTo(n * scale, size);
    mctx.moveTo(0, n * scale);
    mctx.lineTo(size, n * scale);
    mctx.stroke();
  }

  const target = missionMarker();
  mctx.fillStyle = "#61eaff";
  mctx.beginPath();
  mctx.arc(target.x * scale, target.z * scale, 5, 0, Math.PI * 2);
  mctx.fill();

  mctx.fillStyle = "#ffed78";
  mctx.beginPath();
  mctx.arc(player.position.x * scale, player.position.z * scale, 4, 0, Math.PI * 2);
  mctx.fill();
}

window.addEventListener("keydown", (event) => {
  keys[event.key.toLowerCase()] = true;
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(event.key.toLowerCase())) {
    event.preventDefault();
  }
});
window.addEventListener("keyup", (event) => {
  keys[event.key.toLowerCase()] = false;
});

canvas.addEventListener("click", () => {
  if (running) canvas.requestPointerLock?.();
});
document.addEventListener("mousemove", (event) => {
  if (document.pointerLockElement === canvas) {
    yaw -= event.movementX * 0.002;
    pitch = THREE.MathUtils.clamp(pitch - event.movementY * 0.0015, -0.35, 0.45);
  }
});

window.addEventListener("resize", () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});

startButton.addEventListener("click", () => {
  running = true;
  startScreen.classList.add("hidden");
  canvas.requestPointerLock?.();
  showToast("Reach the cyan mission marker");
});

function animate(time) {
  const dt = Math.min((time - lastTime) / 1000, 0.033);
  lastTime = time;
  if (running) {
    updatePlayer(dt);
    updateTraffic(dt);
    updatePolice(dt);
    updateCamera(dt);
    updateHud();
  }

  const target = missionMarker();
  marker.position.set(target.x, 3 + Math.sin(time * 0.004) * 1.5, target.z);
  beacon.position.copy(marker.position);
  drawMinimap();
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

camera.position.set(900, 9, 984);
camera.lookAt(900, 2, 960);
requestAnimationFrame(animate);
