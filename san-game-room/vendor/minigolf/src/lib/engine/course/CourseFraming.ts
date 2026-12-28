/**
 * CourseFraming.ts
 * Pure course bounding computation and default test hole fixture builder.
 */

import * as THREE from "three";
import type { HoleData } from "../types/CourseSchema";

export interface CourseFramingBounds {
  center: THREE.Vector3;
  radius: number;
}

const DEFAULT_FRAMING_RADIUS = 14;
const MIN_COURSE_SPAN = 12;
const COURSE_PADDING_METERS = 8;
const SPAN_TO_RADIUS_FACTOR = 0.65;

/**
 * Computes an axis-aligned bounding midpoint and framing radius for camera overview/turntable framing.
 */
export function computeCourseFramingBounds(
  tilePositions: ReadonlyArray<THREE.Vector3>
): CourseFramingBounds {
  if (tilePositions.length === 0) {
    return { center: new THREE.Vector3(0, 0, 0), radius: DEFAULT_FRAMING_RADIUS };
  }

  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;

  for (const p of tilePositions) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }

  const center = new THREE.Vector3(
    (minX + maxX) * 0.5,
    (minY + maxY) * 0.5,
    (minZ + maxZ) * 0.5
  );
  const span = Math.max(
    MIN_COURSE_SPAN,
    Math.hypot(maxX - minX + COURSE_PADDING_METERS, maxZ - minZ + COURSE_PADDING_METERS)
  );
  return { center, radius: span * SPAN_TO_RADIUS_FACTOR };
}

/**
 * Builds a minimal 3-tile test hole (Tee -> Straight -> Cup) for headless engine tests and quick sandboxing.
 */
export function createDefaultTestHole(): HoleData {
  return {
    holeNumber: 1,
    par: 2,
    teeTileId: "tile_tee",
    cupTileId: "tile_cup",
    tiles: [
      {
        instanceId: "tile_tee",
        kitPieceId: "tee_box_6x6",
        position: [0, 0, 6.0],
        rotationY: 0,
        walls: { left: true, right: true },
        connectedSockets: { LOC_Socket_Out: "tile_straight" },
      },
      {
        instanceId: "tile_straight",
        kitPieceId: "straight_6m",
        walls: { left: true, right: true },
        attachedTo: {
          parentInstanceId: "tile_tee",
          parentSocketId: "LOC_Socket_Out",
        },
        connectedSockets: { LOC_Socket_In: "tile_tee", LOC_Socket_Out: "tile_cup" },
      },
      {
        instanceId: "tile_cup",
        kitPieceId: "green_cup_standard_6x6",
        walls: { left: true, right: true },
        attachedTo: {
          parentInstanceId: "tile_straight",
          parentSocketId: "LOC_Socket_Out",
        },
        connectedSockets: { LOC_Socket_In: "tile_straight" },
      },
    ],
    props: [],
  };
}
