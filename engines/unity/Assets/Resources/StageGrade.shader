// Final grade with the shared battle levels: bloom, exposure, contrast, saturation, optional ACES
// and vignette, in the same order as Babylon's post-processing and image processing. Passes 1 to
// 3 build the bloom: the bright part of the scene, halved and blurred, then added back up.
Shader "Hidden/RunAndRaid/StageGrade"
{
    Properties { _MainTex ("Source", 2D) = "white" {} }
    CGINCLUDE
        #include "UnityCG.cginc"
        sampler2D _MainTex, _Bloom;
        float4 _MainTex_TexelSize;
        float _BloomThreshold, _BloomWeight;

        float4 Box(float2 uv, float reach)
        {
            float4 o = _MainTex_TexelSize.xyxy * float4(-reach, -reach, reach, reach);
            return 0.25 * (tex2D(_MainTex, uv + o.xy) + tex2D(_MainTex, uv + o.zy) + tex2D(_MainTex, uv + o.xw) + tex2D(_MainTex, uv + o.zw));
        }
    ENDCG
    SubShader
    {
        Cull Off ZWrite Off ZTest Always
        Pass
        {
            CGPROGRAM
            #pragma vertex vert_img
            #pragma fragment Frag

            float _Exposure, _Contrast, _Saturation, _ToneMapping, _VignetteWeight, _VignetteStretch;
            float4 _VignetteColor;

            float3 Aces(float3 x)
            {
                return saturate((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14));
            }

            fixed4 Frag(v2f_img i) : SV_Target
            {
                float3 color = tex2D(_MainTex, i.uv).rgb + tex2D(_Bloom, i.uv).rgb * _BloomWeight;
                color *= _Exposure;
                if (_ToneMapping > 0.5) color = Aces(color);
            #ifndef UNITY_COLORSPACE_GAMMA
                color = LinearToGammaSpace(max(color, 0));
            #endif
                color = saturate((color - 0.5) * _Contrast + 0.5);
                float luma = dot(color, float3(0.2126, 0.7152, 0.0722));
                color = lerp(luma.xxx, color, 1 + _Saturation / 100);
                float2 centred = (i.uv - 0.5) * 2;
                float vignette = pow(saturate(dot(centred, centred) * 0.5), 1 + _VignetteStretch) * _VignetteWeight;
                color = lerp(color, _VignetteColor.rgb, saturate(vignette));
            #ifndef UNITY_COLORSPACE_GAMMA
                color = GammaToLinearSpace(max(color, 0));
            #endif
                return fixed4(color, 1);
            }
            ENDCG
        }
        Pass
        {
            CGPROGRAM
            #pragma vertex vert_img
            #pragma fragment Frag
            // What shines brighter than the threshold, in sRGB brightness as Babylon measures it.
            fixed4 Frag(v2f_img i) : SV_Target
            {
                float3 color = Box(i.uv, 1).rgb;
            #ifndef UNITY_COLORSPACE_GAMMA
                float3 shown = LinearToGammaSpace(max(color, 0));
            #else
                float3 shown = color;
            #endif
                float luma = dot(shown, float3(0.2126, 0.7152, 0.0722));
                return fixed4(color * saturate((luma - _BloomThreshold) / max(1 - _BloomThreshold, 0.001)), 1);
            }
            ENDCG
        }
        Pass
        {
            CGPROGRAM
            #pragma vertex vert_img
            #pragma fragment Frag
            fixed4 Frag(v2f_img i) : SV_Target { return Box(i.uv, 1); }
            ENDCG
        }
        Pass
        {
            Blend One One
            CGPROGRAM
            #pragma vertex vert_img
            #pragma fragment Frag
            fixed4 Frag(v2f_img i) : SV_Target { return Box(i.uv, 0.5); }
            ENDCG
        }
    }
}
