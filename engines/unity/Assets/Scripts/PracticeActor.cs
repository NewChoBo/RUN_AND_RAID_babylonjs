using System;
using System.Collections.Generic;
using UnityEngine;

namespace RunAndRaid.UnityHost
{
    internal sealed class PracticeActor
    {
        private readonly Animation animation;
        private readonly List<Material> materials = new();

        public GameObject Root { get; }
        public PracticeSessionHost.Clip[] Clips { get; }
        public float Height { get; }

        public PracticeActor(string name, Shader shader)
        {
            var model = Resources.Load<GameObject>($"PracticeModels/{name}");
            if (!model) throw new InvalidOperationException($"Could not load the {name} model.");
            Root = new GameObject(name);
            var instance = UnityEngine.Object.Instantiate(model, Root.transform);
            animation = instance.GetComponentInChildren<Animation>();
            animation.playAutomatically = false;
            animation.Stop();
            var clips = new List<PracticeSessionHost.Clip>();
            foreach (AnimationState state in animation)
                clips.Add(new PracticeSessionHost.Clip { name = state.name, length = state.length });
            Clips = clips.ToArray();

            foreach (var renderer in instance.GetComponentsInChildren<Renderer>())
            {
                var source = renderer.sharedMaterials;
                for (var i = 0; i < source.Length; i++)
                {
                    var original = source[i];
                    var surface = new Material(shader) { mainTexture = original.mainTexture };
                    materials.Add(surface);
                    source[i] = surface;
                }
                renderer.sharedMaterials = source;
                Height = Mathf.Max(Height, renderer.bounds.max.y - Root.transform.position.y);
            }
        }

        public void Draw(Vector3 point, float yaw, PracticeSessionHost.Pose pose, Color tint)
        {
            Root.transform.SetPositionAndRotation(point, Quaternion.Euler(0, yaw * Mathf.Rad2Deg, 0));
            Root.SetActive(!string.IsNullOrEmpty(pose?.clip));
            if (!Root.activeSelf) return;
            var clip = animation.GetClip(pose.clip);
            if (clip && clip.length > 0)
            {
                var time = pose.loop ? Mathf.Repeat(pose.seconds, clip.length) : Mathf.Clamp(pose.seconds, 0, clip.length);
                clip.SampleAnimation(animation.gameObject, time);
            }
            foreach (var material in materials) material.color = tint;
        }

        public void Dispose()
        {
            foreach (var material in materials) UnityEngine.Object.Destroy(material);
            UnityEngine.Object.Destroy(Root);
        }
    }
}
