// A trail strip: vertex colours run from its inner to its outer edge, times an optional colour
// ramp across it (UV), broken up by a brush mask along the stroke (UV2: along, across).
Shader "RunAndRaid/StageTrail"
{
    Properties
    {
        _Ramp ("Colour ramp", 2D) = "white" {}
        _Brush ("Brush mask", 2D) = "white" {}
        [HideInInspector] _SrcBlend ("Source blend", Float) = 5
        [HideInInspector] _DstBlend ("Destination blend", Float) = 10
    }
    SubShader
    {
        Tags { "Queue" = "Transparent" "RenderType" = "Transparent" "IgnoreProjector" = "True" }
        Blend [_SrcBlend] [_DstBlend]
        ZWrite Off
        Cull Off
        Pass
        {
            CGPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #include "UnityCG.cginc"
            sampler2D _Ramp, _Brush;
            struct Point { float4 pos : SV_POSITION; float2 across : TEXCOORD0; float2 stroke : TEXCOORD1; fixed4 tint : COLOR; };
            Point Vert(appdata_full v)
            {
                Point o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.across = v.texcoord.xy;
                o.stroke = v.texcoord1.xy;
                o.tint = v.color;
                return o;
            }
            fixed4 Frag(Point i) : SV_Target
            {
                fixed4 color = tex2D(_Ramp, i.across) * i.tint;
                color.a *= tex2D(_Brush, i.stroke).a;
                return color;
            }
            ENDCG
        }
    }
}
