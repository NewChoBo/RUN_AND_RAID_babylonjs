// A model surface that fades, flashes, shifts its image or stays clear of the fog: the base colour
// image times the colour, lit like StageLit by the stage's lighting (or shown as it is for glTF's
// unlit surfaces), painted toward the flash colour by its amount (as Babylon's overlay), blended
// over what is behind it when it fades and fogged unless the model is kept clear of the fog.
Shader "RunAndRaid/StageBody"
{
    Properties
    {
        _Color ("Color", Color) = (1, 1, 1, 1)
        _MainTex ("Texture", 2D) = "white" {}
        _Flash ("Flash", Color) = (1, 1, 1, 1)
        _FlashAmount ("Flash amount", Range(0, 1)) = 0
        _Cutoff ("Alpha cutoff, below 0 for none", Float) = -1
        _Fog ("Takes the scene's fog", Float) = 1
        _Unlit ("Shows its colour unlit", Float) = 0
        [HideInInspector] _SrcBlend ("Source blend", Float) = 1
        [HideInInspector] _DstBlend ("Destination blend", Float) = 0
        [HideInInspector] _Cull ("Cull", Float) = 2
    }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "Queue" = "Geometry" }
        Pass
        {
            Tags { "LightMode" = "ForwardBase" }
            Blend [_SrcBlend] [_DstBlend]
            ZWrite On
            Cull [_Cull]
            CGPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #pragma multi_compile_fwdbase nolightmap nodirlightmap nodynlightmap novertexlight
            #pragma multi_compile_fog
            #include "UnityCG.cginc"
            #include "AutoLight.cginc"

            sampler2D _MainTex;
            float4 _MainTex_ST;
            fixed4 _Color, _Flash;
            float _FlashAmount, _Cutoff, _Fog, _Unlit;
            float4 _RaidFillSky, _RaidFillGround, _RaidFillDir;
            float4 _RaidSunColor, _RaidSunDir;
            float4 _RaidRimColor, _RaidRimDir;
            float _RaidShadowKeep;

            struct Surface
            {
                float4 pos : SV_POSITION;
                float3 normal : TEXCOORD0;
                float2 uv : TEXCOORD1;
                SHADOW_COORDS(2)
                UNITY_FOG_COORDS(3)
            };

            Surface Vert(appdata_full v)
            {
                Surface o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.normal = UnityObjectToWorldNormal(v.normal);
                o.uv = TRANSFORM_TEX(v.texcoord.xy, _MainTex);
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

            fixed4 Frag(Surface i, fixed facing : VFACE) : SV_Target
            {
                fixed4 albedo = tex2D(_MainTex, i.uv) * _Color;
                if (_Cutoff >= 0) clip(albedo.a - _Cutoff);
                float3 n = normalize(i.normal) * (facing > 0 ? 1 : -1);
                float hemi = 0.5 + 0.5 * dot(n, normalize(_RaidFillDir.xyz));
                float3 light = lerp(_RaidFillGround.rgb, _RaidFillSky.rgb, hemi);
                float shadow = lerp(_RaidShadowKeep, 1, SHADOW_ATTENUATION(i));
                light += _RaidSunColor.rgb * saturate(dot(n, -normalize(_RaidSunDir.xyz))) * shadow;
                light += _RaidRimColor.rgb * saturate(dot(n, -normalize(_RaidRimDir.xyz)));
                float3 lit = _Unlit > 0.5 ? albedo.rgb : FromGamma(ToGamma(albedo.rgb) * light);
                fixed4 color = fixed4(lerp(lit, _Flash.rgb, _FlashAmount), albedo.a);
                fixed4 fogged = color;
                UNITY_APPLY_FOG(i.fogCoord, fogged);
                return lerp(color, fogged, _Fog);
            }
            ENDCG
        }
    }
    Fallback "Legacy Shaders/VertexLit"
}
