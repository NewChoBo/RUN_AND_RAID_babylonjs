// Ground, rocks and lit shapes lit like Babylon's StandardMaterial: Lambert terms are summed in
// gamma space from the stage's lighting, then written back in the project's colour space.
Shader "RunAndRaid/StageLit"
{
    Properties
    {
        _Color ("Color", Color) = (1, 1, 1, 1)
        _MainTex ("Texture", 2D) = "white" {}
        _Terrain ("Vertex tint", Float) = 0
        [HideInInspector] _SrcBlend ("Source blend", Float) = 1
        [HideInInspector] _DstBlend ("Destination blend", Float) = 0
        [HideInInspector] _ZWrite ("Depth write", Float) = 1
    }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "Queue" = "Geometry" }
        Pass
        {
            Tags { "LightMode" = "ForwardBase" }
            Blend [_SrcBlend] [_DstBlend]
            ZWrite [_ZWrite]
            CGPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #pragma multi_compile_fwdbase nolightmap nodirlightmap nodynlightmap novertexlight
            #pragma multi_compile_fog
            #include "UnityCG.cginc"
            #include "AutoLight.cginc"

            sampler2D _MainTex;
            float4 _MainTex_ST;
            fixed4 _Color;
            float _Terrain;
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
                fixed4 tint : COLOR;
                SHADOW_COORDS(2)
                UNITY_FOG_COORDS(3)
            };

            Surface Vert(appdata_full v)
            {
                Surface o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.normal = UnityObjectToWorldNormal(v.normal);
                o.uv = TRANSFORM_TEX(v.texcoord.xy, _MainTex);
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

            fixed4 Frag(Surface i) : SV_Target
            {
                float3 n = normalize(i.normal);
                float3 albedo = tex2D(_MainTex, i.uv).rgb * _Color.rgb * lerp(float3(1, 1, 1), i.tint.rgb, _Terrain);
                float hemi = 0.5 + 0.5 * dot(n, normalize(_RaidFillDir.xyz));
                float3 light = lerp(_RaidFillGround.rgb, _RaidFillSky.rgb, hemi);
                float shadow = lerp(_RaidShadowKeep, 1, SHADOW_ATTENUATION(i));
                light += _RaidSunColor.rgb * saturate(dot(n, -normalize(_RaidSunDir.xyz))) * shadow;
                light += _RaidRimColor.rgb * saturate(dot(n, -normalize(_RaidRimDir.xyz)));
                fixed4 color = fixed4(FromGamma(ToGamma(albedo) * light), _Color.a);
                UNITY_APPLY_FOG(i.fogCoord, color);
                return color;
            }
            ENDCG
        }
    }
    Fallback "Legacy Shaders/VertexLit"
}
