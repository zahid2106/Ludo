import * as THREE from 'three';
import {
  HOME_STRETCH_COORDS,
  OUTER_TRACK_COORDS,
  PLAYER_VISUALS,
  STAR_TRACK_INDICES,
  YARD_SLOT_COORDS,
} from '../game/ludoEngine.ts';
import type { PlayerColor } from '../game/types.ts';

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius: number,
  fill: string,
  stroke: string
): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = stroke;
  ctx.stroke();
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  angleRad: number,
  color: string
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angleRad);
  ctx.beginPath();
  ctx.moveTo(size * 0.45, 0);
  ctx.lineTo(-size * 0.25, -size * 0.34);
  ctx.lineTo(-size * 0.12, 0);
  ctx.lineTo(-size * 0.25, size * 0.34);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

/**
 * Generates a crisp 1024x1024 classic Ludo board texture matching the exact 15x15 coordinate grid.
 */
export function createLudoBoardTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cell = size / 15;

  // Warm crisp off-white base surface so deep board colors pop strongly
  ctx.fillStyle = '#FAF7F0';
  ctx.fillRect(0, 0, size, size);

  // Draw 4 corner Yards (6x6 cells each)
  const yardRects: { color: PlayerColor; r0: number; c0: number }[] = [
    { color: 'red', r0: 0, c0: 0 },
    { color: 'green', r0: 0, c0: 9 },
    { color: 'yellow', r0: 9, c0: 9 },
    { color: 'blue', r0: 9, c0: 0 },
  ];

  for (const yr of yardRects) {
    const vis = PLAYER_VISUALS[yr.color];
    const x = yr.c0 * cell;
    const y = yr.r0 * cell;
    const w = cell * 6;

    // Vivid coloured yard frame with deep rich pigment
    ctx.fillStyle = vis.hex;
    ctx.fillRect(x, y, w, w);

    // Crisp dark outer yard border
    ctx.strokeStyle = '#120D18';
    ctx.lineWidth = 5;
    ctx.strokeRect(x + 2, y + 2, w - 4, w - 4);

    // Pure white rounded inner courtyard
    const pad = cell * 0.7;
    const innerSize = w - pad * 2;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(x + pad, y + pad, innerSize, innerSize, cell * 0.5);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = vis.darkHex;
    ctx.stroke();

    // 4 vivid circular chess-piece sockets with bold outer contrast ring
    for (const slot of YARD_SLOT_COORDS[yr.color]) {
      const sx = (slot.col + 0.5) * cell;
      const sy = (slot.row + 0.5) * cell;
      ctx.beginPath();
      ctx.arc(sx, sy, cell * 0.54, 0, Math.PI * 2);
      ctx.fillStyle = vis.hex;
      ctx.fill();
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = vis.darkHex;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(sx, sy, cell * 0.34, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = vis.darkHex;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(sx, sy, cell * 0.23, 0, Math.PI * 2);
      ctx.fillStyle = vis.hex;
      ctx.fill();
    }
  }

  // Draw all 52 outer track cells
  OUTER_TRACK_COORDS.forEach((coord, idx) => {
    const x = coord.col * cell;
    const y = coord.row * cell;
    let fill = '#FAF7F0';
    let isStart = false;
    let startColor: PlayerColor | null = null;

    if (idx === 0) {
      startColor = 'red';
      isStart = true;
    } else if (idx === 13) {
      startColor = 'green';
      isStart = true;
    } else if (idx === 26) {
      startColor = 'yellow';
      isStart = true;
    } else if (idx === 39) {
      startColor = 'blue';
      isStart = true;
    }

    if (startColor) {
      fill = PLAYER_VISUALS[startColor].hex;
    } else if (STAR_TRACK_INDICES.has(idx)) {
      fill = '#DCE8FF';
    }

    ctx.fillStyle = fill;
    ctx.fillRect(x, y, cell, cell);
    ctx.strokeStyle = '#120D18';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, y, cell, cell);

    if (isStart) {
      const cx = x + cell * 0.5;
      const cy = y + cell * 0.5;
      const angle =
        startColor === 'red'
          ? 0
          : startColor === 'green'
          ? Math.PI / 2
          : startColor === 'yellow'
          ? Math.PI
          : -Math.PI / 2;
      drawArrow(ctx, cx, cy, cell * 0.72, angle, '#FFFFFF');
    } else if (STAR_TRACK_INDICES.has(idx)) {
      drawStar(
        ctx,
        x + cell * 0.5,
        y + cell * 0.5,
        cell * 0.38,
        cell * 0.17,
        '#FFA800',
        '#5C3300'
      );
    }
  });

  // Draw 4 Home Stretch lanes
  (['red', 'green', 'yellow', 'blue'] as PlayerColor[]).forEach((color) => {
    const vis = PLAYER_VISUALS[color];
    HOME_STRETCH_COORDS[color].forEach((coord) => {
      const x = coord.col * cell;
      const y = coord.row * cell;
      ctx.fillStyle = vis.hex;
      ctx.fillRect(x, y, cell, cell);
      ctx.strokeStyle = '#120D18';
      ctx.lineWidth = 4;
      ctx.strokeRect(x, y, cell, cell);
    });
  });

  // Draw 3x3 Center Home Crown triangles
  const cx = 7.5 * cell;
  const cy = 7.5 * cell;
  const x0 = 6 * cell;
  const y0 = 6 * cell;
  const x1 = 9 * cell;
  const y1 = 9 * cell;

  const tris: { color: PlayerColor; pts: [number, number][] }[] = [
    { color: 'red', pts: [[x0, y0], [cx, cy], [x0, y1]] },
    { color: 'green', pts: [[x0, y0], [x1, y0], [cx, cy]] },
    { color: 'yellow', pts: [[x1, y0], [x1, y1], [cx, cy]] },
    { color: 'blue', pts: [[x0, y1], [cx, cy], [x1, y1]] },
  ];

  for (const t of tris) {
    ctx.beginPath();
    ctx.moveTo(t.pts[0][0], t.pts[0][1]);
    ctx.lineTo(t.pts[1][0], t.pts[1][1]);
    ctx.lineTo(t.pts[2][0], t.pts[2][1]);
    ctx.closePath();
    ctx.fillStyle = PLAYER_VISUALS[t.color].hex;
    ctx.fill();
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
  }

  // Center gold emblem disc
  ctx.beginPath();
  ctx.arc(cx, cy, cell * 0.46, 0, Math.PI * 2);
  ctx.fillStyle = '#FFF9E8';
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#B88928';
  ctx.stroke();
  drawStar(ctx, cx, cy, cell * 0.3, cell * 0.13, '#F0AF18', '#6E4C0A');

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a subtle royal plum checkered tabletop texture inspired by classic mobile Ludo.
 */
export function createCheckeredBackdropTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const half = size / 2;
  ctx.fillStyle = '#2C1B45';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#241539';
  ctx.fillRect(0, 0, half, half);
  ctx.fillRect(half, half, half, half);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(18, 18);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates dark walnut wood grain texture for the tabletop & board bevel frame.
 */
export function createWalnutWoodTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#3B2618';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 3) {
    const wave = Math.sin(y * 0.045) * 14 + Math.cos(y * 0.11) * 6;
    ctx.fillStyle = y % 6 === 0 ? 'rgba(26, 14, 7, 0.25)' : 'rgba(92, 59, 34, 0.14)';
    ctx.fillRect(0, y + (wave % 3), size, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates crisp recessed pip texture for a single dice face (1..6).
 */
export function createDiceFaceTexture(
  value: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Warm ivory face with soft edge shading
  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.1,
    size * 0.5,
    size * 0.5,
    size * 0.72
  );
  grad.addColorStop(0, '#FFFDF7');
  grad.addColorStop(1, '#E9E0CE');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle recessed rounded inner border
  ctx.strokeStyle = 'rgba(130, 112, 85, 0.22)';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, size - 20, size - 20);

  const pipPositions: Record<number, [number, number][]> = {
    1: [[0.5, 0.5]],
    2: [
      [0.27, 0.27],
      [0.73, 0.73],
    ],
    3: [
      [0.27, 0.27],
      [0.5, 0.5],
      [0.73, 0.73],
    ],
    4: [
      [0.27, 0.27],
      [0.73, 0.27],
      [0.27, 0.73],
      [0.73, 0.73],
    ],
    5: [
      [0.27, 0.27],
      [0.73, 0.27],
      [0.5, 0.5],
      [0.27, 0.73],
      [0.73, 0.73],
    ],
    6: [
      [0.27, 0.24],
      [0.73, 0.24],
      [0.27, 0.5],
      [0.73, 0.5],
      [0.27, 0.76],
      [0.73, 0.76],
    ],
  };

  const radius = value === 1 ? size * 0.125 : size * 0.088;
  const pipColor = value === 1 ? '#C62828' : '#1E1D1B';

  for (const [nx, ny] of pipPositions[value]) {
    const px = nx * size;
    const py = ny * size;
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fillStyle = pipColor;
    ctx.fill();

    // Inner specular bevel
    ctx.beginPath();
    ctx.arc(px - radius * 0.18, py - radius * 0.18, radius * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}
