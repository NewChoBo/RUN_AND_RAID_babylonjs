Shader "RunAndRaid/PracticeSurface"
{
    Properties
    {
        _Color ("Color", Color) = (1, 1, 1, 1)
        _MainTex ("Texture", 2D) = "white" {}
        _Terrain ("Terrain", Float) = 0
    }
    SubShader
    {
        Pass
        {
            CGPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #include "UnityCG.cginc"

            fixed4 _Color;
            float _Terrain;
            sampler2D _MainTex;

            struct Surface
            {
                float4 position : SV_POSITION;
                float3 normal : TEXCOORD0;
                float2 uv : TEXCOORD1;
                fixed4 tint : COLOR;
            };

            Surface Vert(appdata_full vertex)
            {
                Surface surface;
                surface.position = UnityObjectToClipPos(vertex.vertex);
                surface.normal = UnityObjectToWorldNormal(vertex.normal);
                surface.uv = vertex.texcoord.xy;
                surface.tint = vertex.color;
                return surface;
            }

            fixed4 Frag(Surface surface) : SV_Target
            {
                float3 light = normalize(float3(-0.45, 0.8, -0.3));
                float brightness = 0.45 + 0.55 * saturate(dot(normalize(surface.normal), light));
                float groundDetail = 0.96 + 0.04 * sin(surface.uv.x * 143.0) * cos(surface.uv.y * 111.0);
                float3 tint = lerp(float3(1, 1, 1), surface.tint.rgb * groundDetail, _Terrain);
                return tex2D(_MainTex, surface.uv) * fixed4(_Color.rgb * tint * brightness, _Color.a);
            }
            ENDCG
        }
    }
}
