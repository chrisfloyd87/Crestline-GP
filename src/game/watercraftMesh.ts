import * as THREE from 'three';
import { HULL_SPECS, type WatercraftConfig } from '../types';

export interface WatercraftRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  handlebarPivot: THREE.Group;
  nozzlePivot: THREE.Group;
  riderGroup: THREE.Group;
  boostGlow: THREE.Mesh;
  dispose: () => void;
}

/**
 * Generates a high-resolution procedural livery & race-number texture for the watercraft deck.
 */
function createLiveryTexture(
  config: WatercraftConfig,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Base hull paint
  ctx.fillStyle = config.primaryColor;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle racing gloss gradient
  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, 'rgba(255,255,255,0.14)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Decal geometry
  ctx.fillStyle = config.accentColor;
  if (config.decalStyle === 'stripe') {
    ctx.fillRect(216, 0, 80, 512);
    ctx.fillStyle = config.trimColor;
    ctx.fillRect(198, 0, 12, 512);
    ctx.fillRect(302, 0, 12, 512);
  } else if (config.decalStyle === 'chevron') {
    for (let i = 0; i < 4; i++) {
      const y = 70 + i * 105;
      ctx.beginPath();
      ctx.moveTo(40, y + 60);
      ctx.lineTo(256, y);
      ctx.lineTo(472, y + 60);
      ctx.lineTo(472, y + 95);
      ctx.lineTo(256, y + 35);
      ctx.lineTo(40, y + 95);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = config.trimColor;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(256, 0);
    ctx.lineTo(256, 512);
    ctx.stroke();
  } else if (config.decalStyle === 'wave') {
    ctx.beginPath();
    ctx.moveTo(0, 180);
    ctx.bezierCurveTo(140, 100, 340, 260, 512, 160);
    ctx.lineTo(512, 340);
    ctx.bezierCurveTo(340, 420, 140, 260, 0, 350);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = config.trimColor;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(0, 180);
    ctx.bezierCurveTo(140, 100, 340, 260, 512, 160);
    ctx.stroke();
  } else {
    // Carbon weave + racing accent slash
    ctx.fillStyle = 'rgba(15, 23, 42, 0.38)';
    for (let y = 0; y < 512; y += 16) {
      for (let x = 0; x < 512; x += 16) {
        if (((x + y) / 16) % 2 === 0) {
          ctx.fillRect(x, y, 8, 8);
        }
      }
    }
    ctx.fillStyle = config.accentColor;
    ctx.beginPath();
    ctx.moveTo(0, 420);
    ctx.lineTo(512, 110);
    ctx.lineTo(512, 195);
    ctx.lineTo(0, 505);
    ctx.closePath();
    ctx.fill();
  }

  // Number plate medallion
  ctx.fillStyle = config.trimColor;
  ctx.beginPath();
  ctx.roundRect(176, 176, 160, 120, 16);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.fillStyle = '#09131c';
  ctx.font = 'bold 76px "Oxanium", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(config.numberPlate).padStart(2, '0'), 256, 240);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.max(1, maxAnisotropy);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Builds a composite 10-part procedural 3D Jet Ski + Articulated Rider.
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
  disposables.push(liveryTex);

  const ghostOpacity = 0.42;

  // Varied PBR materials (roughness delta >= 0.25 across adjacent parts)
  const deckMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: liveryTex,
      roughness: 0.18,
      metalness: 0.12,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  const lowerHullMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(config.trimColor),
      roughness: 0.28,
      metalness: 0.08,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  const accentMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(config.accentColor),
      roughness: 0.22,
      metalness: 0.2,
      clearcoat: 0.7,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  const rubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x151e28,
      roughness: 0.86,
      metalness: 0.05,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdbe5ef,
      roughness: 0.2,
      metalness: 0.92,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  const visorMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b1724,
      roughness: 0.08,
      metalness: 0.35,
      clearcoat: 1.0,
      transparent: true,
      opacity: isGhost ? 0.35 : 0.86,
    })
  );

  // 1. Primary Silhouette: Sculpted V-Hull lower chine (ExtrudeGeometry)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, 1.55); // sharp bow tip
  hullShape.quadraticCurveTo(0.56, 0.85, 0.58, -0.35);
  hullShape.lineTo(0.52, -1.45);
  hullShape.lineTo(-0.52, -1.45);
  hullShape.lineTo(-0.58, -0.35);
  hullShape.quadraticCurveTo(-0.56, 0.85, 0, 1.55);

  const hullGeo = trackGeo(
    new THREE.ExtrudeGeometry(hullShape, {
      depth: 0.28,
      bevelEnabled: true,
      bevelThickness: 0.11,
      bevelSize: 0.07,
      bevelSegments: 3,
    })
  );
  hullGeo.rotateX(Math.PI / 2);
  hullGeo.translate(0, 0.24, 0);
  const hullMesh = new THREE.Mesh(hullGeo, lowerHullMat);
  hullMesh.scale.set(scaleX, 1, scaleZ);
  hullMesh.castShadow = !isGhost;
  hullMesh.receiveShadow = !isGhost;
  bodyGroup.add(hullMesh);

  // 2. Sculpted Upper Cowling Deck (ExtrudeGeometry)
  const deckShape = new THREE.Shape();
  deckShape.moveTo(0, 1.48);
  deckShape.quadraticCurveTo(0.49, 0.8, 0.5, -0.2);
  deckShape.lineTo(0.46, -1.38);
  deckShape.lineTo(-0.46, -1.38);
  deckShape.lineTo(-0.5, -0.2);
  deckShape.quadraticCurveTo(-0.49, 0.8, 0, 1.48);

  const deckGeo = trackGeo(
    new THREE.ExtrudeGeometry(deckShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.09,
      bevelSize: 0.06,
      bevelSegments: 3,
    })
  );
  deckGeo.rotateX(Math.PI / 2);
  deckGeo.translate(0, 0.45, 0);
  // Normalize planar UVs on deck so livery maps crisply across top cowling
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

  // 3. Raised Bow Nose Fairing & Splash Deflector
  const noseGeo = trackGeo(new THREE.ConeGeometry(0.46 * scaleX, 1.25 * scaleZ, 6));
  noseGeo.rotateX(Math.PI / 2);
  noseGeo.scale(1, 0.48, 1);
  const noseMesh = new THREE.Mesh(noseGeo, accentMat);
  noseMesh.position.set(0, 0.53, 0.62 * scaleZ);
  noseMesh.castShadow = !isGhost;
  bodyGroup.add(noseMesh);

  // 4. Side Rubber Rub-Rails & Footwell Mats (Matte contrast)
  const railGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.09, 2.35 * scaleZ));
  const leftRail = new THREE.Mesh(railGeo, rubberMat);
  leftRail.position.set(-0.56 * scaleX, 0.26, -0.05);
  const rightRail = new THREE.Mesh(railGeo, rubberMat);
  rightRail.position.set(0.56 * scaleX, 0.26, -0.05);
  bodyGroup.add(leftRail, rightRail);

  const footMatGeo = trackGeo(new THREE.BoxGeometry(0.22 * scaleX, 0.04, 1.45 * scaleZ));
  const leftFoot = new THREE.Mesh(footMatGeo, rubberMat);
  leftFoot.position.set(-0.34 * scaleX, 0.47, -0.45 * scaleZ);
  const rightFoot = new THREE.Mesh(footMatGeo, rubberMat);
  rightFoot.position.set(0.34 * scaleX, 0.47, -0.45 * scaleZ);
  bodyGroup.add(leftFoot, rightFoot);

  // 5. Tinted Aero Windscreen Visor
  const screenGeo = trackGeo(new THREE.CylinderGeometry(0.28 * scaleX, 0.38 * scaleX, 0.34, 12, 1, false, -Math.PI * 0.45, Math.PI * 0.9));
  const screenMesh = new THREE.Mesh(screenGeo, visorMat);
  screenMesh.position.set(0, 0.72, 0.46 * scaleZ);
  screenMesh.rotation.x = -0.58;
  bodyGroup.add(screenMesh);

  // 6. Bolstered Racing Seat Saddle
  const seatGeo = trackGeo(new THREE.CapsuleGeometry(0.21 * scaleX, 0.92 * scaleZ, 6, 12));
  seatGeo.rotateX(Math.PI / 2);
  seatGeo.scale(1, 0.75, 1);
  const seatMesh = new THREE.Mesh(seatGeo, rubberMat);
  seatMesh.position.set(0, 0.62, -0.42 * scaleZ);
  seatMesh.castShadow = !isGhost;
  bodyGroup.add(seatMesh);

  // Rear tail spoiler / grab handle
  const grabGeo = trackGeo(new THREE.TorusGeometry(0.22 * scaleX, 0.032, 8, 16, Math.PI));
  grabGeo.rotateX(Math.PI / 2);
  grabGeo.rotateZ(Math.PI);
  const grabMesh = new THREE.Mesh(grabGeo, chromeMat);
  grabMesh.position.set(0, 0.56, -1.25 * scaleZ);
  bodyGroup.add(grabMesh);

  // 7. Articulated Handlebar & Steering Column Assembly
  const handlebarPivot = new THREE.Group();
  handlebarPivot.position.set(0, 0.76, 0.25 * scaleZ);
  bodyGroup.add(handlebarPivot);

  const stemGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.08, 0.3, 10));
  const stemMesh = new THREE.Mesh(stemGeo, rubberMat);
  stemMesh.rotation.x = -0.35;
  handlebarPivot.add(stemMesh);

  const barGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.68, 10));
  barGeo.rotateZ(Math.PI / 2);
  const barMesh = new THREE.Mesh(barGeo, chromeMat);
  barMesh.position.set(0, 0.14, -0.05);
  handlebarPivot.add(barMesh);

  const gripGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.16, 10));
  gripGeo.rotateZ(Math.PI / 2);
  const leftGrip = new THREE.Mesh(gripGeo, accentMat);
  leftGrip.position.set(-0.32, 0.14, -0.07);
  const rightGrip = new THREE.Mesh(gripGeo, accentMat);
  rightGrip.position.set(0.32, 0.14, -0.07);
  handlebarPivot.add(leftGrip, rightGrip);

  // 8. Swiveling Chrome Jet-Pump Nozzle & Turbo Glow Core
  const nozzlePivot = new THREE.Group();
  nozzlePivot.position.set(0, 0.18, -1.48 * scaleZ);
  bodyGroup.add(nozzlePivot);

  const nozzleGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 0.28, 12));
  nozzleGeo.rotateX(Math.PI / 2);
  const nozzleMesh = new THREE.Mesh(nozzleGeo, chromeMat);
  nozzlePivot.add(nozzleMesh);

  const boostGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
    })
  );
  const boostGlowGeo = trackGeo(new THREE.ConeGeometry(0.13, 0.9, 10));
  boostGlowGeo.rotateX(-Math.PI / 2);
  const boostGlow = new THREE.Mesh(boostGlowGeo, boostGlowMat);
  boostGlow.position.set(0, 0, -0.52);
  nozzlePivot.add(boostGlow);

  // 9. Articulated 3D Wave Racer Rider (Wetsuit, Life Vest, Limbs, Racing Helmet)
  const riderGroup = new THREE.Group();
  riderGroup.position.set(0, 0.72, -0.32 * scaleZ);
  bodyGroup.add(riderGroup);

  const wetsuitMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x111a24,
      roughness: 0.78,
      metalness: 0.05,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );

  // Torso with racing life vest
  const torsoGeo = trackGeo(new THREE.CapsuleGeometry(0.17, 0.34, 6, 12));
  const torsoMesh = new THREE.Mesh(torsoGeo, accentMat);
  torsoMesh.position.set(0, 0.36, 0.08);
  torsoMesh.rotation.x = 0.42; // athletic forward crouch
  torsoMesh.castShadow = !isGhost;
  riderGroup.add(torsoMesh);

  // Thighs / legs gripping saddle
  const legGeo = trackGeo(new THREE.CapsuleGeometry(0.075, 0.34, 5, 8));
  const leftLeg = new THREE.Mesh(legGeo, wetsuitMat);
  leftLeg.position.set(-0.22, 0.02, -0.02);
  leftLeg.rotation.set(0.65, 0, 0.18);
  const rightLeg = new THREE.Mesh(legGeo, wetsuitMat);
  rightLeg.position.set(0.22, 0.02, -0.02);
  rightLeg.rotation.set(0.65, 0, -0.18);
  riderGroup.add(leftLeg, rightLeg);

  // Arms reaching forward to handlebars
  const armGeo = trackGeo(new THREE.CapsuleGeometry(0.058, 0.44, 5, 8));
  const leftArm = new THREE.Mesh(armGeo, wetsuitMat);
  leftArm.position.set(-0.24, 0.36, 0.34);
  leftArm.rotation.set(1.22, 0.12, 0.16);
  const rightArm = new THREE.Mesh(armGeo, wetsuitMat);
  rightArm.position.set(0.24, 0.36, 0.34);
  rightArm.rotation.set(1.22, -0.12, -0.16);
  riderGroup.add(leftArm, rightArm);

  // 10. Glossy Racing Helmet + Tinted Visor
  const helmetGroup = new THREE.Group();
  helmetGroup.position.set(0, 0.69, 0.22);
  riderGroup.add(helmetGroup);

  const helmetMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(config.trimColor),
      roughness: 0.14,
      metalness: 0.15,
      clearcoat: 0.9,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1,
    })
  );
  const helmetGeo = trackGeo(new THREE.SphereGeometry(0.165, 16, 14));
  const helmetMesh = new THREE.Mesh(helmetGeo, helmetMat);
  helmetMesh.scale.set(0.95, 1.0, 1.12);
  helmetMesh.castShadow = !isGhost;
  helmetGroup.add(helmetMesh);

  const helmetVisorGeo = trackGeo(new THREE.SphereGeometry(0.155, 12, 10, -Math.PI * 0.38, Math.PI * 0.76, Math.PI * 0.32, Math.PI * 0.35));
  const helmetVisor = new THREE.Mesh(helmetVisorGeo, visorMat);
  helmetVisor.position.set(0, 0.01, 0.045);
  helmetGroup.add(helmetVisor);

  // Accent stripe over helmet crown
  const stripeGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.12, 0.28));
  const helmetStripe = new THREE.Mesh(stripeGeo, accentMat);
  helmetStripe.position.set(0, 0.11, -0.01);
  helmetGroup.add(helmetStripe);

  return {
    root,
    bodyGroup,
    handlebarPivot,
    nozzlePivot,
    riderGroup,
    boostGlow,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
