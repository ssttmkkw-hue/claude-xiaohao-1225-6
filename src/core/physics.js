// Thin wrapper around the Rapier rigid-body world.
// Everything that touches Rapier directly lives here or in game/arenaWorld.js.
import RAPIER from '@dimforge/rapier3d-compat';

export { RAPIER };

export const GRAVITY = 18; // toy-scale gravity: snappier than 9.81 at this size
export const FIXED_DT = 1 / 60;

// Collision groups. The ghost ball swaps to GHOST membership, whose filter
// leaves out ordinary blocks.
export const GROUP = {
  STATIC: 1,
  BLOCK: 2,
  SOLID: 4,
  BALL: 8,
  GHOST: 16,
  DEBRIS: 32,
};
export const groups = (member, filter = 0xffff) =>
  (((member & 0xffff) << 16) | (filter & 0xffff)) >>> 0;

let ready = null;
export function initPhysics() {
  ready ??= RAPIER.init().then(() => RAPIER);
  return ready;
}

export class Physics {
  constructor() {
    this.world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
    this.world.timestep = FIXED_DT;
    this.world.numSolverIterations = 8;
    this.queue = new RAPIER.EventQueue(true);
    this.owners = new Map(); // collider handle -> entity
  }

  // Advances one fixed step and reports every contact that started in it.
  step(onContact) {
    this.world.step(this.queue);
    this.queue.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const a = this.owners.get(h1);
      const b = this.owners.get(h2);
      if (a && b && a !== b) onContact(a, b);
    });
  }

  // First thing a ray meets, as { entity, toi } or null.
  castRay(origin, dir, maxToi, excludeBody) {
    const ray = new RAPIER.Ray(origin, dir);
    const hit = this.world.castRay(ray, maxToi, true, undefined, undefined, undefined, excludeBody);
    if (!hit) return null;
    return {
      entity: this.owners.get(hit.collider.handle),
      toi: hit.timeOfImpact ?? hit.toi,
    };
  }

  dispose() {
    this.owners.clear();
    this.queue.free();
    this.world.free();
  }
}
