// Field ground and props lit like Babylon's StandardMaterial: Lambert terms are summed in gamma
// space from the shared lighting profile, then written back in the project's colour space.
Shader "RunAndRaid/PracticeGround"
{
    Properties
    {
        _Color ("Color", Color) = (1, 1, 1, 1)
        _MainTex ("Texture", 2D) = "white" {}
        _Terrain ("Vertex tint", Float) = 0
    }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "Queue" = "Geometry" }
        Pass
        {
            Tags { "LightMode" = "ForwardBase" }
            CGPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #pragma multi_compile_fwdbase nolightmap nodirlightmap nodynlightmap novertexlight
            #include "UnityCG.cginc"
            #include "AutoLight.cginc"

            sampler2D _MainTex;
            float4 _MainTex_ST;
            fixed4 _Color;
            float _Terrain;
            // Gamma-space light terms set by PracticeScene from the shared profile.
            float4 _RaidFillSky, _RaidFillGround, _RaidFillDir;
            float4 _RaidSunColor, _RaidSunDir;
            float4 _RaidRimColor, _RaidRimDir;
            float _RaidShadowKeep;

            struct Surface
            {
                float4 pos : SV_POSITION;
                float3 normal : TEXCOORD0;
                float2 uv : TEXCOORD1;
                fixed4 tint : COLOR;
                SHADOW_COORDS(2)
            };

            Surface Vert(appdata_full v)
            {
                Surface o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.normal = UnityObjectToWorldNormal(v.normal);
                o.uv = TRANSFORM_TEX(v.texcoord.xy, _MainTex);
                o.tint = v.color;
                TRANSFER_SHADOW(o)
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

            fixed4 Frag(Surface i) : SV_Target
            {
                float3 n = normalize(i.normal);
                float3 albedo = tex2D(_MainTex, i.uv).rgb * _Color.rgb * lerp(float3(1, 1, 1), i.tint.rgb, _Terrain);
                float hemi = 0.5 + 0.5 * dot(n, normalize(_RaidFillDir.xyz));
                float3 light = lerp(_RaidFillGround.rgb, _RaidFillSky.rgb, hemi);
                float shadow = lerp(_RaidShadowKeep, 1, SHADOW_ATTENUATION(i));
                light += _RaidSunColor.rgb * saturate(dot(n, -normalize(_RaidSunDir.xyz))) * shadow;
                light += _RaidRimColor.rgb * saturate(dot(n, -normalize(_RaidRimDir.xyz)));
                return fixed4(FromGamma(ToGamma(albedo) * light), 1);
            }
            ENDCG
        }
    }
    Fallback "Legacy Shaders/VertexLit"
}
