import * as THREE from 'three';
import type { GuwahatiRoadNetwork } from '../world/roadNetwork';
import {
  buildTrafficMeshForSpec,
  disposeTrafficMesh,
  type TrafficVehicleKind,
} from '../world/vehicleModels';
import { classifyTrafficZone, pickTrafficVehicleSpec } from './trafficDistribution';
import type { TrafficDensity } from './types';

export interface TrafficAgent {
  id: number;
  modelId: string;
  kind: TrafficVehicleKind;
  mesh: THREE.Group;
  fromNode: number;
  toNode: number;
  edgeYA: number;
  edgeYB: number;
  t: number; // 0..1 along current edge
  edgeLen: number;
  baseSpeed: number;
  curSpeed: number;
  laneOffset: number;
  targetLaneOffset: number;
  laneIndex: number; // 0 = outer left (slow), 1 = inner right (fast/overtake)
  roadIndex: number;
  laneChangeCooldown: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  radius: number;
  dirX: number;
  dirZ: number;
}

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
      disposeTrafficMesh(a.mesh);
    }
    this.agents = [];
  }

  private spawnOne(playerX: number, playerZ: number, minDist: number, maxDist: number): void {
    const candidates: number[] = [];
    for (let i = 0; i < this.network.majorNodes.length; i++) {
      const nid = this.network.majorNodes[i];
      const [nx, nz] = this.network.nodes[nid];
      const d = Math.hypot(nx - playerX, nz - playerZ);
      if (d >= minDist && d <= maxDist) {
        const legalEdges = this.network.trafficAdj.get(nid);
        if (legalEdges && legalEdges.length > 0) candidates.push(nid);
      }
    }
    if (!candidates.length) return;
    const fromNode = candidates[Math.floor(Math.random() * candidates.length)];
    const edges = this.network.trafficAdj.get(fromNode);
    if (!edges || !edges.length) return;
    const edge = edges[Math.floor(Math.random() * edges.length)];

    const t = Math.random() * 0.7;
    const [ax, az] = this.network.nodes[fromNode];
    const [bx, bz] = this.network.nodes[edge.to];
    const spawnX = ax + (bx - ax) * t;
    const spawnZ = az + (bz - az) * t;
    const lm = this.network.getNearestLandmark(spawnX, spawnZ);
    const zone = classifyTrafficZone(edge.road.hw, `${lm.landmark.area} ${lm.landmark.name}`);
    const recentIds = this.agents.slice(-10).map((a) => a.modelId);
    const { spec, kind } = pickTrafficVehicleSpec(zone, recentIds);

    const isTwoWheel = kind === 'bike' || kind === 'scooter';
    const isSlowHeavy =
      kind === 'bus' || kind === 'truck' || kind === 'mini_truck' || kind === 'auto' || kind === 'erickshaw' || kind === 'scooter';
    const legalLanes = this.network.getLaneOffsetsForRoad(edge.roadIndex);
    const laneIndex = legalLanes.length >= 2 ? (isSlowHeavy ? 0 : Math.random() < 0.62 ? 1 : 0) : 0;
    const laneOffset = legalLanes[laneIndex];
    const leftX = edge.dirZ;
    const leftZ = -edge.dirX;
    const x = spawnX + leftX * laneOffset;
    const z = spawnZ + leftZ * laneOffset;
    const edgeBias = this.network.getRoadSurfaceBias(edge.roadIndex);
    const y = edge.yA + edgeBias + (edge.yB - edge.yA) * t;

    // Prevent overlapping spawns against existing vehicles
    for (let k = 0; k < this.agents.length; k++) {
      if (Math.hypot(this.agents[k].x - x, this.agents[k].z - z) < 10) return;
    }

    const paintHexStr =
      spec.paints.length > 0
        ? spec.paints[Math.floor(Math.random() * spec.paints.length)].hex
        : spec.defaultPaint;
    const colorHex = parseInt(paintHexStr.replace('#', ''), 16) || 0xebe8e0;
    const mesh = buildTrafficMeshForSpec(spec, colorHex, this.shadowTex);
    this.group.add(mesh);

    const maxMs = Math.max(4.5, (spec.topSpeedKmh / 3.6) * 0.48);
    const baseSpeed =
      spec.isEmergency
        ? 11.2 + Math.random() * 3.8
        : kind === 'bike'
          ? Math.min(maxMs, 9.6 + Math.random() * 4.2)
          : kind === 'scooter'
            ? Math.min(maxMs, 8.0 + Math.random() * 2.8)
            : kind === 'erickshaw'
              ? 4.8 + Math.random() * 1.8
              : kind === 'auto'
                ? 6.6 + Math.random() * 2.6
                : kind === 'bus'
                  ? 7.0 + Math.random() * 2.5
                  : kind === 'truck'
                    ? 6.4 + Math.random() * 2.2
                    : kind === 'mini_truck'
                      ? 7.4 + Math.random() * 2.4
                      : kind === 'suv'
                        ? 9.4 + Math.random() * 4.5
                        : 8.8 + Math.random() * 4.5;

    const radius = Math.max(0.85, Math.min(3.1, Math.max(spec.width * 0.55, spec.length * 0.28)));
    const yaw = Math.atan2(-edge.dirX, -edge.dirZ);

    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;

    // Initial LOD state based on player distance
    const initDist = Math.hypot(x - playerX, z - playerZ);
    const near = mesh.getObjectByName('lod_near');
    const far = mesh.getObjectByName('lod_far');
    if (near && far) {
      near.visible = initDist < 62;
      far.visible = initDist >= 62;
    }

    this.agents.push({
      id: this.nextId++,
      modelId: spec.id,
      kind,
      mesh,
      fromNode,
      toNode: edge.to,
      edgeYA: edge.yA + edgeBias,
      edgeYB: edge.yB + edgeBias,
      t,
      edgeLen: Math.max(1, edge.dist),
      baseSpeed,
      curSpeed: baseSpeed * 0.7,
      laneOffset,
      targetLaneOffset: laneOffset,
      laneIndex,
      roadIndex: edge.roadIndex,
      laneChangeCooldown: 0,
      x,
      y,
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
        disposeTrafficMesh(a.mesh);
        this.agents.splice(i, 1);
        continue;
      }

      let desiredSpeed = a.baseSpeed;

      // 1. Slow down / stop for two-phase traffic signals ahead (per approach direction!)
      for (let s = 0; s < signals.length; s++) {
        const sig = signals[s];
        const dx = sig.x - a.x;
        const dz = sig.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d < 28 && d > 5.5) {
          const forwardDot = (dx * a.dirX + dz * a.dirZ) / d;
          if (forwardDot > 0.65) {
            const state = this.network.getSignalStateForApproach(s, elapsedSec, a.dirX, a.dirZ);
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

      // 2. Slow gently when approaching junction endpoints
      if (a.t > 0.78 && a.edgeLen > 12) {
        const nextEdges = this.network.trafficAdj.get(a.toNode);
        if (nextEdges && nextEdges.length > 1) {
          desiredSpeed = Math.min(desiredSpeed, a.baseSpeed * 0.72);
        }
      }

      // 3. React to player vehicle ahead
      if (distPlayer < 22 && distPlayer > 0.1) {
        const dx = playerX - a.x;
        const dz = playerZ - a.z;
        const forwardDot = (dx * a.dirX + dz * a.dirZ) / distPlayer;
        if (forwardDot > 0.72) {
          desiredSpeed = distPlayer < 9 ? 0 : Math.min(desiredSpeed, Math.max(0, playerSpeed * 0.8));
        }
      }

      // 4. Keep safe spacing behind vehicles in same lane & overtake on the RIGHT (Indian LHT!) on 2-lane carriageways
      a.laneChangeCooldown = Math.max(0, a.laneChangeCooldown - dt);
      const legalLanes = this.network.getLaneOffsetsForRoad(a.roadIndex);
      let blockedInLane = false;
      for (let j = 0; j < this.agents.length; j++) {
        if (i === j) continue;
        const o = this.agents[j];
        if (Math.abs(o.y - a.y) > 2.2) continue;
        const dx = o.x - a.x;
        const dz = o.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d < a.radius + o.radius + 14 && d > 0.1) {
          const sameDir = a.dirX * o.dirX + a.dirZ * o.dirZ;
          const ahead = (dx * a.dirX + dz * a.dirZ) / d;
          const sameLane = Math.abs(o.laneOffset - a.laneOffset) < 1.9;
          if (sameDir > 0.5 && ahead > 0.72 && sameLane) {
            blockedInLane = true;
            // Attempt right-side overtake into inner fast lane (laneIndex 1) if clear
            if (
              legalLanes.length >= 2 &&
              a.laneIndex === 0 &&
              a.laneChangeCooldown <= 0 &&
              a.baseSpeed > o.curSpeed + 1.2 &&
              a.kind !== 'truck' &&
              a.kind !== 'bus'
            ) {
              const targetOff = legalLanes[1];
              let laneClear = true;
              for (let m = 0; m < this.agents.length; m++) {
                if (m === i) continue;
                const cand = this.agents[m];
                if (Math.abs(cand.y - a.y) > 2.2) continue;
                if (Math.abs(cand.laneOffset - targetOff) > 1.7) continue;
                if (Math.hypot(cand.x - a.x, cand.z - a.z) < 13) {
                  laneClear = false;
                  break;
                }
              }
              if (laneClear) {
                a.laneIndex = 1;
                a.targetLaneOffset = targetOff;
                a.laneChangeCooldown = 3.5;
                blockedInLane = false;
              }
            }
            if (blockedInLane) {
              desiredSpeed = d < a.radius + o.radius + 4.2 ? 0 : Math.min(desiredSpeed, o.curSpeed * 0.85);
            }
          }
        }
      }

      // Smoothly return fast cars/bikes to outer left lane when clear? Keep light distribution so both lanes stay lively
      a.laneOffset += (a.targetLaneOffset - a.laneOffset) * Math.min(1, dt * 2.4);

      // Smooth acceleration / braking
      const rate = desiredSpeed < a.curSpeed ? 8.5 : 3.2;
      a.curSpeed += (desiredSpeed - a.curSpeed) * Math.min(1, dt * rate);

      a.t += (a.curSpeed * dt) / a.edgeLen;

      if (a.t >= 1) {
        const prev = a.fromNode;
        a.fromNode = a.toNode;
        // Strictly prefer legal one-way outgoing edges via trafficAdj
        let edges = this.network.trafficAdj.get(a.fromNode) || [];
        if (edges.length === 0) {
          // Graceful recycle if reaching a clipped one-way boundary dead end
          this.group.remove(a.mesh);
          disposeTrafficMesh(a.mesh);
          this.agents.splice(i, 1);
          continue;
        }
        const forwardChoices = edges.filter((e) => e.to !== prev);
        const pool = forwardChoices.length > 0 ? forwardChoices : edges;
        const next = pool[Math.floor(Math.random() * pool.length)];
        const turnDot = a.dirX * next.dirX + a.dirZ * next.dirZ;
        if (turnDot < 0.7) {
          a.curSpeed = Math.min(a.curSpeed, a.baseSpeed * 0.55);
        }
        a.toNode = next.to;
        const nextBias = this.network.getRoadSurfaceBias(next.roadIndex);
        a.edgeYA = next.yA + nextBias;
        a.edgeYB = next.yB + nextBias;
        a.edgeLen = Math.max(1, next.dist);
        a.dirX = next.dirX;
        a.dirZ = next.dirZ;
        a.roadIndex = next.roadIndex;
        const nextLanes = this.network.getLaneOffsetsForRoad(next.roadIndex);
        const isSlowHeavy =
          a.kind === 'bus' || a.kind === 'truck' || a.kind === 'mini_truck' || a.kind === 'auto' || a.kind === 'erickshaw' || a.kind === 'scooter';
        a.laneIndex = nextLanes.length >= 2 ? (isSlowHeavy ? 0 : a.laneIndex % nextLanes.length) : 0;
        a.targetLaneOffset = nextLanes[a.laneIndex];
        a.t = 0;
      }

      const [ax, az] = this.network.nodes[a.fromNode];
      const [bx, bz] = this.network.nodes[a.toNode];
      const leftX = a.dirZ;
      const leftZ = -a.dirX;
      a.x = ax + (bx - ax) * a.t + leftX * a.laneOffset;
      a.z = az + (bz - az) * a.t + leftZ * a.laneOffset;
      // Track exact active edge elevation so AI vehicles never snap off flyover decks
      a.y = a.edgeYA + (a.edgeYB - a.edgeYA) * a.t;
      const targetYaw = Math.atan2(-a.dirX, -a.dirZ);
      let dy = targetYaw - a.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      a.yaw += dy * Math.min(1, dt * 6);

      a.mesh.position.set(a.x, a.y, a.z);
      a.mesh.rotation.y = a.yaw;

      // 2-tier distance LOD switch (near sculpted model < 62m, lightweight silhouette >= 62m)
      const near = a.mesh.getObjectByName('lod_near');
      const far = a.mesh.getObjectByName('lod_far');
      if (near && far) {
        const useNear = distPlayer < 62;
        if (near.visible !== useNear) {
          near.visible = useNear;
          far.visible = !useNear;
        }
      }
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
