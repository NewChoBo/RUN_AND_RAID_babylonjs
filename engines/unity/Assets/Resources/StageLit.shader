// Ground, rocks, lit shapes and classic scenery stone lit like Babylon's StandardMaterial: Lambert
// and sun highlight terms are summed in gamma space from the stage's lighting, then written back in
// the project's colour space. Instanced statics draw many copies in one call (GPU instancing).
Shader "RunAndRaid/StageLit"
{
    Properties
    {
        _Color ("Color", Color) = (1, 1, 1, 1)
        _MainTex ("Texture", 2D) = "white" {}
        _TexGamma ("Texture holds shown colours", Float) = 0
        _Terrain ("Vertex tint", Float) = 0
        _BumpMap ("Relief", 2D) = "bump" {}
        _Relief ("Relief strength, 0 for none", Float) = 0
        _Highlight ("Highlight colour", Color) = (0, 0, 0, 1)
        _Gloss ("Highlight power", Float) = 64
        _Glow ("Share of the colour shown unlit", Float) = 0
        [HideInInspector] _SrcBlend ("Source blend", Float) = 1
        [HideInInspector] _DstBlend ("Destination blend", Float) = 0
        [HideInInspector] _ZWrite ("Depth write", Float) = 1
        [HideInInspector] _Cull ("Cull", Float) = 2
    }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "Queue" = "Geometry" }
        Pass
        {
            Tags { "LightMode" = "ForwardBase" }
            Blend [_SrcBlend] [_DstBlend]
            ZWrite [_ZWrite]
            Cull [_Cull]
            CGPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #pragma multi_compile_fwdbase nolightmap nodirlightmap nodynlightmap novertexlight
            #pragma multi_compile_fog
            #pragma multi_compile_instancing
            #include "UnityCG.cginc"
            #include "AutoLight.cginc"

            sampler2D _MainTex, _BumpMap;
            float4 _MainTex_ST;
            fixed4 _Color, _Highlight;
            float _Terrain, _TexGamma, _Relief, _Gloss, _Glow;
            // Gamma-space light terms set by UnityStage from the stage's lighting.
            float4 _RaidFillSky, _RaidFillGround, _RaidFillDir;
            float4 _RaidSunColor, _RaidSunDir;
            float4 _RaidRimColor, _RaidRimDir;
            float _RaidShadowKeep;

            struct Surface
            {
                float4 pos : SV_POSITION;
                float3 normal : TEXCOORD0;
                float2 uv : TEXCOORD1;
                float3 world : TEXCOORD4;
                fixed4 tint : COLOR;
                SHADOW_COORDS(2)
                UNITY_FOG_COORDS(3)
            };

            Surface Vert(appdata_full v)
            {
                UNITY_SETUP_INSTANCE_ID(v);
                Surface o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.normal = UnityObjectToWorldNormal(v.normal);
                o.uv = TRANSFORM_TEX(v.texcoord.xy, _MainTex);
                o.world = mul(unity_ObjectToWorld, v.vertex).xyz;
                o.tint = v.color;
                TRANSFER_SHADOW(o)
                UNITY_TRANSFER_FOG(o, o.pos);
                return o;
            }

            float3 ToGamma(float3 c)
            {
            #ifdef UNITY_COLORSPACE_GAMMA
                return c;
            #else
                return LinearToGammaSpace(c);
            #endif
            }

            float3 FromGamma(float3 c)
            {
            #ifdef UNITY_COLORSPACE_GAMMA
                return c;
            #else
                return GammaToLinearSpace(max(c, 0));
            #endif
            }

            // The relief image's normal on the surface, from the screen derivatives of the position
            // and the texture coordinates: imported glTF meshes need no tangents for it.
            float3 Relief(float3 n, float3 world, float2 uv)
            {
                float3 dp1 = ddx(world), dp2 = ddy(world);
                float2 duv1 = ddx(uv), duv2 = ddy(uv);
                float3 dp2perp = cross(dp2, n), dp1perp = cross(n, dp1);
                float3 t = dp2perp * duv1.x + dp1perp * duv2.x;
                float3 b = dp2perp * duv1.y + dp1perp * duv2.y;
                float scale = rsqrt(max(max(dot(t, t), dot(b, b)), 1e-12));
                float3 local = UnpackNormal(tex2D(_BumpMap, uv));
                local.xy *= _Relief;
                return normalize(local.x * t * scale + local.y * b * scale + local.z * n);
            }

            fixed4 Frag(Surface i) : SV_Target
            {
                float3 n = normalize(i.normal);
                if (_Relief > 0) n = Relief(n, i.world, i.uv);
                float3 image = tex2D(_MainTex, i.uv).rgb;
                if (_TexGamma > 0.5) image = FromGamma(image);
                float3 albedo = image * _Color.rgb * lerp(float3(1, 1, 1), i.tint.rgb, _Terrain);
                float hemi = 0.5 + 0.5 * dot(n, normalize(_RaidFillDir.xyz));
                float3 light = lerp(_RaidFillGround.rgb, _RaidFillSky.rgb, hemi);
                float shadow = lerp(_RaidShadowKeep, 1, SHADOW_ATTENUATION(i));
                float3 sun = -normalize(_RaidSunDir.xyz);
                light += _RaidSunColor.rgb * saturate(dot(n, sun)) * shadow;
                light += _RaidRimColor.rgb * saturate(dot(n, -normalize(_RaidRimDir.xyz)));
                // A glowing surface adds its colour unlit, as a StandardMaterial's emissive colour.
                float3 shown = ToGamma(albedo) * (light + _Glow);
                // Blinn-Phong highlight of the sun, as a StandardMaterial's specular colour.
                float3 view = normalize(_WorldSpaceCameraPos - i.world);
                float highlight = pow(saturate(dot(n, normalize(sun + view))), _Gloss);
                shown += ToGamma(_Highlight.rgb) * _RaidSunColor.rgb * highlight * shadow;
                fixed4 color = fixed4(FromGamma(shown), _Color.a);
                UNITY_APPLY_FOG(i.fogCoord, color);
                return color;
            }
            ENDCG
        }
    }
    Fallback "Legacy Shaders/VertexLit"
}
