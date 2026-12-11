// A shape's `shell` surface: flat ink that is brightest at its outline and nearly clear where it
// faces the viewer, as Babylon draws it with an opacity Fresnel term of power 2.
Shader "RunAndRaid/StageShell"
{
    Properties
    {
        _Color ("Color", Color) = (1, 1, 1, 1)
        [HideInInspector] _SrcBlend ("Source blend", Float) = 5
        [HideInInspector] _DstBlend ("Destination blend", Float) = 10
    }
    SubShader
    {
        Tags { "Queue" = "Transparent" "RenderType" = "Transparent" "IgnoreProjector" = "True" }
        Blend [_SrcBlend] [_DstBlend]
        ZWrite Off
        Cull Back
        Pass
        {
            CGPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #include "UnityCG.cginc"
            fixed4 _Color;
            struct Point { float4 pos : SV_POSITION; float3 normal : TEXCOORD0; float3 view : TEXCOORD1; };
            Point Vert(appdata_base v)
            {
                Point o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.normal = UnityObjectToWorldNormal(v.normal);
                o.view = WorldSpaceViewDir(v.vertex);
                return o;
            }
            fixed4 Frag(Point i) : SV_Target
            {
                float facing = abs(dot(normalize(i.normal), normalize(i.view)));
                float rim = pow(1 - facing, 2);
                return fixed4(_Color.rgb, _Color.a * saturate(0.05 + rim));
            }
            ENDCG
        }
    }
}
