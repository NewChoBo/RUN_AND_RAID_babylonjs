import type { CameraPose, PerspectiveLens } from '#engine-interface/camera.ts';
import type { Vec3 } from '#engine-interface/vec3.ts';
import type { SceneViewport, ScreenPoint } from '#engine-interface/viewport.ts';

/** The rendered rectangle in the host's input space. */
export interface ViewRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Normalized screen position, top-left origin, with clip-space depth in [-1, 1] when visible. */
export type ProjectedPoint = Readonly<{ x: number; y: number; depth: number }>;

export function visibleProjectedPoint(point: ProjectedPoint): ProjectedPoint | null {
  const { x, y, depth } = point;
  return Math.abs(depth) <= 1 && x >= 0 && x <= 1 && y >= 0 && y <= 1 ? point : null;
}

const sub = (a: Vec3, b: Vec3) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
function normalize(v: Vec3) {
  const length = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / length, y: v.y / length, z: v.z / length };
}

/**
 * Project and cast rays for a camera that follows a shared pose.
 * Hosts whose camera applies the same pose and vertical field of view, such as Unity or Unreal,
 * can answer aim and overlay queries without reading the engine camera back.
 */
export function perspectiveViewport(
  currentPose: () => CameraPose,
  lens: PerspectiveLens,
  rect: () => ViewRect,
): SceneViewport & { project(point: Vec3): ProjectedPoint } {
  const basis = () => {
    const pose = currentPose();
    const forward = normalize(sub(pose.look, pose.eye));
    // Game space keeps +X right, +Y up and +Z forward, so right = up × forward.
    const right = normalize(cross({ x: 0, y: 1, z: 0 }, forward));
    return { forward, right, up: cross(forward, right) };
  };
  const tangent = Math.tan(lens.fov / 2);

  function project(point: Vec3): ProjectedPoint {
    const { forward, right, up } = basis();
    const { width, height } = rect();
    const offset = sub(point, currentPose().eye);
    const depth = dot(offset, forward);
    const aspect = width / height || 1;
    const x = dot(offset, right) / (depth * tangent * aspect);
    const y = dot(offset, up) / (depth * tangent);
    const { near, far } = lens;
    return {
      x: (1 + x) / 2,
      y: (1 - y) / 2,
      depth: (far + near) / (far - near) - (2 * far * near) / ((far - near) * depth),
    };
  }

  return {
    project,
    rayAt(cursor: ScreenPoint) {
      const { left, top, width, height } = rect();
      if (!width || !height) return;
      const { forward, right, up } = basis();
      const x = (((cursor.clientX - left) / width) * 2 - 1) * tangent * (width / height);
      const y = (1 - ((cursor.clientY - top) / height) * 2) * tangent;
      return {
        origin: currentPose().eye,
        direction: normalize({
          x: forward.x + right.x * x + up.x * y,
          y: forward.y + right.y * x + up.y * y,
          z: forward.z + right.z * x + up.z * y,
        }),
      };
    },
    projectToScreen(point: Vec3) {
      const { left, top, width, height } = rect();
      const { x, y } = project(point);
      return { clientX: left + x * width, clientY: top + y * height };
    },
  };
}

/** Screen-space box of an upright actor, for the shared target picker. */
export function projectActorBox(
  project: (point: Vec3) => ProjectedPoint,
  rect: ViewRect,
  position: Vec3,
  yaw: number,
  box: { foot: number; head: number; halfWidth: number; halfDepth: number },
) {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  let depth = Infinity;
  for (const y of [box.foot, box.head]) {
    for (const x of [-box.halfWidth, box.halfWidth]) {
      for (const z of [-box.halfDepth, box.halfDepth]) {
        const screen = project({
          x: position.x + x * cos + z * sin,
          y: position.y + y,
          z: position.z - x * sin + z * cos,
        });
        if (Math.abs(screen.depth) > 1) continue;
        const px = rect.left + screen.x * rect.width;
        const py = rect.top + screen.y * rect.height;
        left = Math.min(left, px);
        right = Math.max(right, px);
        top = Math.min(top, py);
        bottom = Math.max(bottom, py);
        depth = Math.min(depth, screen.depth);
      }
    }
  }
  return { bounds: { left, right, top, bottom }, depth };
}
