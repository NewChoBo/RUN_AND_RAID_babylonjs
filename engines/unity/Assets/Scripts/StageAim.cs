using System;
using System.Collections.Generic;
using UnityEngine;
using W = RunAndRaid.UnityHost.StageContract;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// A rigid part of one model copy hung from a pivot on its mount, so a frame can turn it toward
    /// a point (`NodeFrame.aims`). The contract's turn is a yaw about the mount's upright axis, then a
    /// pitch, with no roll: Unity's `Quaternion.LookRotation` with that upright axis gives it. A part
    /// no aim names goes back to how the pose left it.
    /// </summary>
    internal sealed class StageAim
    {
        /// <summary>How far behind the front of a part its front face reaches, in metres.</summary>
        private const float FrontFace = 0.008f;

        private readonly Transform mount, pivot;
        private readonly Vector3 up;
        /// <summary>The pivot's rest frame in its mount: forward is where the part faced when bound.</summary>
        private readonly Quaternion rest;

        private StageAim(Transform part)
        {
            mount = part.parent;
            pivot = new GameObject(part.name + " aim").transform;
            pivot.SetParent(mount, false);
            pivot.localPosition = mount.InverseTransformPoint(Front(part));
            pivot.localRotation = Quaternion.identity;
            pivot.localScale = Vector3.one;
            part.SetParent(pivot, true);
            up = mount.InverseTransformDirection(Vector3.up).normalized;
            rest = Quaternion.LookRotation(mount.InverseTransformDirection(Vector3.forward), up);
        }

        /// <summary>
        /// The middle of the part's front face at rest (its vertices within 8 mm of its farthest +Z),
        /// set back to the plane z = 0, as the Babylon driver hangs a part. Unity has no front-face
        /// query, so the part's own vertices are read; a part without them turns on its origin.
        /// </summary>
        private static Vector3 Front(Transform part)
        {
            var front = part.position;
            if (part.TryGetComponent<MeshFilter>(out var filter) && filter.sharedMesh && filter.sharedMesh.isReadable)
            {
                var vertices = filter.sharedMesh.vertices;
                var reach = float.NegativeInfinity;
                foreach (var vertex in vertices) reach = Mathf.Max(reach, part.TransformPoint(vertex).z);
                var sum = Vector3.zero;
                var rim = 0;
                foreach (var vertex in vertices)
                {
                    var world = part.TransformPoint(vertex);
                    if (reach - world.z > FrontFace) continue;
                    sum += world;
                    rim++;
                }
                if (rim > 0) front = sum / rim;
            }
            return new Vector3(front.x, front.y, 0);
        }

        /// <summary>The parts of a model copy that `aims` name: the first part whose name matches.</summary>
        public static Dictionary<string, StageAim> Bind(Transform root, W.AimPart[] aims)
        {
            var bound = new Dictionary<string, StageAim>();
            if (aims == null || aims.Length == 0) return bound;
            var parts = root.GetComponentsInChildren<Transform>(true);
            foreach (var aim in aims)
            {
                var pattern = new System.Text.RegularExpressions.Regex(aim.pattern ?? "");
                var part = Array.Find(parts, candidate => candidate != root && candidate.parent && pattern.IsMatch(candidate.name));
                if (part) bound[aim.name] = new StageAim(part);
            }
            return bound;
        }

        public void Aim(Vector3 target)
        {
            var toward = mount.InverseTransformPoint(target) - pivot.localPosition;
            if (toward.sqrMagnitude < 1e-8f) return;
            pivot.localRotation = Quaternion.LookRotation(toward, up) * Quaternion.Inverse(rest);
        }

        public void Rest() => pivot.localRotation = Quaternion.identity;
    }
}
