using UnrealBuildTool;

public class RaidStage : ModuleRules
{
	public RaidStage(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
		// StageCore.cpp keeps helpers in an unnamed namespace; a unity build would merge them with
		// the actor's.
		bUseUnity = false;
		PublicDependencyModuleNames.AddRange(new[] { "Core", "CoreUObject", "Engine", "ProceduralMeshComponent" });
		PrivateDependencyModuleNames.AddRange(new[] { "AssetRegistry", "Networking", "Sockets" });
	}
}
