using UnrealBuildTool;

public class RaidHost : ModuleRules
{
	public RaidHost(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
		PublicDependencyModuleNames.AddRange(new[] { "Core", "CoreUObject", "Engine", "RaidStage" });
	}
}