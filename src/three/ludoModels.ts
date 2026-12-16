import * as THREE from 'three';
import {
  OUTER_TRACK_COORDS,
  PLAYER_VISUALS,
  STAR_TRACK_INDICES,
  gridToWorldXZ,
} from '../game/ludoEngine.ts';
import type { PlayerColor } from '../game/types.ts';
import {
  createCheckeredBackdropTexture,
  createDiceFaceTexture,
  createLudoBoardTexture,
  createWalnutWoodTexture,
} from './boardTextures.ts';

export interface DisposableAssetGroup {
  group: THREE.Group;
  dispose: () => void;
}

export interface PawnMeshHandle {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  haloMesh: THREE.Mesh;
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
    emissive: new THREE.Color(0xffffff),
    emissiveMap: boardTex,
    emissiveIntensity: 0.38,
    roughness: 0.52,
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

  // 1. Felt underside pad (grounded at y = 0)
  const feltGeo = new THREE.CylinderGeometry(0.28, 0.29, 0.04, 24);
  const feltMat = new THREE.MeshStandardMaterial({
    color: 0x1e1d1c,
    roughness: 0.94,
    metalness: 0.0,
  });
  const feltMesh = new THREE.Mesh(feltGeo, feltMat);
  feltMesh.position.y = 0.02;
  feltMesh.castShadow = true;
  bodyGroup.add(feltMesh);
  disposables.push(feltGeo, feltMat);

  // 2. Sculpted Lathe body (weighted base + waist + flared shoulder)
  const profile = [
    new THREE.Vector2(0.0, 0.04),
    new THREE.Vector2(0.29, 0.04),
    new THREE.Vector2(0.29, 0.11),
    new THREE.Vector2(0.23, 0.16),
    new THREE.Vector2(0.16, 0.26),
    new THREE.Vector2(0.11, 0.44),
    new THREE.Vector2(0.14, 0.56),
    new THREE.Vector2(0.09, 0.61),
    new THREE.Vector2(0.0, 0.62),
  ];
  const bodyGeo = new THREE.LatheGeometry(profile, 28);
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(vis.hex),
    roughness: 0.22,
    metalness: 0.06,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyGroup.add(bodyMesh);
  disposables.push(bodyGeo, bodyMat);

  // 3. Brushed Brass Collar Ring around waist
  const collarGeo = new THREE.TorusGeometry(0.135, 0.024, 12, 24);
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0xdfb95a,
    metalness: 0.9,
    roughness: 0.2,
  });
  const collarMesh = new THREE.Mesh(collarGeo, collarMat);
  collarMesh.rotation.x = Math.PI / 2;
  collarMesh.position.y = 0.31;
  collarMesh.castShadow = true;
  bodyGroup.add(collarMesh);
  disposables.push(collarGeo, collarMat);

  // 4. Crowned Head Sphere Finial
  const headGeo = new THREE.SphereGeometry(0.165, 24, 20);
  const headMesh = new THREE.Mesh(headGeo, bodyMat);
  headMesh.position.y = 0.72;
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  bodyGroup.add(headMesh);
  disposables.push(headGeo);

  // 5. Gold crown pip on top of head
  const finialGeo = new THREE.SphereGeometry(0.045, 16, 12);
  const finialMesh = new THREE.Mesh(finialGeo, collarMat);
  finialMesh.position.y = 0.88;
  bodyGroup.add(finialMesh);
  disposables.push(finialGeo);

  // 6. Selectable glowing halo ring on floor (hidden unless legal move)
  const haloGeo = new THREE.RingGeometry(0.32, 0.43, 32);
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xffdf6b,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.rotation.x = -Math.PI / 2;
  haloMesh.position.y = 0.025;
  haloMesh.visible = false;
  group.add(haloMesh);
  disposables.push(haloGeo, haloMat);

  // 7. Invisible simplified raycast hit cylinder
  const hitGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.98, 12);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.position.y = 0.49;
  hitMesh.layers.set(1);
  hitMesh.userData = { kind: 'pawn', color, pawnId };
  group.add(hitMesh);
  disposables.push(hitGeo, hitMat);

  return {
    group,
    bodyGroup,
    haloMesh,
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

  // Inner ivory core cube
  const coreSize = 0.72;
  const coreGeo = new THREE.BoxGeometry(coreSize, coreSize, coreSize);
  const coreMat = new THREE.MeshPhysicalMaterial({
    color: 0xf7f1e3,
    roughness: 0.25,
    metalness: 0.02,
    clearcoat: 0.75,
    clearcoatRoughness: 0.18,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.castShadow = true;
  coreMesh.receiveShadow = true;
  cubeGroup.add(coreMesh);
  disposables.push(coreGeo, coreMat);

  // Gold edge bevel frame bars for crisp silhouette
  const edgeMat = new THREE.MeshStandardMaterial({
    color: 0xcba64d,
    metalness: 0.75,
    roughness: 0.28,
  });
  const cornerSphereGeo = new THREE.SphereGeometry(0.065, 12, 10);
  const half = coreSize * 0.47;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cs = new THREE.Mesh(cornerSphereGeo, edgeMat);
        cs.position.set(sx * half, sy * half, sz * half);
        cubeGroup.add(cs);
      }
    }
  }
  disposables.push(cornerSphereGeo, edgeMat);

  // 6 pip face decals mapped so opposite sides sum to 7:
  // +Y = 1, -Y = 6, +Z = 2, -Z = 5, +X = 3, -X = 4
  const faceSpecs: {
    val: number;
    pos: [number, number, number];
    rot: [number, number, number];
  }[] = [
    { val: 1, pos: [0, coreSize / 2 + 0.004, 0], rot: [-Math.PI / 2, 0, 0] },
    { val: 6, pos: [0, -coreSize / 2 - 0.004, 0], rot: [Math.PI / 2, 0, 0] },
    { val: 2, pos: [0, 0, coreSize / 2 + 0.004], rot: [0, 0, 0] },
    { val: 5, pos: [0, 0, -coreSize / 2 - 0.004], rot: [0, Math.PI, 0] },
    { val: 3, pos: [coreSize / 2 + 0.004, 0, 0], rot: [0, Math.PI / 2, 0] },
    { val: 4, pos: [-coreSize / 2 - 0.004, 0, 0], rot: [0, -Math.PI / 2, 0] },
  ];

  const facePlaneGeo = new THREE.PlaneGeometry(coreSize * 0.88, coreSize * 0.88);
  disposables.push(facePlaneGeo);

  for (const spec of faceSpecs) {
    const tex = createDiceFaceTexture(spec.val, maxAnisotropy);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.28,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const plane = new THREE.Mesh(facePlaneGeo, mat);
    plane.position.set(...spec.pos);
    plane.rotation.set(...spec.rot);
    cubeGroup.add(plane);
    disposables.push(tex, mat);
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
