// Unlit ink for the contract's draws: ground marks, sprites, beams, ribbons, flat shapes, skins,
// bars and the veil. The texture is a mask or a painted image (`_Image`); vertex colours tint it. The
// material picks its blend (over or added), depth writes, culling and depth offset.
Shader "RunAndRaid/StageInk"
{
    Properties
    {
        _Color ("Color", Color) = (1, 1, 1, 1)
        _MainTex ("Texture", 2D) = "white" {}
        [HideInInspector] _Image ("Image: 0 mask, 1 brightness, 2 picture", Float) = 0
        [HideInInspector] _SrcBlend ("Source blend", Float) = 5
        [HideInInspector] _DstBlend ("Destination blend", Float) = 10
        [HideInInspector] _ZWrite ("Depth write", Float) = 0
        [HideInInspector] _Cull ("Cull", Float) = 0
        [HideInInspector] _OffsetFactor ("Depth offset factor", Float) = 0
        [HideInInspector] _OffsetUnits ("Depth offset units", Float) = 0
    }
    SubShader
    {
        Tags { "Queue" = "Transparent" "RenderType" = "Transparent" "IgnoreProjector" = "True" }
        Blend [_SrcBlend] [_DstBlend]
        ZWrite [_ZWrite]
        Cull [_Cull]
        Offset [_OffsetFactor], [_OffsetUnits]
        Pass
        {
            CGPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #include "UnityCG.cginc"
            sampler2D _MainTex;
            float4 _MainTex_ST;
            fixed4 _Color;
            float _Image;
            struct Point { float4 pos : SV_POSITION; float2 uv : TEXCOORD0; fixed4 tint : COLOR; };
            Point Vert(appdata_full v)
            {
                Point o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.uv = TRANSFORM_TEX(v.texcoord.xy, _MainTex);
                o.tint = v.color * _Color;
                return o;
            }
            fixed4 Frag(Point i) : SV_Target
            {
                fixed4 texel = tex2D(_MainTex, i.uv);
                // Painted images are read as stored: a particle keeps its light in its brightness
                // on black, a picture its sRGB colours and its alpha.
                if (_Image > 1.5)
                {
                #ifndef UNITY_COLORSPACE_GAMMA
                    texel.rgb = GammaToLinearSpace(texel.rgb);
                #endif
                }
                else if (_Image > 0.5) texel = fixed4(1, 1, 1, dot(texel.rgb, float3(0.3, 0.59, 0.11)));
                return texel * i.tint;
            }
            ENDCG
        }
    }
}
