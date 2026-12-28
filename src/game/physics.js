import RAPIER from '@dimforge/rapier3d-compat';

/**
 * Initializes the Rapier.js WASM physics engine and creates the world.
 * Uses a fixed timestep friendly configuration tuned for vehicle simulation.
 */
export async function createPhysicsWorld() {
  await RAPIER.init();

  // Realistic Earth gravity (9.81 m/s^2) so slopes, crests, and hills behave authentically
  const gravity = { x: 0.0, y: -9.81, z: 0.0 };
  const world = new RAPIER.World(gravity);

  // Use a slightly higher solver iteration count for crisp chassis & wall collisions
  world.integrationParameters.numSolverIterations = 8;

  return { RAPIER, world };
}
