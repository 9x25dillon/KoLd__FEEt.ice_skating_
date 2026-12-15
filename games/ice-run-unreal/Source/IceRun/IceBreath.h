#pragma once

#include "CoreMinimal.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "IceBreath.generated.h"

/**
 * Cold-air breath vapour drifting from the skater's mouth: the port of skater.gd's breath_vapor
 * (#180/#184). Soft camera-facing puffs spread as they rise and fade in and out on the sim's clock
 * with a fixed random seed so replays and stills match run to run.
 */
UCLASS()
class UIceBreath : public UInstancedStaticMeshComponent
{
	GENERATED_BODY()

public:
	UIceBreath();

	/** Where the mouth is this frame, which way she breathes, and whether she is exhaling. */
	void Feed(const FVector& At, const FVector& Direction, bool bExhaling);
	/** Advances every puff and draws them facing the camera. */
	void Step(float Dt);
	/** No vapour: a new run or snap, resetting the deterministic seed. */
	void Clear();

	// skater.gd (#180/#184): 14 soft camera-facing puffs, 1.15 s lifetime, fixed seed 1,
	// 28 deg cone at 0.18..0.42 m/s rising at +0.35 m/s^2, spreading from 0.35 to 1.0 of
	// 0.09..0.16 m while fading 0 -> 1 at 25% life -> 0 at end (peak opacity 0.12).
	static constexpr int32 Amount = 14;
	static constexpr float Lifetime = 1.15f;
	static constexpr int32 FixedSeed = 1;
	static constexpr float SpreadDegrees = 28.f;
	static constexpr float Buoyancy = .35f;
	static constexpr float SlowestDrift = .18f;
	static constexpr float FastestDrift = .42f;
	static constexpr float SmallestSize = .09f;
	static constexpr float LargestSize = .16f;
	static constexpr float SpreadStart = .35f;
	static constexpr float FadePeak = .25f;
	static constexpr float BaseOpacity = .12f;

private:
	struct FPuff
	{
		FVector At = FVector::ZeroVector;
		FVector Velocity = FVector::ZeroVector;
		float Size = .12f;
		float Age = 0.f;
	};

	FVector Source = FVector::ZeroVector;
	FVector Toward = FVector::ForwardVector;
	bool bOn = false;
	float Owed = 0.f;
	bool bDressed = false;
	FRandomStream Random;
	TArray<FPuff> Puffs;
	TArray<FTransform> Drawn;
	TArray<float> Fades;
};
