// ===== Modal open/close =====
const openBtn = document.getElementById('openMapBtn');
const closeBtn = document.getElementById('closeMapBtn');
const modal = document.getElementById('mapModal');

let mapStarted = false;
openBtn.addEventListener('click', () => {
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  if (!mapStarted) {
    mapStarted = true;
    initMap();
  }
});
closeBtn.addEventListener('click', () => {
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
});

// ===== Info panel =====
const infoPanel = document.getElementById('infoPanel');
const infoTitle = document.getElementById('infoTitle');
const infoBody  = document.getElementById('infoBody');
document.getElementById('infoClose').addEventListener('click', () => {
  infoPanel.hidden = true;
});

// ===== 3D Map =====
let scene, camera, renderer, controls, raycaster, mouse;
let clock;
let regions = {}; // regionName -> group
let movingAgents = []; // animated "living things"

function initMap() {
  // Scene & camera
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87c7ff);

  const container = document.getElementById('mapContainer');
  const canvas = document.getElementById('mapCanvas');

  const w = container.clientWidth;
  const h = container.clientHeight;

  camera = new THREE.PerspectiveCamera(60, w / h, 0.1, 2000);
  camera.position.set(24, 20, 24);

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(w, h);

  // Lights
  scene.add(new THREE.AmbientLight(0xffffff, 0.6));
  const dir = new THREE.DirectionalLight(0xffffff, 0.9);
  dir.position.set(20, 30, 10);
  scene.add(dir);

  // Controls (match your request):
  // - scroll = zoom (wheel)
  // - LEFT drag = PAN/MOVE
  // - RIGHT drag = ROTATE
  controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 5;
  controls.maxDistance = 120;
  controls.screenSpacePanning = true;
  controls.mouseButtons = {
    LEFT: THREE.MOUSE.PAN,
    MIDDLE: THREE.MOUSE.DOLLY,
    RIGHT: THREE.MOUSE.ROTATE
  };

  // Ground
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 200),
    new THREE.MeshPhongMaterial({ color: 0x5aaa65 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.userData = { type: 'ground', title: 'Open Field', description: 'Community ground area.' };
  scene.add(ground);

  // Subdivide into two simple "regions"
  regions.north = new THREE.Group();
  regions.south = new THREE.Group();
  scene.add(regions.north, regions.south);

  // Region bounds (visual hint boxes)
  const regionBoxMat = new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, opacity: 0.3, transparent: true });

  const northBounds = new THREE.Mesh(new THREE.BoxGeometry(80, 0.2, 80), regionBoxMat);
  northBounds.position.set(-40, 0.1, -20);
  regions.north.add(northBounds);

  const southBounds = new THREE.Mesh(new THREE.BoxGeometry(80, 0.2, 80), regionBoxMat);
  southBounds.position.set(40, 0.1, 20);
  regions.south.add(southBounds);

  // Buildings + flags + one with a rotating “satellite”
  addDemoBuildings(regions.north, -60, -60, 'North Office');
  addDemoBuildings(regions.south,  20,  0,   'South Complex', true); // has satellite

  // Trees
  addTrees(regions.north, -80, -40, 12);
  addTrees(regions.south,   0,  40, 14);

  // Moving "living things" (simple agents)
  addAgents();

  // Picking
  raycaster = new THREE.Raycaster();
  mouse = new THREE.Vector2();
  renderer.domElement.addEventListener('pointerdown', onPointerDown);

  // Region selector
  document.getElementById('regionSelect').addEventListener('change', e => focusRegion(e.target.value));

  // Animate
  clock = new THREE.Clock();
  animate();

  // Resize
  window.addEventListener('resize', onResize);
  function onResize() {
    const w2 = container.clientWidth;
    const h2 = container.clientHeight;
    camera.aspect = w2 / h2;
    camera.updateProjectionMatrix();
    renderer.setSize(w2, h2);
  }
}

// --- Helpers ---
function addDemoBuildings(group, baseX, baseZ, labelPrefix = 'Building', withSatellite = false) {
  const buildingMat = new THREE.MeshPhongMaterial({ color: 0x4455ff });
  const flagMat     = new THREE.MeshPhongMaterial({ color: 0xff3344 });

  for (let i = 0; i < 5; i++) {
    const w = 3, d = 3, h = 3 + Math.random() * 6;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), buildingMat);
    mesh.position.set(
      baseX + Math.random() * 40,
      h / 2,
      baseZ + Math.random() * 40
    );
    mesh.castShadow = true;
    mesh.userData = {
      type: 'building',
      title: `${labelPrefix} ${i + 1}`,
      description: 'Public building. Click to view details, services, and legal guidance.'
    };
    group.add(mesh);

    // Flag pole
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2), flagMat);
    pole.position.set(mesh.position.x, h + 1, mesh.position.z);
    pole.userData = { type: 'flag', title: 'Flag', description: 'Flag indicating govt office / school / facility.' };
    group.add(pole);

    // Optional rotating “satellite dish” on first building of this group
    if (withSatellite && i === 0) {
      const sat = new THREE.Mesh(new THREE.TorusGeometry(1, 0.18, 12, 48), new THREE.MeshPhongMaterial({ color: 0xffe35a }));
      sat.position.set(mesh.position.x, h + 2.2, mesh.position.z);
      sat.userData = { type: 'satellite', title: 'Satellite', description: 'Comms/surveillance dish on roof.' };
      group.add(sat);

      // Spin it during animate()
      sat.userData.spin = true;
    }
  }
}

function addTrees(group, baseX, baseZ, count = 10) {
  const trunkMat = new THREE.MeshPhongMaterial({ color: 0x8b5a2b });
  const leafMat  = new THREE.MeshPhongMaterial({ color: 0x1e7f36 });

  for (let i = 0; i < count; i++) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.2, 10), trunkMat);
    const leaves = new THREE.Mesh(new THREE.SphereGeometry(0.9, 16, 12), leafMat);

    const x = baseX + Math.random() * 50;
    const z = baseZ + Math.random() * 50;

    trunk.position.set(x, 0.6, z);
    leaves.position.set(x, 1.6, z);

    trunk.userData = { type: 'tree', title: 'Tree', description: 'Local vegetation.' };
    leaves.userData = trunk.userData;

    group.add(trunk, leaves);
  }
}

function addAgents() {
  const agentMat = new THREE.MeshPhongMaterial({ color: 0xffffff });
  for (let i = 0; i < 6; i++) {
    const a = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12), agentMat);
    a.userData = { type: 'agent', title: 'Person', description: 'Moving citizen/animal for demo.' };
    // assign a simple circular path
    a.userData.radius = 8 + Math.random() * 6;
    a.userData.speed = 0.5 + Math.random() * 0.8;
    a.userData.center = new THREE.Vector3(
      (i < 3 ? -40 : 40),
      0.25,
      (i < 3 ? -20 : 20)
    );
    a.userData.theta = Math.random() * Math.PI * 2;
    a.position.copy(a.userData.center).add(new THREE.Vector3(Math.cos(a.userData.theta) * a.userData.radius, 0, Math.sin(a.userData.theta) * a.userData.radius));
    movingAgents.push(a);
    scene.add(a);
  }
}

function animate() {
  requestAnimationFrame(animate);
  const dt = clock.getDelta();

  // Spin any satellites
  scene.traverse(obj => {
    if (obj.userData && obj.userData.spin) obj.rotation.y += 0.9 * dt;
  });

  // Move agents
  movingAgents.forEach(a => {
    a.userData.theta += a.userData.speed * dt * 0.6;
    const x = a.userData.center.x + Math.cos(a.userData.theta) * a.userData.radius;
    const z = a.userData.center.z + Math.sin(a.userData.theta) * a.userData.radius;
    a.position.set(x, 0.25, z);
  });

  controls.update();
  renderer.render(scene, camera);
}

function onPointerDown(event) {
  // Convert pointer to NDC
  const rect = renderer.domElement.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  const y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  mouse.set(x, y);

  raycaster.setFromCamera(mouse, camera);
  // Intersect everything except the info panel
  const intersects = raycaster.intersectObjects(scene.children, true);
  if (intersects.length) {
    const hit = intersects[0].object;
    const data = hit.userData || {};
    if (data.title) {
      infoTitle.textContent = data.title;
      infoBody.textContent  = data.description || 'No description.';
      infoPanel.hidden = false;
    }
  }
}

// Focus/Filter regions (UI select)
function focusRegion(value) {
  if (value === 'all') {
    regions.north.visible = true;
    regions.south.visible = true;
    return;
  }
  regions.north.visible = (value === 'north');
  regions.south.visible = (value === 'south');
  // Reposition camera to better view the chosen region
  if (value === 'north') {
    camera.position.set(-20, 20, -20);
    controls.target.set(-40, 0, -20);
  } else if (value === 'south') {
    camera.position.set(20, 20, 20);
    controls.target.set(40, 0, 20);
  }
  controls.update();
}