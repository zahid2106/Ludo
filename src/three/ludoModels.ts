import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  OUTER_TRACK_COORDS,
  PLAYER_VISUALS,
  STAR_TRACK_INDICES,
  gridToWorldXZ,
} from '../game/ludoEngine.ts';
import type { PlayerColor } from '../game/types.ts';
import {
  createCheckeredBackdropTexture,
  createLudoBoardTexture,
  createRedDicePipTexture,
  createWalnutWoodTexture,
} from './boardTextures.ts';

export interface DisposableAssetGroup {
  group: THREE.Group;
  dispose: () => void;
}

export interface PawnMeshHandle {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  bodyMat: THREE.MeshPhysicalMaterial;
  haloMesh: THREE.Mesh;
  haloDiscMesh: THREE.Mesh;
  pointerMesh: THREE.Mesh;
  hitMesh: THREE.Mesh;
  color: PlayerColor;
  pawnId: number;
  dispose: () => void;
}

export interface DiceMeshHandle {
  group: THREE.Group;
  cubeGroup: THREE.Group;
  hitMesh: THREE.Mesh;
  haloMesh: THREE.Mesh;
  dispose: () => void;
}

export function createBoardAssembly(maxAnisotropy: number): DisposableAssetGroup {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const boardTex = createLudoBoardTexture(maxAnisotropy);
  const woodTex = createWalnutWoodTexture(maxAnisotropy);
  const backdropTex = createCheckeredBackdropTexture(maxAnisotropy);
  disposables.push(boardTex, woodTex, backdropTex);

  // 1. Wide checkered royal plum studio tabletop beneath the board
  const tableGeo = new THREE.PlaneGeometry(140, 140);
  const tableMat = new THREE.MeshStandardMaterial({
    map: backdropTex,
    roughness: 0.92,
    metalness: 0.04,
  });
  const tableMesh = new THREE.Mesh(tableGeo, tableMat);
  tableMesh.rotation.x = -Math.PI / 2;
  tableMesh.position.y = -0.45;
  tableMesh.receiveShadow = true;
  group.add(tableMesh);
  disposables.push(tableGeo, tableMat);

  // 2. Soft contact shadow ring beneath board frame
  const contactCanvas = document.createElement('canvas');
  contactCanvas.width = 256;
  contactCanvas.height = 256;
  const cCtx = contactCanvas.getContext('2d')!;
  const radGrad = cCtx.createRadialGradient(128, 128, 40, 128, 128, 126);
  radGrad.addColorStop(0, 'rgba(0,0,0,0.62)');
  radGrad.addColorStop(0.75, 'rgba(0,0,0,0.32)');
  radGrad.addColorStop(1, 'rgba(0,0,0,0)');
  cCtx.fillStyle = radGrad;
  cCtx.fillRect(0, 0, 256, 256);
  const contactTex = new THREE.CanvasTexture(contactCanvas);
  const contactGeo = new THREE.PlaneGeometry(19.8, 19.8);
  const contactMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.78,
  });
  const contactMesh = new THREE.Mesh(contactGeo, contactMat);
  contactMesh.rotation.x = -Math.PI / 2;
  contactMesh.position.y = -0.42;
  group.add(contactMesh);
  disposables.push(contactTex, contactGeo, contactMat);

  // 3. Beveled Walnut Outer Frame with hollow 15x15 cutout so board markings are 100% exposed
  const frameShape = new THREE.Shape();
  const fw = 8.22;
  const r = 0.62;
  frameShape.moveTo(-fw + r, -fw);
  frameShape.lineTo(fw - r, -fw);
  frameShape.quadraticCurveTo(fw, -fw, fw, -fw + r);
  frameShape.lineTo(fw, fw - r);
  frameShape.quadraticCurveTo(fw, fw, fw - r, fw);
  frameShape.lineTo(-fw + r, fw);
  frameShape.quadraticCurveTo(-fw, fw, -fw, fw - r);
  frameShape.lineTo(-fw, -fw + r);
  frameShape.quadraticCurveTo(-fw, -fw, -fw + r, -fw);

  const holeHalf = 7.51;
  const innerHole = new THREE.Path();
  innerHole.moveTo(-holeHalf, -holeHalf);
  innerHole.lineTo(-holeHalf, holeHalf);
  innerHole.lineTo(holeHalf, holeHalf);
  innerHole.lineTo(holeHalf, -holeHalf);
  innerHole.closePath();
  frameShape.holes.push(innerHole);

  const frameGeo = new THREE.ExtrudeGeometry(frameShape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  frameGeo.rotateX(-Math.PI / 2);
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    color: 0x6f4627,
    roughness: 0.45,
    metalness: 0.06,
  });
  const frameMesh = new THREE.Mesh(frameGeo, woodMat);
  // Local Y spans -0.05 .. +0.33 -> top of outer rim sits cleanly at y = +0.02
  frameMesh.position.y = -0.31;
  frameMesh.castShadow = true;
  frameMesh.receiveShadow = true;
  group.add(frameMesh);
  disposables.push(frameGeo, woodMat);

  // 4. Brushed Brass Corner Brackets & Trim (positioned cleanly outside the 15x15 board)
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xe3be62,
    metalness: 0.86,
    roughness: 0.22,
  });
  const bracketGeo = new THREE.BoxGeometry(1.35, 0.1, 0.22);
  const cornerOffsets = [
    [-7.55, -8.12, 0],
    [7.55, -8.12, 0],
    [-7.55, 8.12, 0],
    [7.55, 8.12, 0],
    [-8.12, -7.55, Math.PI / 2],
    [8.12, -7.55, Math.PI / 2],
    [-8.12, 7.55, Math.PI / 2],
    [8.12, 7.55, Math.PI / 2],
  ];
  for (const [bx, bz, rotY] of cornerOffsets) {
    const bMesh = new THREE.Mesh(bracketGeo, brassMat);
    bMesh.position.set(bx, 0.01, bz);
    bMesh.rotation.y = rotY;
    bMesh.castShadow = true;
    group.add(bMesh);
  }
  disposables.push(bracketGeo, brassMat);

  // 5. Main 15x15 Inlaid Ludo Surface Slab (top sits cleanly uncovered at y = 0.0)
  const boardGeo = new THREE.BoxGeometry(15.02, 0.26, 15.02);
  const boardSideMat = new THREE.MeshStandardMaterial({
    color: 0x2c1b10,
    roughness: 0.55,
  });
  const boardTopMat = new THREE.MeshStandardMaterial({
    map: boardTex,
    envMapIntensity: 0.0,
    roughness: 0.96,
    metalness: 0.0,
  });
  const boardMesh = new THREE.Mesh(boardGeo, [
    boardSideMat,
    boardSideMat,
    boardTopMat,
    boardSideMat,
    boardSideMat,
    boardSideMat,
  ]);
  boardMesh.position.y = -0.13; // top face at exactly y = 0.00
  boardMesh.receiveShadow = true;
  group.add(boardMesh);
  disposables.push(boardGeo, boardSideMat, boardTopMat);

  // 6. Raised Brass Star Studs on the 4 Star Safe Squares
  const studGeo = new THREE.CylinderGeometry(0.16, 0.2, 0.02, 5);
  const studMat = new THREE.MeshStandardMaterial({
    color: 0xe2b955,
    metalness: 0.85,
    roughness: 0.24,
  });
  for (const idx of STAR_TRACK_INDICES) {
    const coord = OUTER_TRACK_COORDS[idx];
    const { x, z } = gridToWorldXZ(coord, 1);
    const stud = new THREE.Mesh(studGeo, studMat);
    stud.position.set(x, 0.01, z);
    stud.receiveShadow = true;
    group.add(stud);
  }
  disposables.push(studGeo, studMat);

  // 7. Center Dice Landing Medallion (at 0, 0.012, 0)
  const centerRingGeo = new THREE.RingGeometry(0.48, 0.56, 36);
  const centerRingMat = new THREE.MeshStandardMaterial({
    color: 0xd4af5a,
    metalness: 0.85,
    roughness: 0.25,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const centerRing = new THREE.Mesh(centerRingGeo, centerRingMat);
  centerRing.rotation.x = -Math.PI / 2;
  centerRing.position.y = 0.012;
  group.add(centerRing);
  disposables.push(centerRingGeo, centerRingMat);

  return {
    group,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export function createPawnAssembly(color: PlayerColor, pawnId: number): PawnMeshHandle {
  const vis = PLAYER_VISUALS[color];
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const disposables: { dispose: () => void }[] = [];

  // 1. Dark velvet felt cushion base (grounded at y = 0)
  const feltGeo = new THREE.CylinderGeometry(0.35, 0.36, 0.045, 28);
  const feltMat = new THREE.MeshStandardMaterial({
    color: 0x161419,
    roughness: 0.94,
    metalness: 0.0,
  });
  const feltMesh = new THREE.Mesh(feltGeo, feltMat);
  feltMesh.position.y = 0.0225;
  feltMesh.castShadow = true;
  bodyGroup.add(feltMesh);
  disposables.push(feltGeo, feltMat);

  // 2. Stepped Staunton Chess Pawn Pedestal & Sweeping Concave Stem (LatheGeometry)
  const chessProfile = [
    new THREE.Vector2(0.0, 0.045),
    new THREE.Vector2(0.36, 0.045),
    new THREE.Vector2(0.36, 0.12),
    new THREE.Vector2(0.31, 0.16),
    new THREE.Vector2(0.32, 0.21),
    new THREE.Vector2(0.26, 0.27),
    new THREE.Vector2(0.18, 0.42),
    new THREE.Vector2(0.145, 0.62),
    new THREE.Vector2(0.24, 0.69),
    new THREE.Vector2(0.22, 0.73),
    new THREE.Vector2(0.13, 0.76),
    new THREE.Vector2(0.0, 0.76),
  ];
  const bodyGeo = new THREE.LatheGeometry(chessProfile, 32);
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(vis.hex),
    emissive: new THREE.Color(vis.darkHex),
    emissiveIntensity: 0.05,
    envMapIntensity: 0.34,
    roughness: 0.2,
    metalness: 0.04,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyGroup.add(bodyMesh);
  disposables.push(bodyGeo, bodyMat);

  // 3. Lower Stepped Gold Base Ring + Classic Chess Collar Disc
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf4cc62,
    emissive: new THREE.Color(0x6b4b08),
    emissiveIntensity: 0.22,
    metalness: 0.88,
    roughness: 0.22,
  });
  const baseRingGeo = new THREE.TorusGeometry(0.31, 0.026, 12, 28);
  const baseRing = new THREE.Mesh(baseRingGeo, goldMat);
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = 0.175;
  baseRing.castShadow = true;
  bodyGroup.add(baseRing);

  const collarGeo = new THREE.TorusGeometry(0.225, 0.036, 14, 28);
  const collarMesh = new THREE.Mesh(collarGeo, goldMat);
  collarMesh.rotation.x = Math.PI / 2;
  collarMesh.position.y = 0.71;
  collarMesh.castShadow = true;
  bodyGroup.add(collarMesh);

  // Crisp bright ivory neck ring beneath collar for classic chess contrast
  const ivoryMat = new THREE.MeshStandardMaterial({
    color: 0xfff8ea,
    emissive: new THREE.Color(0xfff4d6),
    emissiveIntensity: 0.16,
    roughness: 0.35,
    metalness: 0.05,
  });
  const ivoryNeckGeo = new THREE.TorusGeometry(0.16, 0.022, 10, 24);
  const ivoryNeck = new THREE.Mesh(ivoryNeckGeo, ivoryMat);
  ivoryNeck.rotation.x = Math.PI / 2;
  ivoryNeck.position.y = 0.64;
  bodyGroup.add(ivoryNeck);
  disposables.push(goldMat, baseRingGeo, collarGeo, ivoryMat, ivoryNeckGeo);

  // 4. Prominent Staunton Chess Orb Head (tall & clearly visible from top-down camera)
  const headGeo = new THREE.SphereGeometry(0.215, 26, 22);
  const headMesh = new THREE.Mesh(headGeo, bodyMat);
  headMesh.position.y = 0.89;
  headMesh.scale.set(1.0, 1.08, 1.0);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  bodyGroup.add(headMesh);
  disposables.push(headGeo);

  // 5. Royal Chess Crown Tip & Diadem Ring (reads cleanly from overhead mobile angle)
  const diademGeo = new THREE.TorusGeometry(0.115, 0.02, 10, 24);
  const diademMesh = new THREE.Mesh(diademGeo, goldMat);
  diademMesh.rotation.x = Math.PI / 2;
  diademMesh.position.y = 1.07;
  bodyGroup.add(diademMesh);

  const finialGeo = new THREE.SphereGeometry(0.062, 16, 14);
  const finialMesh = new THREE.Mesh(finialGeo, goldMat);
  finialMesh.position.y = 1.12;
  bodyGroup.add(finialMesh);
  disposables.push(diademGeo, finialGeo);

  // 6. Bold Selectable Golden Halo Ring + Floor Spotlight Disc
  const haloGeo = new THREE.RingGeometry(0.42, 0.62, 36);
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xffe866,
    transparent: true,
    opacity: 0.98,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.rotation.x = -Math.PI / 2;
  haloMesh.position.y = 0.032;
  haloMesh.visible = false;
  group.add(haloMesh);

  const discGeo = new THREE.CircleGeometry(0.46, 32);
  const discMat = new THREE.MeshBasicMaterial({
    color: 0xffe866,
    transparent: true,
    opacity: 0.36,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const haloDiscMesh = new THREE.Mesh(discGeo, discMat);
  haloDiscMesh.rotation.x = -Math.PI / 2;
  haloDiscMesh.position.y = 0.028;
  haloDiscMesh.visible = false;
  group.add(haloDiscMesh);

  // 7. Floating Overhead Selection Pointer Arrow (unmistakable movable pawn marker)
  const pointerGeo = new THREE.ConeGeometry(0.18, 0.34, 4);
  const pointerMat = new THREE.MeshBasicMaterial({
    color: 0xffe95a,
  });
  const pointerMesh = new THREE.Mesh(pointerGeo, pointerMat);
  pointerMesh.rotation.x = Math.PI; // point straight down at the chess piece
  pointerMesh.position.y = 1.56;
  pointerMesh.visible = false;
  group.add(pointerMesh);
  disposables.push(haloGeo, haloMat, discGeo, discMat, pointerGeo, pointerMat);

  // 8. Invisible simplified raycast hit cylinder (generous tap target for mobile)
  const hitGeo = new THREE.CylinderGeometry(0.46, 0.46, 1.45, 12);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.position.y = 0.72;
  hitMesh.layers.set(1);
  hitMesh.userData = { kind: 'pawn', color, pawnId };
  group.add(hitMesh);
  disposables.push(hitGeo, hitMat);

  return {
    group,
    bodyGroup,
    bodyMat,
    haloMesh,
    haloDiscMesh,
    pointerMesh,
    hitMesh,
    color,
    pawnId,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export function createDiceAssembly(maxAnisotropy: number): DiceMeshHandle {
  const group = new THREE.Group();
  const cubeGroup = new THREE.Group();
  group.add(cubeGroup);

  const disposables: { dispose: () => void }[] = [];

  // Smooth matte-satin warm-white rounded cube (no gold corners or borders)
  const coreSize = 0.72;
  const cornerRadius = 0.125;
  const coreGeo = new RoundedBoxGeometry(coreSize, coreSize, coreSize, 6, cornerRadius);
  const coreMat = new THREE.MeshPhysicalMaterial({
    color: 0xf2efe9,
    roughness: 0.44,
    metalness: 0.0,
    clearcoat: 0.12,
    clearcoatRoughness: 0.35,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.castShadow = true;
  coreMesh.receiveShadow = true;
  cubeGroup.add(coreMesh);
  disposables.push(coreGeo, coreMat);

  // Recessed vivid-red pip circles on all 6 faces
  const pipTex = createRedDicePipTexture(maxAnisotropy);
  const pipMat = new THREE.MeshPhysicalMaterial({
    map: pipTex,
    roughness: 0.22,
    metalness: 0.0,
    clearcoat: 0.55,
    clearcoatRoughness: 0.2,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const pipGeo = new THREE.CircleGeometry(0.054, 28);
  const singlePipGeo = new THREE.CircleGeometry(0.062, 28);
  disposables.push(pipTex, pipMat, pipGeo, singlePipGeo);

  const d = 0.158;
  const dx6 = 0.148;
  const dy6 = 0.168;
  const pipLayouts: Record<number, [number, number][]> = {
    1: [[0, 0]],
    2: [
      [-d, d],
      [d, -d],
    ],
    3: [
      [-d, d],
      [0, 0],
      [d, -d],
    ],
    4: [
      [-d, d],
      [d, d],
      [-d, -d],
      [d, -d],
    ],
    5: [
      [-d, d],
      [d, d],
      [0, 0],
      [-d, -d],
      [d, -d],
    ],
    6: [
      [-dx6, dy6],
      [dx6, dy6],
      [-dx6, 0],
      [dx6, 0],
      [-dx6, -dy6],
      [dx6, -dy6],
    ],
  };

  // Mapped so opposite sides sum to 7 and match getDiceEulerForValue:
  // +Y = 1, -Y = 6, +Z = 2, -Z = 5, +X = 3, -X = 4
  const faceOffset = coreSize / 2 + 0.0018;
  const faceSpecs: {
    val: number;
    pos: [number, number, number];
    rot: [number, number, number];
  }[] = [
    { val: 1, pos: [0, faceOffset, 0], rot: [-Math.PI / 2, 0, 0] },
    { val: 6, pos: [0, -faceOffset, 0], rot: [Math.PI / 2, 0, 0] },
    { val: 2, pos: [0, 0, faceOffset], rot: [0, 0, 0] },
    { val: 5, pos: [0, 0, -faceOffset], rot: [0, Math.PI, 0] },
    { val: 3, pos: [faceOffset, 0, 0], rot: [0, Math.PI / 2, 0] },
    { val: 4, pos: [-faceOffset, 0, 0], rot: [0, -Math.PI / 2, 0] },
  ];

  for (const spec of faceSpecs) {
    const faceGroup = new THREE.Group();
    faceGroup.position.set(...spec.pos);
    faceGroup.rotation.set(...spec.rot);
    const coords = pipLayouts[spec.val];
    const geo = spec.val === 1 ? singlePipGeo : pipGeo;
    for (const [px, py] of coords) {
      const pip = new THREE.Mesh(geo, pipMat);
      pip.position.set(px, py, 0);
      faceGroup.add(pip);
    }
    cubeGroup.add(faceGroup);
  }

  // Clickable halo beneath dice when ready to roll
  const haloGeo = new THREE.RingGeometry(0.56, 0.72, 36);
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xf7d560,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
  });
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.rotation.x = -Math.PI / 2;
  haloMesh.position.y = 0.02;
  haloMesh.visible = false;
  group.add(haloMesh);
  disposables.push(haloGeo, haloMat);

  // Invisible simplified raycast box
  const hitGeo = new THREE.BoxGeometry(1.15, 1.15, 1.15);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.position.y = 0.45;
  hitMesh.layers.set(1);
  hitMesh.userData = { kind: 'dice' };
  group.add(hitMesh);
  disposables.push(hitGeo, hitMat);

  // Rest dice cleanly on y = 0 (cube center at coreSize / 2)
  cubeGroup.position.y = coreSize / 2 + 0.015;

  return {
    group,
    cubeGroup,
    hitMesh,
    haloMesh,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

/**
 * Returns local Euler rotation that places the given face value (1..6) pointing straight +Y.
 */
export function getDiceEulerForValue(value: number): THREE.Euler {
  switch (value) {
    case 1:
      return new THREE.Euler(0, 0, 0);
    case 6:
      return new THREE.Euler(Math.PI, 0, 0);
    case 2:
      return new THREE.Euler(-Math.PI / 2, 0, 0);
    case 5:
      return new THREE.Euler(Math.PI / 2, 0, 0);
    case 3:
      return new THREE.Euler(0, 0, Math.PI / 2);
    case 4:
    default:
      return new THREE.Euler(0, 0, -Math.PI / 2);
  }
}

export interface DancingRobotHandle {
  group: THREE.Group;
  hipGroup: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArmGroup: THREE.Group;
  rightArmGroup: THREE.Group;
  leftLegGroup: THREE.Group;
  rightLegGroup: THREE.Group;
  floorGlowRing: THREE.Mesh;
  setWinnerColor: (color: PlayerColor) => void;
  dispose: () => void;
}

/**
 * Composite 10-part 3D Dancing Trophy Robot that pops onto the board center
 * and dances rhythmically to the Dhol beats when all 4 pawns reach home.
 */
export function createDancingRobotAssembly(): DancingRobotHandle {
  const group = new THREE.Group();
  group.visible = false;
  const disposables: { dispose: () => void }[] = [];

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xf7f8fc,
    roughness: 0.22,
    metalness: 0.35,
    clearcoat: 0.8,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xffc800,
    emissive: new THREE.Color(0xffc800),
    emissiveIntensity: 0.45,
    roughness: 0.28,
    metalness: 0.55,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf7cc56,
    emissive: new THREE.Color(0x6e4e05),
    emissiveIntensity: 0.25,
    metalness: 0.88,
    roughness: 0.2,
  });
  const darkJointMat = new THREE.MeshStandardMaterial({
    color: 0x262230,
    roughness: 0.6,
    metalness: 0.4,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x161422,
    emissive: new THREE.Color(0x00e5ff),
    emissiveIntensity: 0.8,
    roughness: 0.15,
  });
  disposables.push(bodyMat, accentMat, goldMat, darkJointMat, visorMat);

  // Spotlight dance floor glow ring
  const floorRingGeo = new THREE.RingGeometry(0.95, 1.32, 40);
  const floorRingMat = new THREE.MeshBasicMaterial({
    color: 0xffd740,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
  });
  const floorGlowRing = new THREE.Mesh(floorRingGeo, floorRingMat);
  floorGlowRing.rotation.x = -Math.PI / 2;
  floorGlowRing.position.y = 0.04;
  group.add(floorGlowRing);
  disposables.push(floorRingGeo, floorRingMat);

  // Hip root (bounces above y = 0)
  const hipGroup = new THREE.Group();
  hipGroup.position.y = 0.92;
  group.add(hipGroup);

  const pelvisGeo = new THREE.CylinderGeometry(0.36, 0.3, 0.24, 16);
  const pelvisMesh = new THREE.Mesh(pelvisGeo, darkJointMat);
  pelvisMesh.castShadow = true;
  hipGroup.add(pelvisMesh);
  disposables.push(pelvisGeo);

  // Left & Right Legs (pivoted at hip)
  const thighGeo = new THREE.CapsuleGeometry(0.12, 0.44, 6, 12);
  const bootGeo = new THREE.BoxGeometry(0.28, 0.18, 0.38);
  disposables.push(thighGeo, bootGeo);

  const makeLeg = (side: -1 | 1): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.24, -0.1, 0);
    const legMesh = new THREE.Mesh(thighGeo, bodyMat);
    legMesh.position.y = -0.34;
    legMesh.castShadow = true;
    const bootMesh = new THREE.Mesh(bootGeo, accentMat);
    bootMesh.position.set(0, -0.7, 0.05);
    bootMesh.castShadow = true;
    leg.add(legMesh, bootMesh);
    return leg;
  };

  const leftLegGroup = makeLeg(-1);
  const rightLegGroup = makeLeg(1);
  hipGroup.add(leftLegGroup, rightLegGroup);

  // Torso (sways & tilts on hip)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = 0.16;
  hipGroup.add(torsoGroup);

  const chestGeo = new THREE.BoxGeometry(0.86, 0.82, 0.56);
  const chestMesh = new THREE.Mesh(chestGeo, bodyMat);
  chestMesh.position.y = 0.44;
  chestMesh.castShadow = true;
  torsoGroup.add(chestMesh);

  // Glowing winner-colored chest equalizer plate
  const chestPlateGeo = new THREE.BoxGeometry(0.56, 0.42, 0.6);
  const chestPlate = new THREE.Mesh(chestPlateGeo, accentMat);
  chestPlate.position.y = 0.46;
  torsoGroup.add(chestPlate);

  // Gold shoulder belt/collar
  const chestTrimGeo = new THREE.TorusGeometry(0.32, 0.045, 10, 24);
  const chestTrim = new THREE.Mesh(chestTrimGeo, goldMat);
  chestTrim.rotation.x = Math.PI / 2;
  chestTrim.position.y = 0.88;
  torsoGroup.add(chestTrim);
  disposables.push(chestGeo, chestPlateGeo, chestTrimGeo);

  // Articulated Left & Right Arms
  const shoulderGeo = new THREE.SphereGeometry(0.14, 14, 12);
  const armGeo = new THREE.CapsuleGeometry(0.1, 0.46, 6, 12);
  const handGeo = new THREE.SphereGeometry(0.14, 14, 12);
  disposables.push(shoulderGeo, armGeo, handGeo);

  const makeArm = (side: -1 | 1): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.56, 0.72, 0);
    const shoulder = new THREE.Mesh(shoulderGeo, goldMat);
    const forearm = new THREE.Mesh(armGeo, bodyMat);
    forearm.position.set(0, -0.32, 0);
    forearm.castShadow = true;
    const hand = new THREE.Mesh(handGeo, accentMat);
    hand.position.set(0, -0.64, 0);
    arm.add(shoulder, forearm, hand);
    return arm;
  };

  const leftArmGroup = makeArm(-1);
  const rightArmGroup = makeArm(1);
  torsoGroup.add(leftArmGroup, rightArmGroup);

  // Head with Visor Eyes & Crown Antenna
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.96;
  torsoGroup.add(headGroup);

  const headGeo = new THREE.BoxGeometry(0.68, 0.54, 0.56);
  const headMesh = new THREE.Mesh(headGeo, bodyMat);
  headMesh.position.y = 0.28;
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  const visorGeo = new THREE.BoxGeometry(0.54, 0.2, 0.12);
  const visorMesh = new THREE.Mesh(visorGeo, visorMat);
  visorMesh.position.set(0, 0.3, 0.26);
  headGroup.add(visorMesh);

  // Twin glowing headphones/ears + crown antenna
  const earGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.1, 16);
  const leftEar = new THREE.Mesh(earGeo, goldMat);
  leftEar.rotation.z = Math.PI / 2;
  leftEar.position.set(-0.37, 0.28, 0);
  const rightEar = new THREE.Mesh(earGeo, goldMat);
  rightEar.rotation.z = Math.PI / 2;
  rightEar.position.set(0.37, 0.28, 0);

  const antennaStemGeo = new THREE.CylinderGeometry(0.03, 0.04, 0.28, 10);
  const antennaStem = new THREE.Mesh(antennaStemGeo, goldMat);
  antennaStem.position.set(0, 0.68, 0);
  const antennaOrbGeo = new THREE.SphereGeometry(0.09, 14, 12);
  const antennaOrb = new THREE.Mesh(antennaOrbGeo, accentMat);
  antennaOrb.position.set(0, 0.84, 0);

  headGroup.add(leftEar, rightEar, antennaStem, antennaOrb);
  disposables.push(headGeo, visorGeo, earGeo, antennaStemGeo, antennaOrbGeo);

  return {
    group,
    hipGroup,
    torsoGroup,
    headGroup,
    leftArmGroup,
    rightArmGroup,
    leftLegGroup,
    rightLegGroup,
    floorGlowRing,
    setWinnerColor: (color: PlayerColor) => {
      const hex = new THREE.Color(PLAYER_VISUALS[color].hex);
      accentMat.color.copy(hex);
      accentMat.emissive.copy(hex);
      visorMat.emissive.copy(hex);
      floorRingMat.color.copy(hex);
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export interface ConfettiBurstHandle {
  group: THREE.Group;
  spawnBurst: (originX: number, originY: number, originZ: number, count: number, speedScale?: number) => void;
  triggerShockwave: (colorHex: string) => void;
  update: (dt: number) => void;
  clear: () => void;
  dispose: () => void;
}

interface ConfettiParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  life: number;
  maxLife: number;
  scale: number;
}

/**
 * Reusable InstancedMesh 3D Confetti + Golden Expanding Shockwave Ring.
 */
export function createCelebrationEffectsAssembly(): ConfettiBurstHandle {
  const MAX_PARTICLES = 110;
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const shardGeo = new THREE.OctahedronGeometry(0.14, 0);
  const shardMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const instanced = new THREE.InstancedMesh(shardGeo, shardMat, MAX_PARTICLES);
  instanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  instanced.frustumCulled = false;

  const palette = [
    new THREE.Color('#FF1726'),
    new THREE.Color('#00C938'),
    new THREE.Color('#FFC800'),
    new THREE.Color('#006BFF'),
    new THREE.Color('#FFFFFF'),
    new THREE.Color('#FF4DF0'),
  ];
  const dummy = new THREE.Object3D();
  const particles: ConfettiParticle[] = [];

  for (let i = 0; i < MAX_PARTICLES; i++) {
    particles.push({
      active: false,
      x: 0,
      y: -10,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      vrx: 0,
      vry: 0,
      life: 0,
      maxLife: 1,
      scale: 0,
    });
    dummy.position.set(0, -10, 0);
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    instanced.setMatrixAt(i, dummy.matrix);
    instanced.setColorAt(i, palette[i % palette.length]);
  }
  instanced.instanceMatrix.needsUpdate = true;
  if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
  group.add(instanced);
  disposables.push(shardGeo, shardMat);

  // Golden expanding shockwave ring on board
  const waveGeo = new THREE.RingGeometry(0.45, 0.72, 40);
  const waveMat = new THREE.MeshBasicMaterial({
    color: 0xffdf5a,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
  });
  const waveMesh = new THREE.Mesh(waveGeo, waveMat);
  waveMesh.rotation.x = -Math.PI / 2;
  waveMesh.position.y = 0.04;
  waveMesh.visible = false;
  group.add(waveMesh);
  disposables.push(waveGeo, waveMat);

  let waveElapsed = 0;
  let waveActive = false;
  let cursor = 0;

  return {
    group,
    spawnBurst: (ox, oy, oz, count, speedScale = 1) => {
      for (let n = 0; n < count; n++) {
        const p = particles[cursor];
        cursor = (cursor + 1) % MAX_PARTICLES;
        const angle = Math.random() * Math.PI * 2;
        const radial = (1.6 + Math.random() * 4.4) * speedScale;
        p.active = true;
        p.x = ox;
        p.y = oy;
        p.z = oz;
        p.vx = Math.cos(angle) * radial;
        p.vy = (5.2 + Math.random() * 5.8) * speedScale;
        p.vz = Math.sin(angle) * radial;
        p.rx = Math.random() * Math.PI;
        p.ry = Math.random() * Math.PI;
        p.rz = Math.random() * Math.PI;
        p.vrx = (Math.random() - 0.5) * 14;
        p.vry = (Math.random() - 0.5) * 14;
        p.life = 0;
        p.maxLife = 1.35 + Math.random() * 0.75;
        p.scale = 0.85 + Math.random() * 0.9;
      }
    },
    triggerShockwave: (colorHex: string) => {
      waveActive = true;
      waveElapsed = 0;
      waveMesh.visible = true;
      waveMesh.scale.setScalar(0.5);
      waveMat.color.set(colorHex);
      waveMat.opacity = 0.95;
    },
    update: (dt: number) => {
      let anyUpdated = false;
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const p = particles[i];
        if (!p.active) continue;
        anyUpdated = true;
        p.life += dt;
        if (p.life >= p.maxLife || p.y < -0.2) {
          p.active = false;
          dummy.position.set(0, -10, 0);
          dummy.scale.setScalar(0);
          dummy.updateMatrix();
          instanced.setMatrixAt(i, dummy.matrix);
          continue;
        }

        p.vy -= 11.5 * dt;
        p.vx *= 1 - 0.45 * dt;
        p.vz *= 1 - 0.45 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.rx += p.vrx * dt;
        p.ry += p.vry * dt;

        const fade = 1 - Math.pow(p.life / p.maxLife, 2);
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.rx, p.ry, p.rz);
        dummy.scale.set(p.scale * fade, p.scale * 0.45 * fade, p.scale * fade);
        dummy.updateMatrix();
        instanced.setMatrixAt(i, dummy.matrix);
      }
      if (anyUpdated) {
        instanced.instanceMatrix.needsUpdate = true;
      }

      if (waveActive) {
        waveElapsed += dt;
        const t = Math.min(1, waveElapsed / 0.85);
        const s = 0.6 + t * 5.2;
        waveMesh.scale.set(s, s, 1);
        waveMat.opacity = (1 - t) * 0.92;
        if (t >= 1) {
          waveActive = false;
          waveMesh.visible = false;
        }
      }
    },
    clear: () => {
      waveActive = false;
      waveMesh.visible = false;
      for (let i = 0; i < MAX_PARTICLES; i++) {
        particles[i].active = false;
        dummy.position.set(0, -10, 0);
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        instanced.setMatrixAt(i, dummy.matrix);
      }
      instanced.instanceMatrix.needsUpdate = true;
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
