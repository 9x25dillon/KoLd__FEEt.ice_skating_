#pragma once

#include "CoreMinimal.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "IceSpray.generated.h"

/**
 * skater.gd's two CPUParticles3D sprays, one per blade: snow thrown back and up from under the
 * ankle when that edge slips sideways at speed, harder the more the blade is loaded. Each flake
 * flies under gravity, settles on the ice and lies there until its life is up. Presentation only:
 * it reads the sim's blades and writes nothing back.
 */
UCLASS()
class UIceSpray : public UInstancedStaticMeshComponent
{
	GENERATED_BODY()

public:
	UIceSpray();

	/** One blade's emitter this frame, in world space: where, which way (unit), the fastest throw in m/s, and whether it throws. */
	void Feed(int32 Blade, const FVector& At, const FVector& Direction, float FastestThrow, bool bThrowing);
	/** Radial one-shot snow burst on jump touchdown or fall impact (skater.gd trigger_ice_burst). */
	void Burst(const FVector& At, float Impact, bool bHeavy);
	/** Throws what is owed, moves every flake on by Dt, and draws them. */
	void Step(float Dt);
	/** No snow: a new run. */
	void Clear();

	// skater.gd (#186, finer in the reference realism pass): 340 powder grains a blade, each living
	// .44 s, thrown within 30 degrees of the direction at .6 m/s at the least, falling at 3.8 m/s²,
	// 6 to 16 mm grains thinning out over their life (fade_out: 1 -> .75 at .55 -> 0 at 1.0) in
	// blue-white frost (Color(.94,.97,1.0)).
	static constexpr int32 Amount = 340;
	static constexpr float Lifetime = .44f;
	static constexpr float SpreadDegrees = 30.f;
	static constexpr float Gravity = 3.8f;
	static constexpr float SlowestThrow = .6f;
	static constexpr float SmallestRadius = .006f;
	static constexpr float LargestRadius = .016f;
	static constexpr float FadeMid = .55f;
	static constexpr float FadeMidScale = .75f;
	// skater.gd landing_burst / trigger_ice_burst: radial snow splash on touchdown or fall.
	static constexpr float BurstLifetime = .52f;
	static constexpr float BurstSpreadDegrees = 82.f;
	static constexpr float BurstGravity = 5.5f;
	static constexpr float BurstSmallestRadius = .008f;
	static constexpr float BurstLargestRadius = .020f;
	static constexpr int32 BurstHeavyCount = 58;

private:
	struct FFlake
	{
		FVector At;
		FVector Velocity;
		float Age = 0.f;
		float MaxAge = Lifetime;
		float Grav = Gravity;
		float Radius = .01f;
		int32 Blade = 0;
		bool bSettled = false;
	};
	TArray<FFlake> Flakes;
	FVector Source[2];
	FVector Toward[2];
	float Fastest[2] = {1.f, 1.f};
	bool bOn[2] = {false, false};
	float Owed[2] = {0.f, 0.f};
	FRandomStream Random;
	bool bDressed = false;
	TArray<FTransform> Drawn;
};
