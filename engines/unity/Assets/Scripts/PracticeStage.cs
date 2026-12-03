using System;
using UnityEngine;

namespace RunAndRaid.UnityHost
{
    public sealed class PracticeStage : MonoBehaviour
    {
        private static readonly string[] SkillNames = { "Slam", "Leap", "Spin", "Throw" };
        private readonly PracticeSessionHost.InputFrame input = new() { auto = true };
        private PracticeSessionHost session;
        private PracticeSessionHost.Frame frame;
        private PracticeActor player, slime;
        private PracticeTerrain terrain;
        private Shader shader;
        private Camera view;
        private bool paused;
        private string failure;
        private float remaining, playerFlash, slimeFlash;

        private void Start()
        {
            try
            {
                view = gameObject.AddComponent<Camera>();
                view.clearFlags = CameraClearFlags.SolidColor;
                view.backgroundColor = new Color(0.27f, 0.36f, 0.43f);
                shader = Resources.Load<Shader>("PracticeSurface");
                player = new PracticeActor("Hammer", shader);
                slime = new PracticeActor("Slime", shader);
                session = new PracticeSessionHost(Resources.Load<TextAsset>("RaidPractice"),
                    new PracticeSessionHost.Models { hero = player.Clips, slime = slime.Clips, heroHeight = player.Height });
            }
            catch (Exception error) { Fail(error); }
        }

        private void Update()
        {
            if (paused || session == null || failure != null) return;
            try
            {
                if (!session.PollReady()) return;
                if (frame == null)
                {
                    var rules = session.Rules;
                    terrain = new PracticeTerrain(rules, shader);
                    player.Root.transform.localScale = Vector3.one * rules.heroScale;
                    slime.Root.transform.localScale = Vector3.one * rules.slimeScale;
                    view.fieldOfView = rules.lens.fov * Mathf.Rad2Deg;
                    view.nearClipPlane = rules.lens.near;
                    view.farClipPlane = rules.lens.far;
                    frame = session.Read();
                    Debug.Log($"Raid Unity stage ready. rules={rules.rulesVersion} tickRate={rules.tickRate}");
                }

                ReadControls();
                var tickSeconds = 1f / session.Rules.tickRate;
                remaining = Mathf.Min(remaining + Time.unscaledDeltaTime, 5 * tickSeconds);
                while (remaining >= tickSeconds)
                {
                    remaining -= tickSeconds;
                    frame = session.Step(input);
                    if (frame.tick == 1) Debug.Log("Raid Unity stage advanced its first tick.");
                    if (frame.playerTookHit) playerFlash = 0.16f;
                    if (frame.enemyTookHit) slimeFlash = 0.16f;
                    input.jump = input.shoot = false;
                    input.skill = "";
                }
                DrawFrame();
            }
            catch (Exception error) { Fail(error); }
        }

        private void ReadControls()
        {
            input.right = Axis(KeyCode.D, KeyCode.RightArrow, KeyCode.A, KeyCode.LeftArrow);
            input.forward = Axis(KeyCode.W, KeyCode.UpArrow, KeyCode.S, KeyCode.DownArrow);
            input.jump |= Input.GetKeyDown(KeyCode.Space);
            input.shoot |= Input.GetMouseButtonDown(0);
            if (Input.GetKeyDown(KeyCode.Tab)) input.auto = !input.auto;
            if (Input.GetKeyDown(KeyCode.Alpha1)) input.skill = "q";
            if (Input.GetKeyDown(KeyCode.Alpha2)) input.skill = "w";
            if (Input.GetKeyDown(KeyCode.Alpha3)) input.skill = "e";
            if (Input.GetKeyDown(KeyCode.Alpha4)) input.skill = "r";
            var ray = view.ScreenPointToRay(Input.mousePosition);
            input.aimWorld = new Plane(Vector3.up, Vector3.zero).Raycast(ray, out float distance);
            if (input.aimWorld)
            {
                var point = ray.GetPoint(distance);
                input.aimX = point.x;
                input.aimZ = point.z;
            }
        }

        private static float Axis(KeyCode positive, KeyCode alternatePositive, KeyCode negative, KeyCode alternateNegative)
        {
            return (Input.GetKey(positive) || Input.GetKey(alternatePositive) ? 1 : 0)
                 - (Input.GetKey(negative) || Input.GetKey(alternateNegative) ? 1 : 0);
        }

        private void DrawFrame()
        {
            var hero = frame.runners[0];
            var enemy = frame.runners[1];
            player.Draw(new Vector3(hero.x, frame.height, hero.z), frame.facing, frame.heroPose,
                Color.Lerp(Color.white, new Color(1, 0.35f, 0.30f), playerFlash / 0.16f));
            slime.Draw(new Vector3(enemy.x, frame.slimeHeight, enemy.z), frame.slimeYaw, frame.slimePose,
                Color.Lerp(Color.white, new Color(1, 0.65f, 0.40f), slimeFlash / 0.16f));
            view.transform.position = frame.camera.eye;
            view.transform.LookAt(frame.camera.look);
            playerFlash = Mathf.Max(0, playerFlash - Time.unscaledDeltaTime);
            slimeFlash = Mathf.Max(0, slimeFlash - Time.unscaledDeltaTime);
        }

        private void OnApplicationFocus(bool focused)
        {
            paused = !focused && !Application.isBatchMode;
            remaining = 0;
            input.jump = input.shoot = false;
            input.skill = "";
            if (paused) session?.ReleaseControls();
        }

        private void OnGUI()
        {
            if (failure != null)
            {
                GUI.Box(new Rect(12, 12, Screen.width - 24, 60), failure);
                return;
            }
            if (frame == null) return;
            var hero = frame.runners[0];
            var enemy = frame.runners[1];
            GUI.Box(new Rect(12, 12, 220, 27), $"Hammer  {hero.hp:0}/{hero.maxHp:0}       Kills  {hero.kills}");
            DrawHealth(slime, enemy, new Color(0.9f, 0.40f, 0.32f));
            DrawHealth(player, hero, new Color(0.42f, 0.84f, 0.60f));
            float skillWidth = Mathf.Min(108, (Screen.width - 20) / 4f);
            for (int i = 0; i < SkillNames.Length; i++)
            {
                float seconds = (float)hero.cooldowns[i] / session.Rules.tickRate;
                string cooldown = seconds > 0 ? $"  {seconds:0.0}s" : "";
                GUI.Box(new Rect((Screen.width - 4 * skillWidth) / 2 + i * skillWidth,
                    Screen.height - 57, skillWidth - 3, 28), $"{i + 1}  {SkillNames[i]}{cooldown}");
            }
            GUI.Box(new Rect(0, Screen.height - 25, Screen.width, 25),
                $"WASD Move  ·  Space Jump  ·  Click Attack  ·  Tab Auto {(input.auto ? "On" : "Off")}");
        }

        private void DrawHealth(PracticeActor actor, PracticeSessionHost.Runner runner, Color color)
        {
            if (runner.hp <= 0 || !actor.Root.activeSelf) return;
            var root = actor.Root.transform;
            var screen = view.WorldToScreenPoint(root.position + Vector3.up * (actor.Height * root.localScale.y + 0.15f));
            if (screen.z <= 0) return;
            var position = new Rect(screen.x - 27, Screen.height - screen.y, 54, 6);
            var restore = GUI.color;
            GUI.color = new Color(0.13f, 0.16f, 0.17f);
            GUI.DrawTexture(position, Texture2D.whiteTexture);
            GUI.color = color;
            position.width *= Mathf.Clamp01(runner.hp / runner.maxHp);
            GUI.DrawTexture(position, Texture2D.whiteTexture);
            GUI.color = restore;
        }

        private void Fail(Exception error)
        {
            failure = error.Message;
            Debug.LogException(error);
        }

        private void OnDestroy()
        {
            session?.Dispose();
            player?.Dispose();
            slime?.Dispose();
            terrain?.Dispose();
        }
    }
}
