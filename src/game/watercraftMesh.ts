import * as THREE from 'three';
import { HULL_SPECS, type WatercraftConfig } from '../types';

export interface WatercraftRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  handlebarPivot: THREE.Group;
  nozzlePivot: THREE.Group;
  riderGroup: THREE.Group;
  helmetGroup: THREE.Group;
  boostGlow: THREE.Mesh;
  dispose: () => void;
}

/**
 * Generates a crisp 1024x1024 procedural racing livery texture for the watercraft cowling & deck.
 */
function createLiveryTexture(
  config: WatercraftConfig,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // Rich metallic base coat with subtle directional shading
  ctx.fillStyle = config.primaryColor;
  ctx.fillRect(0, 0, 1024, 1024);

  const sheen = ctx.createLinearGradient(0, 0, 1024, 1024);
  sheen.addColorStop(0, 'rgba(255,255,255,0.18)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0.0)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.26)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 1024, 1024);

  // Side flank dark carbon panels for depth
  ctx.fillStyle = 'rgba(8, 15, 24, 0.42)';
  ctx.beginPath();
  ctx.moveTo(0, 240);
  ctx.lineTo(155, 360);
  ctx.lineTo(140, 880);
  ctx.lineTo(0, 960);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(1024, 240);
  ctx.lineTo(869, 360);
  ctx.lineTo(884, 880);
  ctx.lineTo(1024, 960);
  ctx.closePath();
  ctx.fill();

  // Decal styles
  ctx.fillStyle = config.accentColor;
  if (config.decalStyle === 'stripe') {
    ctx.fillRect(422, 0, 180, 1024);
    ctx.fillStyle = config.trimColor;
    ctx.fillRect(384, 0, 24, 1024);
    ctx.fillRect(616, 0, 24, 1024);
    // Thin speed pinstripes
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(366, 0, 8, 1024);
    ctx.fillRect(650, 0, 8, 1024);
  } else if (config.decalStyle === 'chevron') {
    for (let i = 0; i < 4; i++) {
      const y = 120 + i * 210;
      ctx.fillStyle = config.accentColor;
      ctx.beginPath();
      ctx.moveTo(64, y + 125);
      ctx.lineTo(512, y);
      ctx.lineTo(960, y + 125);
      ctx.lineTo(960, y + 195);
      ctx.lineTo(512, y + 72);
      ctx.lineTo(64, y + 195);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = config.trimColor;
      ctx.lineWidth = 10;
      ctx.stroke();
    }
    ctx.fillStyle = config.trimColor;
    ctx.fillRect(504, 0, 16, 1024);
  } else if (config.decalStyle === 'wave') {
    ctx.beginPath();
    ctx.moveTo(0, 340);
    ctx.bezierCurveTo(260, 180, 680, 520, 1024, 310);
    ctx.lineTo(1024, 650);
    ctx.bezierCurveTo(680, 820, 260, 490, 0, 680);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = config.trimColor;
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(0, 340);
    ctx.bezierCurveTo(260, 180, 680, 520, 1024, 310);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(0, 680);
    ctx.bezierCurveTo(260, 490, 680, 820, 1024, 650);
    ctx.stroke();
  } else {
    // Twill carbon weave + razor racing slash
    ctx.fillStyle = 'rgba(9, 15, 24, 0.48)';
    for (let y = 0; y < 1024; y += 20) {
      for (let x = 0; x < 1024; x += 20) {
        if (((x + y) / 20) % 2 === 0) {
          ctx.fillRect(x, y, 10, 10);
        }
      }
    }
    ctx.fillStyle = config.accentColor;
    ctx.beginPath();
    ctx.moveTo(0, 840);
    ctx.lineTo(1024, 210);
    ctx.lineTo(1024, 380);
    ctx.lineTo(0, 1010);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = config.trimColor;
    ctx.beginPath();
    ctx.moveTo(0, 800);
    ctx.lineTo(1024, 170);
    ctx.lineTo(1024, 198);
    ctx.lineTo(0, 828);
    ctx.closePath();
    ctx.fill();
  }

  // Simulated aero vent louver details on the bow shoulders
  ctx.fillStyle = 'rgba(8, 14, 22, 0.78)';
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(195, 260 + i * 26, 78, 12);
    ctx.fillRect(751, 260 + i * 26, 78, 12);
  }

  // Sponsor wordmark band near bow
  ctx.fillStyle = 'rgba(9, 19, 28, 0.72)';
  ctx.fillRect(332, 132, 360, 44);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 24px "Oxanium", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CRESTLINE GP · FACTORY', 512, 155);

  // Contoured race number medallion
  ctx.fillStyle = config.trimColor;
  ctx.beginPath();
  ctx.roundRect(356, 250, 312, 210, 28);
  ctx.fill();
  ctx.strokeStyle = '#09131c';
  ctx.lineWidth = 12;
  ctx.stroke();

  ctx.strokeStyle = config.accentColor;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(370, 264, 284, 182, 20);
  ctx.stroke();

  ctx.fillStyle = '#09131c';
  ctx.font = '800 132px "Oxanium", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(config.numberPlate).padStart(2, '0'), 512, 362);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.max(1, maxAnisotropy);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a high-contrast rider backplate texture for the racing PFD vest.
 */
function createBackplateTexture(
  config: WatercraftConfig,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0c1622';
  ctx.fillRect(0, 0, 256, 256);

  // Diagonal sport accent stripe
  ctx.fillStyle = config.accentColor;
  ctx.fillRect(0, 0, 256, 36);
  ctx.fillRect(0, 220, 256, 36);

  // White racing number bib
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.roundRect(36, 52, 184, 152, 18);
  ctx.fill();
  ctx.strokeStyle = config.primaryColor;
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.fillStyle = '#09131c';
  ctx.font = '800 94px "Oxanium", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(config.numberPlate).padStart(2, '0'), 128, 132);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  return tex;
}

/**
 * Generates a non-slip diamond Hydro-Turf deck mat texture.
 */
function createGripMatTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#141d27';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#243445';
  ctx.lineWidth = 2;
  for (let i = -128; i < 256; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + 128, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  return tex;
}

/**
 * Generates a glowing digital cockpit instrument cluster display.
 */
function createDashTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#050c14';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#0ea5e9';
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 244, 116);

  // RPM arc bars
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i < 7 ? '#22d3ee' : i < 10 ? '#facc15' : '#ef4444';
    ctx.fillRect(18 + i * 18, 22, 12, 22);
  }
  ctx.fillStyle = '#e0f2fe';
  ctx.font = 'bold 42px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('88 KN', 128, 84);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  return tex;
}

/**
 * Builds a high-detail pro racing 3D Jet Ski + Articulated Wave Racer Rider.
 * Oriented so +Z is forward (matching physics yaw = atan2(dx, dz)).
 */
export function buildWatercraftRig(
  config: WatercraftConfig,
  maxAnisotropy: number,
  isGhost = false
): WatercraftRig {
  const spec = HULL_SPECS[config.hullId];
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const scaleX = spec.beam / 1.18;
  const scaleZ = spec.length / 3.15;

  const disposables: { dispose: () => void }[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  const liveryTex = createLiveryTexture(config, maxAnisotropy);
  const backplateTex = createBackplateTexture(config, maxAnisotropy);
  const gripTex = createGripMatTexture(maxAnisotropy);
  const dashTex = createDashTexture(maxAnisotropy);
  disposables.push(liveryTex, backplateTex, gripTex, dashTex);

  const ghostOpacity = 0.42;

  // High-contrast PBR materials (clearcoat fiberglass, matte hydro-turf, brushed alloy, iridescent glass)
  const deckMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: liveryTex,
      roughness: 0.16,
      metalness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  const primaryPaintMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(config.primaryColor),
      roughness: 0.18,
      metalness: 0.18,
      clearcoat: 0.92,
      clearcoatRoughness: 0.12,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  const lowerHullMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(config.trimColor),
      roughness: 0.24,
      metalness: 0.1,
      clearcoat: 0.75,
      clearcoatRoughness: 0.18,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  const accentMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(config.accentColor),
      roughness: 0.2,
      metalness: 0.22,
      clearcoat: 0.85,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  const carbonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x161f2b,
      roughness: 0.45,
      metalness: 0.35,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  const rubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x121a24,
      roughness: 0.88,
      metalness: 0.04,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  const gripMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: gripTex,
      roughness: 0.92,
      metalness: 0.02,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  const seatMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x171f2a,
      roughness: 0.74,
      metalness: 0.06,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2ebf4,
      roughness: 0.14,
      metalness: 0.95,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  const visorMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0c2438,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.16,
      roughness: 0.06,
      metalness: 0.55,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: isGhost ? 0.35 : 0.9,
    })
  );

  const ledCyanMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.9,
      roughness: 0.25,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  const ledTailMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff6b6b,
      emissive: 0xef4444,
      emissiveIntensity: 0.85,
      roughness: 0.25,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  const dashMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: dashTex,
      emissiveMap: dashTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.65,
      roughness: 0.25,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  // =========================================================================
  // 1. Deep-V Lower Hull & Hydrodynamic Keel
  // =========================================================================
  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, 1.62);
  hullShape.bezierCurveTo(0.42, 1.25, 0.59, 0.45, 0.6, -0.35);
  hullShape.lineTo(0.55, -1.46);
  hullShape.lineTo(0.4, -1.52);
  hullShape.lineTo(-0.4, -1.52);
  hullShape.lineTo(-0.55, -1.46);
  hullShape.lineTo(-0.6, -0.35);
  hullShape.bezierCurveTo(-0.59, 0.45, -0.42, 1.25, 0, 1.62);

  const hullGeo = trackGeo(
    new THREE.ExtrudeGeometry(hullShape, {
      depth: 0.26,
      bevelEnabled: true,
      bevelThickness: 0.12,
      bevelSize: 0.06,
      bevelSegments: 4,
    })
  );
  hullGeo.rotateX(Math.PI / 2);
  hullGeo.translate(0, 0.23, 0);
  const hullMesh = new THREE.Mesh(hullGeo, lowerHullMat);
  hullMesh.scale.set(scaleX, 1, scaleZ);
  hullMesh.castShadow = !isGhost;
  hullMesh.receiveShadow = !isGhost;
  bodyGroup.add(hullMesh);

  // Deep-V lower keel ridge for realism when jumping waves
  const keelGeo = trackGeo(new THREE.ConeGeometry(0.24 * scaleX, 2.55 * scaleZ, 4));
  keelGeo.rotateX(Math.PI / 2);
  keelGeo.rotateZ(Math.PI / 4);
  keelGeo.scale(1.5, 0.55, 1);
  const keelMesh = new THREE.Mesh(keelGeo, carbonMat);
  keelMesh.position.set(0, -0.02, -0.05 * scaleZ);
  bodyGroup.add(keelMesh);

  // =========================================================================
  // 2. Sculpted Upper Cowling Deck + Raised Bow Hood + Aero Sponsons
  // =========================================================================
  const deckShape = new THREE.Shape();
  deckShape.moveTo(0, 1.54);
  deckShape.bezierCurveTo(0.36, 1.18, 0.51, 0.42, 0.52, -0.22);
  deckShape.lineTo(0.49, -1.39);
  deckShape.lineTo(-0.49, -1.39);
  deckShape.lineTo(-0.52, -0.22);
  deckShape.bezierCurveTo(-0.51, 0.42, -0.36, 1.18, 0, 1.54);

  const deckGeo = trackGeo(
    new THREE.ExtrudeGeometry(deckShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.09,
      bevelSize: 0.06,
      bevelSegments: 4,
    })
  );
  deckGeo.rotateX(Math.PI / 2);
  deckGeo.translate(0, 0.45, 0);
  const posAttr = deckGeo.attributes.position;
  const uvArr = new Float32Array(posAttr.count * 2);
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const pz = posAttr.getZ(i);
    uvArr[i * 2] = (px + 0.6) / 1.2;
    uvArr[i * 2 + 1] = 1 - (pz + 1.55) / 3.1;
  }
  deckGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));

  const deckMesh = new THREE.Mesh(deckGeo, deckMat);
  deckMesh.scale.set(scaleX, 1, scaleZ);
  deckMesh.castShadow = !isGhost;
  deckMesh.receiveShadow = !isGhost;
  bodyGroup.add(deckMesh);

  // Sculpted bow hood crest & twin intake cowls
  const hoodGeo = trackGeo(new THREE.ConeGeometry(0.42 * scaleX, 1.35 * scaleZ, 8));
  hoodGeo.rotateX(Math.PI / 2);
  hoodGeo.scale(1, 0.44, 1);
  const hoodMesh = new THREE.Mesh(hoodGeo, accentMat);
  hoodMesh.position.set(0, 0.55, 0.64 * scaleZ);
  hoodMesh.castShadow = !isGhost;
  bodyGroup.add(hoodMesh);

  const cowlBridgeGeo = trackGeo(new THREE.BoxGeometry(0.56 * scaleX, 0.22, 0.54 * scaleZ));
  const cowlBridge = new THREE.Mesh(cowlBridgeGeo, carbonMat);
  cowlBridge.position.set(0, 0.62, 0.36 * scaleZ);
  cowlBridge.rotation.x = 0.24;
  bodyGroup.add(cowlBridge);

  // Twin side air intakes + glowing bow LED nav strips
  const intakeGeo = trackGeo(new THREE.BoxGeometry(0.11 * scaleX, 0.12, 0.48 * scaleZ));
  const ledStripGeo = trackGeo(new THREE.BoxGeometry(0.035, 0.03, 0.62 * scaleZ));
  for (const side of [-1, 1]) {
    const intake = new THREE.Mesh(intakeGeo, carbonMat);
    intake.position.set(side * 0.36 * scaleX, 0.55, 0.46 * scaleZ);
    intake.rotation.y = side * -0.18;
    bodyGroup.add(intake);

    const led = new THREE.Mesh(ledStripGeo, ledCyanMat);
    led.position.set(side * 0.44 * scaleX, 0.43, 0.66 * scaleZ);
    led.rotation.y = side * -0.32;
    bodyGroup.add(led);
  }

  // Rear carving sponsons (hydro-wings flanking the stern)
  const sponsonGeo = trackGeo(new THREE.BoxGeometry(0.09, 0.14, 0.88 * scaleZ));
  for (const side of [-1, 1]) {
    const sponson = new THREE.Mesh(sponsonGeo, accentMat);
    sponson.position.set(side * 0.61 * scaleX, 0.2, -0.82 * scaleZ);
    sponson.rotation.z = side * 0.22;
    bodyGroup.add(sponson);
  }

  // Wrap-around rub-rails, hydro-turf footwells & stern boarding platform
  const railGeo = trackGeo(new THREE.BoxGeometry(0.075, 0.09, 2.38 * scaleZ));
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(railGeo, rubberMat);
    rail.position.set(side * 0.58 * scaleX, 0.27, -0.08 * scaleZ);
    bodyGroup.add(rail);
  }
  const footMatGeo = trackGeo(new THREE.BoxGeometry(0.24 * scaleX, 0.04, 1.52 * scaleZ));
  for (const side of [-1, 1]) {
    const foot = new THREE.Mesh(footMatGeo, gripMat);
    foot.position.set(side * 0.35 * scaleX, 0.47, -0.48 * scaleZ);
    bodyGroup.add(foot);
  }
  const sternDeck = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.86 * scaleX, 0.05, 0.34 * scaleZ)),
    gripMat
  );
  sternDeck.position.set(0, 0.47, -1.26 * scaleZ);
  bodyGroup.add(sternDeck);

  // Rear glowing LED taillight bar + racing tail wing
  const tailLight = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.46 * scaleX, 0.045, 0.05)),
    ledTailMat
  );
  tailLight.position.set(0, 0.52, -1.42 * scaleZ);
  bodyGroup.add(tailLight);

  // =========================================================================
  // 3. Smoked Aero Windscreen, Digital Dash Pod & Racing Saddle
  // =========================================================================
  const screenGeo = trackGeo(
    new THREE.CylinderGeometry(
      0.27 * scaleX,
      0.38 * scaleX,
      0.38,
      16,
      1,
      false,
      -Math.PI * 0.46,
      Math.PI * 0.92
    )
  );
  const screenMesh = new THREE.Mesh(screenGeo, visorMat);
  screenMesh.position.set(0, 0.75, 0.45 * scaleZ);
  screenMesh.rotation.x = -0.6;
  bodyGroup.add(screenMesh);

  // Digital LCD dash cluster angled toward the rider
  const dashHousing = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.26, 0.14, 0.07)),
    carbonMat
  );
  dashHousing.position.set(0, 0.77, 0.32 * scaleZ);
  dashHousing.rotation.x = -0.48;
  bodyGroup.add(dashHousing);

  const dashScreen = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.22, 0.105)),
    dashMat
  );
  dashScreen.position.set(0, 0.775, 0.283 * scaleZ);
  dashScreen.rotation.y = Math.PI;
  dashScreen.rotation.x = 0.48;
  bodyGroup.add(dashScreen);

  // Two-tier contoured racing saddle (front bolster + rear lumbar hump)
  const seatMainGeo = trackGeo(new THREE.CapsuleGeometry(0.19 * scaleX, 0.9 * scaleZ, 8, 14));
  seatMainGeo.rotateX(Math.PI / 2);
  seatMainGeo.scale(1.06, 0.74, 1);
  const seatMain = new THREE.Mesh(seatMainGeo, seatMat);
  seatMain.position.set(0, 0.61, -0.44 * scaleZ);
  seatMain.castShadow = !isGhost;
  bodyGroup.add(seatMain);

  const seatBolster = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.32 * scaleX, 0.11, 0.26 * scaleZ)),
    accentMat
  );
  seatBolster.position.set(0, 0.69, -0.92 * scaleZ);
  seatBolster.rotation.x = -0.35;
  bodyGroup.add(seatBolster);

  // Chrome rear grab bar / tow hoop
  const grabGeo = trackGeo(new THREE.TorusGeometry(0.24 * scaleX, 0.03, 8, 18, Math.PI));
  grabGeo.rotateX(Math.PI / 2);
  grabGeo.rotateZ(Math.PI);
  const grabMesh = new THREE.Mesh(grabGeo, chromeMat);
  grabMesh.position.set(0, 0.56, -1.24 * scaleZ);
  bodyGroup.add(grabMesh);

  // =========================================================================
  // 4. Articulated Steering Column, Crossbar Pad & Racing Handlebars
  // =========================================================================
  const handlebarPivot = new THREE.Group();
  handlebarPivot.position.set(0, 0.77, 0.24 * scaleZ);
  bodyGroup.add(handlebarPivot);

  const stemMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.055, 0.085, 0.3, 12)),
    carbonMat
  );
  stemMesh.rotation.x = -0.34;
  handlebarPivot.add(stemMesh);

  // Central crossbar pad
  const padGeo = trackGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.24, 10));
  padGeo.rotateZ(Math.PI / 2);
  const padMesh = new THREE.Mesh(padGeo, accentMat);
  padMesh.position.set(0, 0.15, -0.05);
  handlebarPivot.add(padMesh);

  const barGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.74, 12));
  barGeo.rotateZ(Math.PI / 2);
  const barMesh = new THREE.Mesh(barGeo, chromeMat);
  barMesh.position.set(0, 0.15, -0.06);
  handlebarPivot.add(barMesh);

  const gripGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.17, 12));
  gripGeo.rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(gripGeo, rubberMat);
    grip.position.set(side * 0.33, 0.15, -0.075);
    grip.rotation.y = side * -0.14;
    handlebarPivot.add(grip);

    const endCap = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.03, 10)),
      accentMat
    );
    endCap.rotation.z = Math.PI / 2;
    endCap.position.set(side * 0.42, 0.15, -0.085);
    handlebarPivot.add(endCap);
  }

  // =========================================================================
  // 5. Swiveling Chrome Jet-Pump Nozzle & Layered Turbo Afterburner Plume
  // =========================================================================
  const nozzlePivot = new THREE.Group();
  nozzlePivot.position.set(0, 0.19, -1.49 * scaleZ);
  bodyGroup.add(nozzlePivot);

  const nozzleShroud = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.145, 0.175, 0.22, 14)),
    carbonMat
  );
  nozzleShroud.rotation.x = Math.PI / 2;
  nozzleShroud.position.z = 0.06;
  nozzlePivot.add(nozzleShroud);

  const nozzleMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.105, 0.135, 0.3, 14)),
    chromeMat
  );
  nozzleMesh.rotation.x = Math.PI / 2;
  nozzlePivot.add(nozzleMesh);

  const boostGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const boostGlowGeo = trackGeo(new THREE.ConeGeometry(0.16, 1.15, 12));
  boostGlowGeo.rotateX(-Math.PI / 2);
  const boostGlow = new THREE.Mesh(boostGlowGeo, boostGlowMat);
  boostGlow.position.set(0, 0, -0.62);
  nozzlePivot.add(boostGlow);

  // =========================================================================
  // 6. Pro Articulated 3D Wave Racer Rider (Athletic Posture, PFD, Articulated Limbs, Full-Face Helmet)
  // =========================================================================
  const riderGroup = new THREE.Group();
  riderGroup.position.set(0, 0.72, -0.38 * scaleZ);
  bodyGroup.add(riderGroup);

  const wetsuitMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x111a24,
      roughness: 0.52,
      metalness: 0.08,
      clearcoat: 0.35, // wet neoprene sheen
      clearcoatRoughness: 0.35,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  const wetsuitTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(config.primaryColor),
      roughness: 0.42,
      metalness: 0.12,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  const vestBackMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: backplateTex,
      roughness: 0.55,
      metalness: 0.08,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  // Hips / seat base
  const pelvis = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.155, 12, 10)),
    wetsuitMat
  );
  pelvis.scale.set(1.15, 0.72, 0.95);
  pelvis.position.set(0, 0.05, -0.02);
  riderGroup.add(pelvis);

  // Sculpted upper torso leaning into athletic race tuck
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.1, 0.0);
  torsoGroup.rotation.x = 0.44;
  riderGroup.add(torsoGroup);

  // Wetsuit waist & chest core
  const waistMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.145, 0.125, 0.24, 12)),
    wetsuitMat
  );
  waistMesh.position.set(0, 0.14, 0);
  waistMesh.scale.set(1.18, 1, 0.78);
  torsoGroup.add(waistMesh);

  // Pro racing life vest (PFD) with sculpted chest + back panels + side buckle straps
  const chestVest = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.36, 0.34, 0.23)),
    accentMat
  );
  chestVest.position.set(0, 0.34, 0);
  chestVest.castShadow = !isGhost;
  torsoGroup.add(chestVest);

  // High-visibility numbered race bib on rider's back (faces chase camera!)
  const backBib = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.28, 0.28)),
    vestBackMat
  );
  backBib.position.set(0, 0.34, -0.118);
  backBib.rotation.y = Math.PI;
  torsoGroup.add(backBib);

  // Shoulder pads & collar guard
  const shoulderGeo = trackGeo(new THREE.SphereGeometry(0.085, 10, 10));
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Mesh(shoulderGeo, wetsuitTrimMat);
    shoulder.position.set(side * 0.21, 0.47, 0.01);
    shoulder.scale.set(1.05, 0.9, 1.0);
    torsoGroup.add(shoulder);

    // PFD shoulder strap
    const strap = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.06, 0.1, 0.25)),
      rubberMat
    );
    strap.position.set(side * 0.12, 0.51, 0);
    torsoGroup.add(strap);
  }

  // Neck brace collar
  const neckBrace = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.085, 0.032, 8, 14)),
    primaryPaintMat
  );
  neckBrace.rotation.x = Math.PI / 2;
  neckBrace.position.set(0, 0.55, 0.02);
  torsoGroup.add(neckBrace);

  // Articulated 2-segment arms (upper arm -> elbow -> forearm -> gloved hand on handlebar grip)
  const upperArmGeo = trackGeo(new THREE.CapsuleGeometry(0.052, 0.22, 6, 10));
  const forearmGeo = trackGeo(new THREE.CapsuleGeometry(0.045, 0.24, 6, 10));
  const elbowGeo = trackGeo(new THREE.SphereGeometry(0.054, 8, 8));
  const gloveGeo = trackGeo(new THREE.SphereGeometry(0.052, 8, 8));

  for (const side of [-1, 1]) {
    // Upper arm angled forward & outward from shoulder
    const upperArm = new THREE.Mesh(upperArmGeo, wetsuitMat);
    upperArm.position.set(side * 0.25, 0.37, 0.14);
    upperArm.rotation.set(0.95, side * -0.15, side * -0.22);
    upperArm.castShadow = !isGhost;
    riderGroup.add(upperArm);

    const elbow = new THREE.Mesh(elbowGeo, accentMat);
    elbow.position.set(side * 0.29, 0.28, 0.27);
    riderGroup.add(elbow);

    // Forearm reaching into the handlebar grip
    const forearm = new THREE.Mesh(forearmGeo, wetsuitTrimMat);
    forearm.position.set(side * 0.31, 0.25, 0.42);
    forearm.rotation.set(1.42, side * 0.08, side * 0.1);
    forearm.castShadow = !isGhost;
    riderGroup.add(forearm);

    const glove = new THREE.Mesh(gloveGeo, rubberMat);
    glove.scale.set(0.95, 0.85, 1.25);
    glove.position.set(side * 0.33, 0.22, 0.55);
    riderGroup.add(glove);
  }

  // Articulated 2-segment legs (thigh gripping saddle -> knee pad -> shin -> water-boot in footwell)
  const thighGeo = trackGeo(new THREE.CapsuleGeometry(0.072, 0.26, 6, 10));
  const shinGeo = trackGeo(new THREE.CapsuleGeometry(0.056, 0.26, 6, 10));
  const kneePadGeo = trackGeo(new THREE.SphereGeometry(0.068, 8, 8));
  const bootGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.09, 0.24));

  for (const side of [-1, 1]) {
    const thigh = new THREE.Mesh(thighGeo, wetsuitMat);
    thigh.position.set(side * 0.22, -0.02, 0.08);
    thigh.rotation.set(0.88, side * -0.18, side * -0.25);
    thigh.castShadow = !isGhost;
    riderGroup.add(thigh);

    const knee = new THREE.Mesh(kneePadGeo, accentMat);
    knee.position.set(side * 0.29, -0.09, 0.21);
    riderGroup.add(knee);

    const shin = new THREE.Mesh(shinGeo, wetsuitMat);
    shin.position.set(side * 0.32, -0.2, 0.07);
    shin.rotation.set(-0.68, 0, side * -0.08);
    riderGroup.add(shin);

    const boot = new THREE.Mesh(bootGeo, wetsuitTrimMat);
    boot.position.set(side * 0.34 * scaleX, -0.23, 0.01);
    riderGroup.add(boot);
  }

  // =========================================================================
  // 7. Sculpted Full-Face Marine/Moto Racing Helmet + Reflective Visor + Peak
  // =========================================================================
  const helmetGroup = new THREE.Group();
  helmetGroup.position.set(0, 0.67, 0.24);
  riderGroup.add(helmetGroup);

  const helmetMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(config.trimColor),
      roughness: 0.12,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  // Main helmet dome
  const helmetMesh = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.165, 18, 14)),
    helmetMat
  );
  helmetMesh.scale.set(0.94, 1.0, 1.15);
  helmetMesh.castShadow = !isGhost;
  helmetGroup.add(helmetMesh);

  // Aggressive motocross/PWC chin guard bar
  const chinGuard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.19, 0.085, 0.16)),
    primaryPaintMat
  );
  chinGuard.position.set(0, -0.065, 0.12);
  chinGuard.rotation.x = 0.22;
  helmetGroup.add(chinGuard);

  // Iridescent wrap-around visor goggles
  const helmetVisor = new THREE.Mesh(
    trackGeo(
      new THREE.SphereGeometry(
        0.16,
        14,
        10,
        -Math.PI * 0.4,
        Math.PI * 0.8,
        Math.PI * 0.3,
        Math.PI * 0.36
      )
    ),
    visorMat
  );
  helmetVisor.position.set(0, 0.015, 0.045);
  helmetGroup.add(helmetVisor);

  // Sun peak / aero brim over brow
  const peakMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.18, 0.022, 0.14)),
    accentMat
  );
  peakMesh.position.set(0, 0.135, 0.13);
  peakMesh.rotation.x = 0.26;
  helmetGroup.add(peakMesh);

  // Rear aerodynamic helmet spoiler fin (highly visible from chase camera!)
  const rearFin = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.14, 0.055, 0.13)),
    accentMat
  );
  rearFin.position.set(0, 0.095, -0.155);
  rearFin.rotation.x = -0.32;
  helmetGroup.add(rearFin);

  // Center racing crown stripe
  const helmetStripe = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.055, 0.06, 0.32)),
    primaryPaintMat
  );
  helmetStripe.position.set(0, 0.145, -0.01);
  helmetGroup.add(helmetStripe);

  return {
    root,
    bodyGroup,
    handlebarPivot,
    nozzlePivot,
    riderGroup,
    helmetGroup,
    boostGlow,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
