using UnrealBuildTool;

public class IceRun : ModuleRules
{
	public IceRun(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
		PublicDependencyModuleNames.AddRange(new string[]
		{
			"Core",
			"CoreUObject",
			"Engine",
			"InputCore",
			"Json",
			"ProceduralMeshComponent",
			"Slate",
			"SlateCore",
		});
		// IceSound is a procedural sound wave: its base class's proxy factory lives here.
		PrivateDependencyModuleNames.Add("AudioExtensions");
		// The native solver is engine-independent. Keep its headers visible to
		// the capability gate without compiling it into the live bridge yet.
		PrivateIncludePaths.Add(System.IO.Path.GetFullPath(System.IO.Path.Combine(ModuleDirectory, "../../../../tools/ice-lab/native/include")));
		PrivateIncludePaths.Add(System.IO.Path.GetFullPath(System.IO.Path.Combine(ModuleDirectory, "../../../../tools/ice-lab/native/reference")));
	}
}
