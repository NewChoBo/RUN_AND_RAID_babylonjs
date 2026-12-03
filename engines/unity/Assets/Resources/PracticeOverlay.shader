// Unlit vertex-coloured overlay for aim guides, the slime's attack tell, health bars and
// blob shadows. Alpha blended, no depth writes.
Shader "RunAndRaid/PracticeOverlay"
{
    Properties { _Color ("Color", Color) = (1, 1, 1, 1) _MainTex ("Texture", 2D) = "white" {} }
    SubShader
    {
        Tags { "Queue" = "Transparent" "RenderType" = "Transparent" "IgnoreProjector" = "True" }
        Blend SrcAlpha OneMinusSrcAlpha
        ZWrite Off
        Cull Off
        Pass
        {
            CGPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #include "UnityCG.cginc"
            sampler2D _MainTex;
            fixed4 _Color;
            struct Point { float4 pos : SV_POSITION; float2 uv : TEXCOORD0; fixed4 tint : COLOR; };
            Point Vert(appdata_full v)
            {
                Point o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.uv = v.texcoord.xy;
                o.tint = v.color * _Color;
                return o;
            }
            fixed4 Frag(Point i) : SV_Target { return tex2D(_MainTex, i.uv) * i.tint; }
            ENDCG
        }
    }
}
