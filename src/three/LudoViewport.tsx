import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  COLOR_ORDER,
  PLAYER_VISUALS,
  getActivePawnColor,
  getPawnGridCoord,
  gridToWorldXZ,
} from '../game/ludoEngine.ts';
import type { LudoGameState, PlayerColor } from '../game/types.ts';
import {
  createBoardAssembly,
  createCelebrationEffectsAssembly,
  createDancingRobotAssembly,
  createDiceAssembly,
  createPawnAssembly,
  getDiceEulerForValue,
  type PawnMeshHandle,
} from './ludoModels.ts';
import { soundEngine } from './soundEngine.ts';

interface LudoViewportProps {
  gameState: LudoGameState;
  cameraTargetColor: PlayerColor;
  cameraResetNonce: number;
  isTitleScreen: boolean;
  canLocalInteract: boolean;
  onRollDice: () => void;
  onSelectPawn: (pawnId: number) => void;
}

interface HopWaypoint {
  x: number;
  z: number;
}

interface ActivePawnHop {
  key: string;
  waypoints: HopWaypoint[];
  currentStep: number;
  stepElapsed: number;
  stepDuration: number;
  startX: number;
  startZ: number;
  isReturnToYard: boolean;
  onArrive?: () => void;
}

interface DiceRollAnim {
  active: boolean;
  elapsed: number;
  duration: number;
  startQuat: THREE.Quaternion;
  targetQuat: THREE.Quaternion;
  spinAxis: THREE.Vector3;
  totalSpin: number;
  landedSoundPlayed: boolean;
}

// Pre-allocated math helpers outside render loop (Zero GC)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _quatA = new THREE.Quaternion();
const _quatB = new THREE.Quaternion();
const _eulerA = new THREE.Euler();
const _spherical = new THREE.Spherical();
const _upAxis = new THREE.Vector3(0, 1, 0);

function detectRendererSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function shortestAngleDelta(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function computeFitDistance(aspect: number, fovDeg: number, isTitle: boolean): number {
  const safeAspect = Math.max(0.32, aspect);
  const vFov = THREE.MathUtils.degToRad(fovDeg);
  const tanHalfV = Math.tan(vFov / 2);
  const tanHalfH = tanHalfV * safeAspect;
  // Board outer walnut frame width is ~16.6; include slight breathing margin
  const boardHalfSpan = isTitle ? 9.4 : 8.8;
  const horizontalFill = safeAspect < 1 ? 0.93 : 0.78;
  const verticalFill = safeAspect < 1 ? 0.62 : 0.78;
  const distW = boardHalfSpan / (tanHalfH * horizontalFill);
  const distH = boardHalfSpan / (tanHalfV * verticalFill);
  return Math.max(distW, distH, 23.5);
}

export function LudoViewport({
  gameState,
  cameraTargetColor,
  cameraResetNonce,
  isTitleScreen,
  canLocalInteract,
  onRollDice,
  onSelectPawn,
}: LudoViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  // Mutable refs for latest props inside the isolated WebGL tick loop
  const stateRef = useRef<LudoGameState>(gameState);
  const targetColorRef = useRef<PlayerColor>(cameraTargetColor);
  const titleScreenRef = useRef<boolean>(isTitleScreen);
  const canInteractRef = useRef<boolean>(canLocalInteract);
  const onRollRef = useRef(onRollDice);
  const onSelectPawnRef = useRef(onSelectPawn);
  const cameraSnapActiveRef = useRef<boolean>(true);

  stateRef.current = gameState;
  targetColorRef.current = cameraTargetColor;
  titleScreenRef.current = isTitleScreen;
  canInteractRef.current = canLocalInteract;
  onRollRef.current = onRollDice;
  onSelectPawnRef.current = onSelectPawn;

  // Trigger camera glide whenever target colour or reset nonce changes
  useEffect(() => {
    cameraSnapActiveRef.current = true;
  }, [cameraTargetColor, cameraResetNonce, isTitleScreen]);

  // Track last processed move & roll nonces to trigger animations cleanly
  const lastRollNonceRef = useRef<number>(gameState.rollNonce);
  const lastMoveIdRef = useRef<number>(gameState.lastMove?.id ?? 0);
  const pendingDiceTriggerRef = useRef<{ value: number } | null>(null);
  const pendingMoveTriggerRef = useRef<LudoGameState['lastMove']>(null);

  useEffect(() => {
    if (gameState.rollNonce !== lastRollNonceRef.current) {
      lastRollNonceRef.current = gameState.rollNonce;
      const rolledVal =
        gameState.currentDice ?? gameState.lastMove?.diceValue ?? 1;
      pendingDiceTriggerRef.current = { value: rolledVal };
    }
  }, [gameState.rollNonce, gameState.currentDice, gameState.lastMove]);

  useEffect(() => {
    if (gameState.lastMove && gameState.lastMove.id !== lastMoveIdRef.current) {
      lastMoveIdRef.current = gameState.lastMove.id;
      if (gameState.lastMove.pawnId >= 0) {
        pendingMoveTriggerRef.current = gameState.lastMove;
      }
    }
  }, [gameState.lastMove]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setContextLost(true);
      return;
    }

    const gl = renderer.getContext();
    if (!gl || gl.isContextLost()) {
      renderer.dispose();
      setContextLost(true);
      return;
    }

    const isSoftwareGl = detectRendererSoftwareGl(gl);
    let isContextLost = false;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 0.9;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(
      Math.max(1, container.clientWidth),
      Math.max(1, container.clientHeight)
    );
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      isContextLost = true;
      setContextLost(true);
    };
    const handleContextRestored = () => {
      isContextLost = false;
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener(
      'webglcontextrestored',
      handleContextRestored
    );

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x221436);
    scene.fog = new THREE.FogExp2(0x221436, 0.006);

    let envTarget: THREE.WebGLRenderTarget | null = null;
    try {
      const roomEnv = new RoomEnvironment();
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
      scene.environment = envTarget.texture;
      roomEnv.dispose();
      pmremGenerator.dispose();
    } catch {
      // Fallback gracefully to direct scene lighting if PMREM fails
    }

    const initAspect =
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(38, initAspect, 0.5, 160);
    const initAz = PLAYER_VISUALS[targetColorRef.current].cameraAzimuth;
    const initRadius = computeFitDistance(initAspect, 38, titleScreenRef.current);
    const initPhi = 0.34;
    camera.position.set(
      Math.cos(initAz) * Math.sin(initPhi) * initRadius,
      Math.cos(initPhi) * initRadius,
      Math.sin(initAz) * Math.sin(initPhi) * initRadius
    );
    camera.lookAt(0, 0, 0);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 13;
    controls.maxDistance = Math.max(95, initRadius * 1.5);
    controls.minPolarAngle = 0.12;
    controls.maxPolarAngle = Math.PI * 0.42;
    controls.target.set(0, 0, 0);

    const handleControlsStart = () => {
      cameraSnapActiveRef.current = false;
    };
    controls.addEventListener('start', handleControlsStart);

    // 3-Point Warm/Cool Studio Lighting calibrated to preserve deep saturated colors
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x321d52, 0.44);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffaf0, 0.72);
    keyLight.position.set(10, 20, 9);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 42;
    keyLight.shadow.camera.left = -11;
    keyLight.shadow.camera.right = 11;
    keyLight.shadow.camera.top = 11;
    keyLight.shadow.camera.bottom = -11;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xa5c8ff, 0.32);
    rimLight.position.set(-12, 9, -11);
    scene.add(rimLight);

    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    // Build 3D Board, Pawns, Dice, Dancing Robot, and Confetti System
    const board = createBoardAssembly(maxAnisotropy);
    scene.add(board.group);

    const dice = createDiceAssembly(maxAnisotropy);
    scene.add(dice.group);

    const robot = createDancingRobotAssembly();
    scene.add(robot.group);

    const confetti = createCelebrationEffectsAssembly();
    scene.add(confetti.group);

    const pawns = new Map<string, PawnMeshHandle>();
    const clickableMeshes: THREE.Object3D[] = [dice.hitMesh];

    for (const color of COLOR_ORDER) {
      for (let id = 0; id < 4; id++) {
        const handle = createPawnAssembly(color, id);
        const key = `${color}:${id}`;
        pawns.set(key, handle);
        clickableMeshes.push(handle.hitMesh);
        scene.add(handle.group);
      }
    }

    if (!isSoftwareGl && !gl.isContextLost()) {
      renderer.compile(scene, camera);
    }

    // Animation state maps
    const activeHops = new Map<string, ActivePawnHop>();
    const pawnVisualProgress = new Map<string, number>();
    const pawnSquash = new Map<string, number>();
    const pawnCelebrateTimer = new Map<string, number>();

    let grandCelebrateWinner: PlayerColor | null = null;
    let grandCelebrateElapsed = 0;
    let nextFireworkBurstAt = 0;
    let lastReportedDiceDist = -1;

    // Initialize pawn positions from current state
    for (const color of COLOR_ORDER) {
      for (let id = 0; id < 4; id++) {
        const key = `${color}:${id}`;
        const p = stateRef.current.seats[color].pawns[id];
        pawnVisualProgress.set(key, p.progress);
        pawnSquash.set(key, 0);
        pawnCelebrateTimer.set(key, 0);
      }
    }

    const diceAnim: DiceRollAnim = {
      active: false,
      elapsed: 0,
      duration: 0.85,
      startQuat: new THREE.Quaternion(),
      targetQuat: new THREE.Quaternion(),
      spinAxis: new THREE.Vector3(1, 0.4, 0.7).normalize(),
      totalSpin: Math.PI * 5.0,
      landedSoundPlayed: false,
    };

    // Raycaster for pointer interaction (layer 1 only)
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointerNDC = new THREE.Vector2();
    let hoveredKey: string | null = null;
    let pointerDownX = 0;
    let pointerDownY = 0;
    let lastMoveRaycastTime = 0;

    const updatePointerNDC = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      if (dist > 10) return; // Was a camera orbit drag, not a click/tap
      if (titleScreenRef.current || !canInteractRef.current) return;

      updatePointerNDC(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length === 0) return;

      const hitData = hits[0].object.userData as {
        kind?: string;
        color?: PlayerColor;
        pawnId?: number;
      };
      const st = stateRef.current;
      const pawnColor = getActivePawnColor(st);

      if (hitData.kind === 'dice' && st.phase === 'waiting_roll') {
        onRollRef.current();
      } else if (
        hitData.kind === 'pawn' &&
        st.phase === 'selecting_move' &&
        hitData.color === pawnColor &&
        typeof hitData.pawnId === 'number' &&
        st.legalPawnIds.includes(hitData.pawnId)
      ) {
        onSelectPawnRef.current(hitData.pawnId);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastMoveRaycastTime < 45) return;
      lastMoveRaycastTime = now;

      if (titleScreenRef.current || !canInteractRef.current) {
        hoveredKey = null;
        renderer.domElement.style.cursor = 'grab';
        return;
      }

      updatePointerNDC(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      const st = stateRef.current;
      const pawnColor = getActivePawnColor(st);

      let nextHover: string | null = null;
      if (hits.length > 0) {
        const hitData = hits[0].object.userData as {
          kind?: string;
          color?: PlayerColor;
          pawnId?: number;
        };
        if (hitData.kind === 'dice' && st.phase === 'waiting_roll') {
          nextHover = 'dice';
        } else if (
          hitData.kind === 'pawn' &&
          st.phase === 'selecting_move' &&
          hitData.color === pawnColor &&
          typeof hitData.pawnId === 'number' &&
          st.legalPawnIds.includes(hitData.pawnId)
        ) {
          nextHover = `${hitData.color}:${hitData.pawnId}`;
        }
      }

      hoveredKey = nextHover;
      renderer.domElement.style.cursor = nextHover ? 'pointer' : 'grab';
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    const onResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      const fit = computeFitDistance(camera.aspect, camera.fov, titleScreenRef.current);
      controls.maxDistance = Math.max(95, fit * 1.5);
      cameraSnapActiveRef.current = true;
    };
    window.addEventListener('resize', onResize);

    // Main simulation loop with software-WebGL pacing
    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      const ctx = renderer.getContext() as WebGL2RenderingContext;
      if (!ctx || ctx.isContextLost() || typeof ctx.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = ctx.fenceSync(ctx.SYNC_GPU_COMMANDS_COMPLETE, 0);
      ctx.flush();
      const poll = () => {
        if (disposed || isContextLost || ctx.isContextLost()) {
          if (sync && !ctx.isContextLost()) ctx.deleteSync(sync);
          return;
        }
        const status = sync && ctx.getSyncParameter(sync, ctx.SYNC_STATUS);
        if (status === ctx.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) ctx.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function processPendingTriggers() {
      // 1. Trigger 3D dice roll if requested
      if (pendingDiceTriggerRef.current) {
        const { value } = pendingDiceTriggerRef.current;
        pendingDiceTriggerRef.current = null;
        diceAnim.active = true;
        diceAnim.elapsed = 0;
        diceAnim.landedSoundPlayed = false;
        diceAnim.startQuat.copy(dice.cubeGroup.quaternion);

        const faceEuler = getDiceEulerForValue(value);
        _quatA.setFromEuler(faceEuler);
        const randomYaw = (Math.random() - 0.5) * Math.PI * 1.6;
        _quatB.setFromAxisAngle(_upAxis, randomYaw);
        diceAnim.targetQuat.multiplyQuaternions(_quatB, _quatA);
        diceAnim.spinAxis
          .set(
            (Math.random() - 0.5) * 2,
            0.4 + Math.random(),
            (Math.random() - 0.5) * 2
          )
          .normalize();
        soundEngine.playDiceRoll();
      }

      // 2. Trigger square-by-square hop queue for latest move
      if (pendingMoveTriggerRef.current) {
        const move = pendingMoveTriggerRef.current;
        pendingMoveTriggerRef.current = null;

        const moveKey = `${move.color}:${move.pawnId}`;
        const waypoints: HopWaypoint[] = [];
        if (move.fromProgress === -1) {
          const dest = gridToWorldXZ(
            getPawnGridCoord(move.color, move.pawnId, move.toProgress),
            1
          );
          waypoints.push(dest);
        } else {
          for (let p = move.fromProgress + 1; p <= move.toProgress; p++) {
            const c = getPawnGridCoord(move.color, move.pawnId, p);
            waypoints.push(gridToWorldXZ(c, 1));
          }
        }

        const startCoord = getPawnGridCoord(
          move.color,
          move.pawnId,
          move.fromProgress
        );
        const startXZ = gridToWorldXZ(startCoord, 1);

        const triggerHomeCelebration = (
          color: PlayerColor,
          pawnId: number,
          isAllFour: boolean
        ) => {
          const destXZ = gridToWorldXZ(getPawnGridCoord(color, pawnId, 56), 1);
          const colorHex = PLAYER_VISUALS[color].hex;
          pawnCelebrateTimer.set(`${color}:${pawnId}`, 1.35);
          confetti.triggerShockwave(colorHex);

          if (isAllFour) {
            grandCelebrateWinner = color;
            grandCelebrateElapsed = 0;
            nextFireworkBurstAt = 0.55;
            robot.setWinnerColor(color);
            robot.group.visible = true;
            robot.group.scale.setScalar(0.05);
            confetti.spawnBurst(0, 0.9, 0, 85, 1.35);
            soundEngine.playVictoryDholBeats();
          } else {
            confetti.spawnBurst(destXZ.x, 0.65, destXZ.z, 46, 0.95);
            soundEngine.playHomeReach();
          }
        };

        if (waypoints.length > 0) {
          const reachesHome = move.toProgress === 56;
          const curState = stateRef.current;
          const curSeat = curState.seats[move.color];
          const isMatchFinished =
            curState.phase === 'finished' && reachesHome;
          const isAllFour =
            isMatchFinished ||
            (!curState.teamMode &&
              (Boolean(move.allFourHome) ||
                (reachesHome &&
                  Boolean(curSeat?.pawns.every((p) => p.progress === 56)))));

          activeHops.set(moveKey, {
            key: moveKey,
            waypoints,
            currentStep: 0,
            stepElapsed: 0,
            stepDuration: move.fromProgress === -1 ? 0.46 : 0.29,
            startX: pawns.get(moveKey)?.group.position.x ?? startXZ.x,
            startZ: pawns.get(moveKey)?.group.position.z ?? startXZ.z,
            isReturnToYard: false,
            onArrive: reachesHome
              ? () => triggerHomeCelebration(move.color, move.pawnId, isAllFour)
              : undefined,
          });
          soundEngine.playPawnHop(0);
        }
        pawnVisualProgress.set(moveKey, move.toProgress);

        // Animate captured opponent pawns arcing back to yard
        if (move.captured.length > 0) {
          soundEngine.playCapture();
          for (const cap of move.captured) {
            const capKey = `${cap.color}:${cap.pawnId}`;
            const yardXZ = gridToWorldXZ(
              getPawnGridCoord(cap.color, cap.pawnId, -1),
              1
            );
            const curMesh = pawns.get(capKey);
            activeHops.set(capKey, {
              key: capKey,
              waypoints: [yardXZ],
              currentStep: 0,
              stepElapsed: 0,
              stepDuration: 0.48,
              startX: curMesh?.group.position.x ?? yardXZ.x,
              startZ: curMesh?.group.position.z ?? yardXZ.z,
              isReturnToYard: true,
            });
            pawnVisualProgress.set(capKey, -1);
          }
        }
      }
    }

    function tick() {
      if (disposed) return;
      if (isContextLost || renderer.getContext().isContextLost()) {
        frameId = window.setTimeout(tick, 250);
        return;
      }

      const rawDt = clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      const elapsedTime = clock.elapsedTime;
      const st = stateRef.current;

      processPendingTriggers();

      // Update Camera Rig
      if (titleScreenRef.current) {
        const orbitAngle = elapsedTime * 0.14;
        const radius = computeFitDistance(camera.aspect, camera.fov, true);
        const phi = 0.42;
        camera.position.set(
          Math.cos(orbitAngle) * Math.sin(phi) * radius,
          Math.cos(phi) * radius + Math.sin(elapsedTime * 0.35) * 0.4,
          Math.sin(orbitAngle) * Math.sin(phi) * radius
        );
        camera.lookAt(0, 0, 0);
      } else {
        if (cameraSnapActiveRef.current) {
          const targetAz = PLAYER_VISUALS[targetColorRef.current].cameraAzimuth;
          _vec3A.copy(camera.position).sub(controls.target);
          _spherical.setFromVector3(_vec3A);

          // Spherical theta is angle around Y from +Z axis: x = r*sin(phi)*sin(theta), z = r*sin(phi)*cos(theta)
          // Convert our XZ azimuth (x = cos(az), z = sin(az)) into Spherical.theta:
          const desiredTheta = Math.PI / 2 - targetAz;
          const thetaDelta = shortestAngleDelta(_spherical.theta, desiredTheta);
          const desiredPhi = 0.34; // ~19.5 deg crisp tabletop angle showing 3D pawns & full markings
          const desiredRadius = computeFitDistance(camera.aspect, camera.fov, false);

          _spherical.theta += thetaDelta * (1 - Math.exp(-5.5 * dt));
          _spherical.phi = THREE.MathUtils.damp(_spherical.phi, desiredPhi, 5.5, dt);
          _spherical.radius = THREE.MathUtils.damp(
            _spherical.radius,
            desiredRadius,
            5.5,
            dt
          );

          _vec3B.setFromSpherical(_spherical);
          camera.position.copy(controls.target).add(_vec3B);

          if (
            Math.abs(thetaDelta) < 0.008 &&
            Math.abs(_spherical.phi - desiredPhi) < 0.008 &&
            Math.abs(_spherical.radius - desiredRadius) < 0.05
          ) {
            cameraSnapActiveRef.current = false;
          }
        }
        controls.update();
      }

      // Sync camera-to-dice proximity volume (closer = louder, farther = softer)
      const camDistToDice = camera.position.distanceTo(dice.cubeGroup.position);
      if (Math.abs(camDistToDice - lastReportedDiceDist) > 0.2) {
        lastReportedDiceDist = camDistToDice;
        const refFitDist = computeFitDistance(
          camera.aspect,
          camera.fov,
          titleScreenRef.current
        );
        soundEngine.setDiceDistance(camDistToDice, refFitDist);
      }

      // Reset grand celebration cleanly if a new match starts
      if (
        grandCelebrateWinner &&
        st.phase !== 'finished' &&
        st.winnerOrder.length === 0
      ) {
        grandCelebrateWinner = null;
        robot.group.visible = false;
        confetti.clear();
      }

      // Advance 3D Dancing Robot & Confetti Celebration (synced to ~130 BPM Dhol beat)
      confetti.update(dt);
      if (grandCelebrateWinner && !titleScreenRef.current) {
        grandCelebrateElapsed += dt;
        const popScale = Math.min(1, grandCelebrateElapsed / 0.35);
        const springScale = 1 + Math.sin(popScale * Math.PI) * 0.18;
        robot.group.scale.setScalar(popScale * springScale * 1.12);

        // Orient robot front toward current player's camera azimuth + festive sway
        const facingAz = PLAYER_VISUALS[targetColorRef.current].cameraAzimuth;
        const baseYaw = Math.PI / 2 - facingAz;
        const beatFreq = 13.6; // ~130 BPM Dhol groove
        const beat = grandCelebrateElapsed * beatFreq;
        const halfBeat = beat * 0.5;

        // Occasional 360 victory twirl every ~2.6s
        const twirlPhase = grandCelebrateElapsed % 2.6;
        const twirlAngle =
          twirlPhase > 1.85 ? ((twirlPhase - 1.85) / 0.75) * Math.PI * 2 : 0;

        robot.group.rotation.y =
          baseYaw + Math.sin(halfBeat) * 0.28 + twirlAngle;

        // Rhythmic Bhangra knee-bounce & hip sway
        robot.hipGroup.position.y = 0.92 + Math.abs(Math.sin(beat)) * 0.24;
        robot.hipGroup.rotation.z = Math.sin(halfBeat) * 0.14;

        robot.torsoGroup.rotation.z = -Math.sin(halfBeat) * 0.18;
        robot.torsoGroup.rotation.x = Math.sin(beat) * 0.1;

        robot.headGroup.rotation.z = Math.sin(halfBeat) * 0.22;
        robot.headGroup.rotation.y = Math.cos(halfBeat) * 0.26;
        robot.headGroup.position.y = 0.96 + Math.abs(Math.cos(beat)) * 0.06;

        // Alternating raised Bhangra arm pumps
        robot.leftArmGroup.rotation.z = 2.15 + Math.sin(beat) * 0.65;
        robot.rightArmGroup.rotation.z = -2.15 + Math.sin(beat) * 0.65;
        robot.leftArmGroup.rotation.x = Math.cos(halfBeat) * 0.45;
        robot.rightArmGroup.rotation.x = -Math.cos(halfBeat) * 0.45;

        // Stepping feet
        robot.leftLegGroup.rotation.x = Math.sin(beat) * 0.35;
        robot.rightLegGroup.rotation.x = -Math.sin(beat) * 0.35;

        // Floor spotlight pulse
        const glowPulse = 1 + Math.sin(beat) * 0.18;
        robot.floorGlowRing.scale.set(glowPulse, glowPulse, 1);

        // Continuous celebratory fireworks while Dhol plays
        if (
          grandCelebrateElapsed < 6.5 &&
          grandCelebrateElapsed >= nextFireworkBurstAt
        ) {
          nextFireworkBurstAt += 0.78;
          const rx = (Math.random() - 0.5) * 4.5;
          const rz = (Math.random() - 0.5) * 4.5;
          confetti.spawnBurst(rx, 1.3, rz, 42, 1.18);
        }
      } else {
        robot.group.visible = false;
      }

      // Update 3D Dice Animation
      const canRollDice =
        !titleScreenRef.current &&
        canInteractRef.current &&
        st.phase === 'waiting_roll' &&
        !diceAnim.active &&
        !grandCelebrateWinner;
      dice.haloMesh.visible = canRollDice;
      if (canRollDice) {
        const pulse = 1 + Math.sin(elapsedTime * 4.5) * 0.06;
        dice.haloMesh.scale.set(pulse, pulse, 1);
      }

      // Hide center dice cleanly during dancing robot victory showcase
      dice.group.visible = !grandCelebrateWinner || titleScreenRef.current;

      if (diceAnim.active) {
        diceAnim.elapsed += dt;
        const t = Math.min(1, diceAnim.elapsed / diceAnim.duration);

        // Bounce height arc: initial throw + small secondary bounce
        let yHeight = 0.375;
        if (t < 0.72) {
          const bt = t / 0.72;
          yHeight += Math.sin(bt * Math.PI) * 2.25;
        } else {
          const bt2 = (t - 0.72) / 0.28;
          if (!diceAnim.landedSoundPlayed) {
            diceAnim.landedSoundPlayed = true;
            soundEngine.playDiceLand();
          }
          yHeight += Math.sin(bt2 * Math.PI) * 0.32;
        }
        dice.cubeGroup.position.y = yHeight;

        // Spin quickly early, then smoothly settle to targetQuat
        if (t < 0.68) {
          const spinProgress = t / 0.68;
          _quatA.setFromAxisAngle(
            diceAnim.spinAxis,
            spinProgress * diceAnim.totalSpin
          );
          dice.cubeGroup.quaternion.multiplyQuaternions(_quatA, diceAnim.startQuat);
        } else {
          const settleT = (t - 0.68) / 0.32;
          const eased = 1 - Math.pow(1 - settleT, 3);
          dice.cubeGroup.quaternion.slerpQuaternions(
            dice.cubeGroup.quaternion,
            diceAnim.targetQuat,
            eased
          );
        }

        if (t >= 1) {
          diceAnim.active = false;
          dice.cubeGroup.position.y = 0.375;
          dice.cubeGroup.quaternion.copy(diceAnim.targetQuat);
        }
      } else {
        // Gentle idle hover highlight when hovered
        const targetScale = hoveredKey === 'dice' ? 1.09 : 1.0;
        const s = THREE.MathUtils.damp(dice.cubeGroup.scale.x, targetScale, 12, dt);
        dice.cubeGroup.scale.setScalar(s);
      }

      // Compute cell occupancy counts for non-animating pawns so stacked pawns separate neatly
      const squareGroups = new Map<string, string[]>();
      for (const color of COLOR_ORDER) {
        const seat = st.seats[color];
        const isActive = st.activeColors.includes(color) && seat.control !== 'empty';
        for (let id = 0; id < 4; id++) {
          const key = `${color}:${id}`;
          const handle = pawns.get(key)!;
          handle.group.visible = isActive;
          if (!isActive) continue;

          if (!activeHops.has(key)) {
            const prog = seat.pawns[id].progress;
            pawnVisualProgress.set(key, prog);
            const coord = getPawnGridCoord(color, id, prog);
            const cellKey =
              prog === -1
                ? `yard:${color}:${id}`
                : prog === 56
                ? `home:${color}`
                : `${coord.row},${coord.col}`;
            const list = squareGroups.get(cellKey);
            if (list) list.push(key);
            else squareGroups.set(cellKey, [key]);
          }
        }
      }

      // Advance Pawn Hops & Resting Placement
      const activePawnColor = getActivePawnColor(st);
      for (const color of COLOR_ORDER) {
        const seat = st.seats[color];
        if (!st.activeColors.includes(color) || seat.control === 'empty') continue;

        for (let id = 0; id < 4; id++) {
          const key = `${color}:${id}`;
          const handle = pawns.get(key)!;
          const hop = activeHops.get(key);

          // Legal selection halo, floor spotlight & floating pointer crown
          const isLegal =
            !titleScreenRef.current &&
            canInteractRef.current &&
            st.phase === 'selecting_move' &&
            color === activePawnColor &&
            st.legalPawnIds.includes(id) &&
            !hop;

          handle.haloMesh.visible = isLegal;
          handle.haloDiscMesh.visible = isLegal;
          handle.pointerMesh.visible = isLegal;

          if (isLegal) {
            const isHover = hoveredKey === key;
            const pulseWave = 0.5 + 0.5 * Math.sin(elapsedTime * 6.0 + id * 0.9);
            const ringScale = isHover ? 1.26 : 1.0 + pulseWave * 0.22;
            handle.haloMesh.scale.set(ringScale, ringScale, 1);
            handle.haloDiscMesh.scale.set(ringScale, ringScale, 1);
            handle.pointerMesh.position.y =
              1.52 + Math.abs(Math.sin(elapsedTime * 5.2 + id)) * 0.24;
            handle.pointerMesh.rotation.y = elapsedTime * 2.8;
            handle.bodyMat.emissiveIntensity = 0.36 + pulseWave * 0.34;
          } else {
            handle.bodyMat.emissiveIntensity =
              st.phase === 'selecting_move' && !titleScreenRef.current ? 0.03 : 0.06;
          }

          if (hop) {
            hop.stepElapsed += dt;
            const target = hop.waypoints[hop.currentStep];
            const t = Math.min(1, hop.stepElapsed / hop.stepDuration);

            const curX = THREE.MathUtils.lerp(hop.startX, target.x, t);
            const curZ = THREE.MathUtils.lerp(hop.startZ, target.z, t);
            const arcHeight = hop.isReturnToYard ? 2.1 : 0.62;
            const curY = Math.sin(t * Math.PI) * arcHeight;

            handle.group.position.set(curX, curY, curZ);

            // Subtle mid-air stretch
            const stretch = 1 + Math.sin(t * Math.PI) * 0.14;
            handle.bodyGroup.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));

            if (t >= 1) {
              hop.startX = target.x;
              hop.startZ = target.z;
              hop.currentStep += 1;
              hop.stepElapsed = 0;
              pawnSquash.set(key, 1.0);

              if (hop.currentStep >= hop.waypoints.length) {
                activeHops.delete(key);
                handle.group.position.set(target.x, 0, target.z);
                hop.onArrive?.();
              } else {
                soundEngine.playPawnHop(hop.currentStep);
              }
            }
          } else {
            // Compute resting slot & stack offset
            const prog = seat.pawns[id].progress;
            const coord = getPawnGridCoord(color, id, prog);
            const baseXZ = gridToWorldXZ(coord, 1);
            const cellKey =
              prog === -1
                ? `yard:${color}:${id}`
                : prog === 56
                ? `home:${color}`
                : `${coord.row},${coord.col}`;
            const occupants = squareGroups.get(cellKey) ?? [key];
            const idxInCell = occupants.indexOf(key);
            const countInCell = occupants.length;

            let offX = 0;
            let offZ = 0;
            let targetScale = 1.0;

            if (countInCell > 1) {
              targetScale = countInCell >= 4 ? 0.72 : 0.8;
              const angle = (idxInCell / countInCell) * Math.PI * 2 + Math.PI / 4;
              const rad = prog === 56 ? 0.24 : 0.22;
              offX = Math.cos(angle) * rad;
              offZ = Math.sin(angle) * rad;
            }

            const hoverLift = hoveredKey === key ? 0.16 : 0;
            const legalBounce = isLegal
              ? Math.abs(Math.sin(elapsedTime * 5.2 + id * 0.9)) * 0.16
              : 0;

            // Single-pawn home celebration jump & spin, or grand winner dance!
            const celebLeft = pawnCelebrateTimer.get(key) ?? 0;
            let celebLift = 0;
            if (celebLeft > 0) {
              const nextLeft = Math.max(0, celebLeft - dt);
              pawnCelebrateTimer.set(key, nextLeft);
              celebLift = Math.abs(Math.sin(nextLeft * 12)) * 0.45;
              handle.bodyGroup.rotation.y += dt * 11;
            } else if (grandCelebrateWinner === color && prog === 56) {
              celebLift =
                Math.abs(Math.sin(grandCelebrateElapsed * 13.6 + id * 1.1)) *
                0.34;
              handle.bodyGroup.rotation.y += dt * 5.5;
            } else {
              handle.bodyGroup.rotation.y = THREE.MathUtils.damp(
                handle.bodyGroup.rotation.y,
                0,
                10,
                dt
              );
            }

            handle.group.position.x = THREE.MathUtils.damp(
              handle.group.position.x,
              baseXZ.x + offX,
              14,
              dt
            );
            handle.group.position.z = THREE.MathUtils.damp(
              handle.group.position.z,
              baseXZ.z + offZ,
              14,
              dt
            );
            handle.group.position.y = THREE.MathUtils.damp(
              handle.group.position.y,
              hoverLift + legalBounce + celebLift,
              16,
              dt
            );

            // Decay landing squash-and-stretch
            let sq = pawnSquash.get(key) ?? 0;
            sq = THREE.MathUtils.damp(sq, 0, 14, dt);
            pawnSquash.set(key, sq);

            const sxz = targetScale * (1 + sq * 0.15);
            const sy = targetScale * (1 - sq * 0.16);
            handle.bodyGroup.scale.set(sxz, sy, sxz);
          }
        }
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    if (isSoftwareGl) {
      frameId = window.setTimeout(tick, 16);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      controls.removeEventListener('start', handleControlsStart);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener(
        'webglcontextrestored',
        handleContextRestored
      );
      controls.dispose();
      board.dispose();
      dice.dispose();
      robot.dispose();
      confetti.dispose();
      for (const p of pawns.values()) p.dispose();
      envTarget?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full">
      <div ref={mountRef} className="w-full h-full" />
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#241638]/95 text-[#f4f1ea]">
          <div className="text-center space-y-2 px-6">
            <p className="font-display text-xl font-semibold">
              3D Graphics Context Paused
            </p>
            <p className="text-sm text-stone-300">
              Restoring WebGL tabletop rendering...
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
