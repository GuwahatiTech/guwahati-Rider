import * as THREE from 'three';
import type { GuwahatiRoadNetwork } from '../world/roadNetwork';
import { buildTrafficVehicleMesh, type TrafficVehicleKind } from '../world/vehicleModels';
import type { TrafficDensity } from './types';

export interface TrafficAgent {
  id: number;
  kind: TrafficVehicleKind;
  mesh: THREE.Group;
  fromNode: number;
  toNode: number;
  t: number; // 0..1 along current edge
  edgeLen: number;
  baseSpeed: number;
  curSpeed: number;
  laneOffset: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  radius: number;
  dirX: number;
  dirZ: number;
}

const SEDAN_COLORS = [0xe4e2dc, 0x3b5875, 0x8f332c, 0x6c757d, 0x3a6152, 0xc7a354];
const BIKE_COLORS = [0x9c2626, 0x22262a, 0x225180, 0x454e56];
const BUS_COLORS = [0xeae6dc, 0xd8dfd8, 0xd4e2e0];
const TRUCK_COLORS = [0x2f5578, 0x43624a, 0x7a4a38];

const KIND_WEIGHTS: TrafficVehicleKind[] = [
  'auto', 'auto', 'auto',
  'sedan', 'sedan', 'sedan', 'sedan',
  'bike', 'bike', 'bike',
  'bus',
  'truck',
];

export class TrafficSystem {
  public readonly group = new THREE.Group();
  public agents: TrafficAgent[] = [];
  private readonly network: GuwahatiRoadNetwork;
  private readonly shadowTex: THREE.CanvasTexture | null;
  private nextId = 1;

  constructor(network: GuwahatiRoadNetwork, shadowTex: THREE.CanvasTexture | null) {
    this.network = network;
    this.shadowTex = shadowTex;
  }

  private getTargetCount(density: TrafficDensity, playerX: number, playerZ: number): number {
    const areaFactor = this.network.getTrafficDensityFactor(playerX, playerZ);
    const base = density === 'low' ? 14 : density === 'high' ? 32 : 22;
    return Math.round(base * areaFactor);
  }

  public initAround(playerX: number, playerZ: number, density: TrafficDensity): void {
    this.clear();
    const count = this.getTargetCount(density, playerX, playerZ);
    for (let i = 0; i < count; i++) {
      this.spawnOne(playerX, playerZ, 28, 340);
    }
  }

  public clear(): void {
    for (const a of this.agents) {
      this.group.remove(a.mesh);
    }
    this.agents = [];
  }

  private spawnOne(playerX: number, playerZ: number, minDist: number, maxDist: number): void {
    // Pick a major node within [minDist, maxDist] of player
    const candidates: number[] = [];
    for (let i = 0; i < this.network.majorNodes.length; i++) {
      const nid = this.network.majorNodes[i];
      const [nx, nz] = this.network.nodes[nid];
      const d = Math.hypot(nx - playerX, nz - playerZ);
      if (d >= minDist && d <= maxDist) candidates.push(nid);
    }
    if (!candidates.length) return;
    const fromNode = candidates[Math.floor(Math.random() * candidates.length)];
    const edges = this.network.adj.get(fromNode);
    if (!edges || !edges.length) return;
    const edge = edges[Math.floor(Math.random() * edges.length)];

    const kind = KIND_WEIGHTS[Math.floor(Math.random() * KIND_WEIGHTS.length)];
    const colorPool =
      kind === 'sedan' ? SEDAN_COLORS
        : kind === 'bike' ? BIKE_COLORS
          : kind === 'bus' ? BUS_COLORS
            : kind === 'truck' ? TRUCK_COLORS
              : [0x1b7a43];
    const colorHex = colorPool[Math.floor(Math.random() * colorPool.length)];
    const mesh = buildTrafficVehicleMesh(kind, colorHex, this.shadowTex);
    this.group.add(mesh);

    const baseSpeed =
      kind === 'bike' ? 9.5 + Math.random() * 4.5
        : kind === 'auto' ? 6.8 + Math.random() * 3.0
          : kind === 'bus' ? 7.2 + Math.random() * 2.5
            : kind === 'truck' ? 6.5 + Math.random() * 2.2
              : 9.0 + Math.random() * 5.0;

    const laneOffset = Math.min(2.6, Math.max(1.3, edge.road.w * (kind === 'bike' ? 0.28 : 0.22)));
    const radius = kind === 'bus' ? 2.8 : kind === 'truck' ? 2.2 : kind === 'bike' ? 0.85 : kind === 'auto' ? 1.2 : 1.75;

    const t = Math.random() * 0.7;
    const [ax, az] = this.network.nodes[fromNode];
    const [bx, bz] = this.network.nodes[edge.to];
    const leftX = edge.dirZ;
    const leftZ = -edge.dirX;
    const x = ax + (bx - ax) * t + leftX * laneOffset;
    const z = az + (bz - az) * t + leftZ * laneOffset;
    const yaw = Math.atan2(-edge.dirX, -edge.dirZ);

    mesh.position.set(x, 0.06, z);
    mesh.rotation.y = yaw;

    this.agents.push({
      id: this.nextId++,
      kind,
      mesh,
      fromNode,
      toNode: edge.to,
      t,
      edgeLen: Math.max(1, edge.dist),
      baseSpeed,
      curSpeed: baseSpeed * 0.7,
      laneOffset,
      x,
      y: 0.06,
      z,
      yaw,
      radius,
      dirX: edge.dirX,
      dirZ: edge.dirZ,
    });
  }

  public update(
    dt: number,
    elapsedSec: number,
    playerX: number,
    playerZ: number,
    playerSpeed: number,
    density: TrafficDensity,
  ): void {
    const signals = this.network.getSignals();
    const targetCount = this.getTargetCount(density, playerX, playerZ);

    for (let i = this.agents.length - 1; i >= 0; i--) {
      const a = this.agents[i];
      const distPlayer = Math.hypot(a.x - playerX, a.z - playerZ);
      if (distPlayer > 410) {
        this.group.remove(a.mesh);
        this.agents.splice(i, 1);
        continue;
      }

      let desiredSpeed = a.baseSpeed;

      // 1. Slow down / stop for red traffic lights ahead
      for (let s = 0; s < signals.length; s++) {
        const sig = signals[s];
        const dx = sig.x - a.x;
        const dz = sig.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d < 28 && d > 6) {
          const forwardDot = (dx * a.dirX + dz * a.dirZ) / d;
          if (forwardDot > 0.65) {
            const state = this.network.getSignalStateAt(s, elapsedSec);
            if (state === 'red') {
              desiredSpeed = 0;
              break;
            }
            if (state === 'amber') {
              desiredSpeed = Math.min(desiredSpeed, 3.0);
            }
          }
        }
      }

      // 2. React to player vehicle ahead
      if (distPlayer < 22 && distPlayer > 0.1) {
        const dx = playerX - a.x;
        const dz = playerZ - a.z;
        const forwardDot = (dx * a.dirX + dz * a.dirZ) / distPlayer;
        if (forwardDot > 0.72) {
          desiredSpeed = distPlayer < 9 ? 0 : Math.min(desiredSpeed, Math.max(0, playerSpeed * 0.8));
        }
      }

      // 3. Keep safe spacing behind other traffic vehicles in same direction
      for (let j = 0; j < this.agents.length; j++) {
        if (i === j) continue;
        const o = this.agents[j];
        const dx = o.x - a.x;
        const dz = o.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d < a.radius + o.radius + 11 && d > 0.1) {
          const sameDir = a.dirX * o.dirX + a.dirZ * o.dirZ;
          const ahead = (dx * a.dirX + dz * a.dirZ) / d;
          if (sameDir > 0.5 && ahead > 0.76) {
            desiredSpeed = d < a.radius + o.radius + 4 ? 0 : Math.min(desiredSpeed, o.curSpeed * 0.82);
          }
        }
      }

      // Smooth acceleration / braking
      const rate = desiredSpeed < a.curSpeed ? 8.5 : 3.2;
      a.curSpeed += (desiredSpeed - a.curSpeed) * Math.min(1, dt * rate);

      a.t += (a.curSpeed * dt) / a.edgeLen;

      if (a.t >= 1) {
        // Choose next connected edge avoiding immediate U-turn when alternatives exist
        const prev = a.fromNode;
        a.fromNode = a.toNode;
        const edges = this.network.adj.get(a.fromNode) || [];
        const forwardChoices = edges.filter((e) => e.to !== prev);
        const pool = forwardChoices.length > 0 ? forwardChoices : edges;
        if (pool.length > 0) {
          const next = pool[Math.floor(Math.random() * pool.length)];
          a.toNode = next.to;
          a.edgeLen = Math.max(1, next.dist);
          a.dirX = next.dirX;
          a.dirZ = next.dirZ;
          a.laneOffset = Math.min(2.6, Math.max(1.3, next.road.w * (a.kind === 'bike' ? 0.28 : 0.22)));
          a.t = 0;
        } else {
          a.t = 0;
        }
      }

      const [ax, az] = this.network.nodes[a.fromNode];
      const [bx, bz] = this.network.nodes[a.toNode];
      const leftX = a.dirZ;
      const leftZ = -a.dirX;
      a.x = ax + (bx - ax) * a.t + leftX * a.laneOffset;
      a.z = az + (bz - az) * a.t + leftZ * a.laneOffset;
      a.y = this.network.getRoadElevationAt(a.x, a.z);
      const targetYaw = Math.atan2(-a.dirX, -a.dirZ);
      let dy = targetYaw - a.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      a.yaw += dy * Math.min(1, dt * 6);

      a.mesh.position.set(a.x, a.y, a.z);
      a.mesh.rotation.y = a.yaw;
    }

    // Replenish traffic around player dynamically
    if (this.agents.length < targetCount) {
      const toSpawn = Math.min(2, targetCount - this.agents.length);
      for (let k = 0; k < toSpawn; k++) {
        this.spawnOne(playerX, playerZ, 75, 360);
      }
    }
  }
}
