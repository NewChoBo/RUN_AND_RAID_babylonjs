using System.Collections.Generic;
using UnityEngine;

namespace RunAndRaid.UnityHost
{
    /// <summary>The survival field built from the shared terrain tint, props and ground texture.</summary>
    internal sealed class PracticeTerrain
    {
        private readonly GameObject root;
        private readonly List<Object> owned = new();

        public PracticeTerrain(PracticeContract.Configuration rules, PracticeLook look, Shader ground, Shader legacy)
        {
            root = new GameObject("Survival terrain");
            var shader = look.Lights ? ground : legacy;
            var linear = QualitySettings.activeColorSpace == ColorSpace.Linear;
            Color Parse(string hex)
            {
                ColorUtility.TryParseHtmlString(hex, out var color);
                return color;
            }
            Material Finish(Color color, float tint, Texture texture = null)
            {
                var material = new Material(shader) { color = color };
                material.SetFloat("_Terrain", tint);
                if (texture)
                {
                    material.mainTexture = texture;
                    material.mainTextureScale = Vector2.one * rules.groundRepeat;
                }
                owned.Add(material);
                return material;
            }

            var grass = Parse(rules.grassColor);
            var path = Parse(rules.pathColor);
            var texture = look.Ground ? Resources.Load<Texture2D>("PracticeGround") : null;
            var soil = Finish(Color.white, 1, texture);
            var stone = Finish(Parse(rules.stoneColor), 0);
            var scrub = Finish(Parse(rules.scrubColor), 0);

            int tiles = rules.subdivisions, side = tiles + 1;
            var vertices = new Vector3[side * side];
            var normals = new Vector3[vertices.Length];
            var uv = new Vector2[vertices.Length];
            var colors = new Color[vertices.Length];
            var indices = new int[tiles * tiles * 6];
            for (var z = 0; z < side; z++)
            for (var x = 0; x < side; x++)
            {
                int index = z * side + x;
                float u = (float)x / tiles, v = (float)z / tiles;
                vertices[index] = new Vector3((u - 0.5f) * rules.fieldSize, 0, (v - 0.5f) * rules.fieldSize);
                normals[index] = Vector3.up;
                uv[index] = new Vector2(u, v);
                var tint = rules.terrain[index];
                var color = Color.Lerp(grass, path, tint.blend) * tint.shade;
                color.a = 1;
                // Mesh colours bypass Unity's sRGB conversion, unlike material colours.
                colors[index] = linear ? color.linear : color;
                if (x == tiles || z == tiles) continue;
                int triangle = (z * tiles + x) * 6;
                indices[triangle] = index;
                indices[triangle + 1] = index + side;
                indices[triangle + 2] = index + 1;
                indices[triangle + 3] = index + 1;
                indices[triangle + 4] = index + side;
                indices[triangle + 5] = index + side + 1;
            }
            var field = new Mesh
            {
                name = "Survival ground",
                indexFormat = UnityEngine.Rendering.IndexFormat.UInt32,
                vertices = vertices,
                normals = normals,
                uv = uv,
                colors = colors,
                triangles = indices,
            };
            owned.Add(field);
            Add("meadow", field, soil, Vector3.zero, Quaternion.identity, Vector3.one, look.Shadows);

            var outside = Quad(200);
            owned.Add(outside);
            Add("beyond field", outside, Finish(Parse(rules.scrubColor), 0), new Vector3(0, -0.12f, 0), Quaternion.identity, Vector3.one, false);

            // Babylon draws props as radius-1 icospheres scaled by width, height and 0.43.
            var rock = Icosahedron();
            owned.Add(rock);
            foreach (var prop in rules.props)
            {
                Add(prop.kind, rock, prop.kind == "stone" ? stone : scrub, new Vector3(prop.x, 0.06f, prop.z),
                    Quaternion.Euler(0, prop.yaw * Mathf.Rad2Deg, 0), new Vector3(prop.width, prop.height, 0.43f), look.Shadows);
            }
        }

        private void Add(string name, Mesh mesh, Material material, Vector3 position, Quaternion rotation, Vector3 scale, bool shadows)
        {
            var item = new GameObject(name);
            item.transform.SetParent(root.transform);
            item.transform.SetPositionAndRotation(position, rotation);
            item.transform.localScale = scale;
            item.AddComponent<MeshFilter>().sharedMesh = mesh;
            var renderer = item.AddComponent<MeshRenderer>();
            renderer.sharedMaterial = material;
            renderer.receiveShadows = shadows;
            renderer.shadowCastingMode = shadows ? UnityEngine.Rendering.ShadowCastingMode.On : UnityEngine.Rendering.ShadowCastingMode.Off;
        }

        private static Mesh Quad(float size)
        {
            var half = size / 2;
            return new Mesh
            {
                name = "field edge",
                vertices = new[] { new Vector3(-half, 0, -half), new Vector3(-half, 0, half), new Vector3(half, 0, half), new Vector3(half, 0, -half) },
                normals = new[] { Vector3.up, Vector3.up, Vector3.up, Vector3.up },
                uv = new[] { Vector2.zero, Vector2.up, Vector2.one, Vector2.right },
                colors = new[] { Color.white, Color.white, Color.white, Color.white },
                triangles = new[] { 0, 1, 2, 0, 2, 3 },
            };
        }

        /// <summary>Flat-shaded unit icosahedron, matching Babylon's one-subdivision icosphere.</summary>
        private static Mesh Icosahedron()
        {
            float t = (1 + Mathf.Sqrt(5)) / 2;
            var corners = new[]
            {
                new Vector3(-1, t, 0), new Vector3(1, t, 0), new Vector3(-1, -t, 0), new Vector3(1, -t, 0),
                new Vector3(0, -1, t), new Vector3(0, 1, t), new Vector3(0, -1, -t), new Vector3(0, 1, -t),
                new Vector3(t, 0, -1), new Vector3(t, 0, 1), new Vector3(-t, 0, -1), new Vector3(-t, 0, 1),
            };
            int[] faces =
            {
                0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
                3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
            };
            var vertices = new Vector3[faces.Length];
            var colors = new Color[faces.Length];
            var indices = new int[faces.Length];
            for (var i = 0; i < faces.Length; i++)
            {
                vertices[i] = corners[faces[i]].normalized;
                colors[i] = Color.white;
                // cross(b - a, c - a) already points outward, which Unity treats as the front.
                indices[i] = i;
            }
            var mesh = new Mesh { name = "field prop", vertices = vertices, colors = colors, triangles = indices };
            mesh.RecalculateNormals();
            return mesh;
        }

        public void Dispose()
        {
            Object.Destroy(root);
            foreach (var item in owned) Object.Destroy(item);
        }
    }
}
