using UnityEngine;

namespace RunAndRaid.UnityHost
{
    internal sealed class PracticeTerrain
    {
        private readonly GameObject root;
        private readonly Mesh mesh;
        private readonly Material ground, stone, scrub;

        public PracticeTerrain(PracticeSessionHost.Configuration rules, Shader shader)
        {
            root = new GameObject("Survival terrain");
            ground = new Material(shader);
            ground.SetFloat("_Terrain", 1);
            ColorUtility.TryParseHtmlString(rules.grassColor, out var grassColor);
            ColorUtility.TryParseHtmlString(rules.pathColor, out var pathColor);
            ColorUtility.TryParseHtmlString(rules.stoneColor, out var stoneColor);
            ColorUtility.TryParseHtmlString(rules.scrubColor, out var scrubColor);
            stone = new Material(shader) { color = stoneColor };
            scrub = new Material(shader) { color = scrubColor };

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
                colors[index] = Color.Lerp(grassColor, pathColor, tint.blend) * tint.shade;
                if (x == tiles || z == tiles) continue;
                int triangle = (z * tiles + x) * 6;
                indices[triangle] = index;
                indices[triangle + 1] = index + side;
                indices[triangle + 2] = index + 1;
                indices[triangle + 3] = index + 1;
                indices[triangle + 4] = index + side;
                indices[triangle + 5] = index + side + 1;
            }
            mesh = new Mesh
            {
                name = "Survival ground",
                vertices = vertices,
                normals = normals,
                uv = uv,
                colors = colors,
                triangles = indices,
            };
            root.AddComponent<MeshFilter>().sharedMesh = mesh;
            root.AddComponent<MeshRenderer>().sharedMaterial = ground;
            foreach (var prop in rules.props)
            {
                bool isStone = prop.kind == "stone";
                var item = GameObject.CreatePrimitive(isStone ? PrimitiveType.Cube : PrimitiveType.Sphere);
                item.name = prop.kind;
                item.transform.SetParent(root.transform);
                item.transform.SetPositionAndRotation(new Vector3(prop.x, prop.height / 2, prop.z),
                    Quaternion.Euler(0, prop.yaw * Mathf.Rad2Deg, 0));
                item.transform.localScale = new Vector3(prop.width, prop.height, prop.width * 0.8f);
                item.GetComponent<Renderer>().sharedMaterial = isStone ? stone : scrub;
                Object.Destroy(item.GetComponent<Collider>());
            }
        }

        public void Dispose()
        {
            Object.Destroy(root);
            Object.Destroy(mesh);
            Object.Destroy(ground);
            Object.Destroy(stone);
            Object.Destroy(scrub);
        }
    }
}
