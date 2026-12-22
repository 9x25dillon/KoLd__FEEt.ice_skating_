#pragma once

#include "CoreMinimal.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "IceSparkle.generated.h"

/**
 * Hard-carve and slip ice glints thrown off the loaded blade: the port of skater.gd's
 * sparkle_spray. Bright cool-white pin-point grains fly faster and finer than blade snow,
 * thinning out over their life. Presentation only.
 */
UCLASS()
class UIceSparkle : public UInstancedStaticMeshComponent
{
	GENERATED_BODY()

public:
	UIceSparkle();

	/** Where the loaded blade cuts this frame (world cm), throw direction, max speed (m/s), cone spread (deg), and whether glints fire. */
	void Feed(const FVector& At, const FVector& Direction, float FastestThrow, float ConeSpreadDegrees, bool bGlinting);
	/** Emits owed glints, advances live grains, and updates instanced transforms. */
	void Step(float Dt);
	/** No glints: a new run or snap. */
	void Clear();

	// skater.gd sparkle_spray: 48 cool-white glints (Color(.85,.94,1.0), glow 1.45), 0.44 s life,
	// 4.4 m/s^2 gravity, 1.2..4.4 m/s speed, 5..16 mm grains, spread 34 deg on hard slip / 16 deg on hard carve.
	static constexpr int32 Amount = 140;
	static constexpr float Lifetime = .40f;
	static constexpr float DefaultSpreadDegrees = 22.f;
	static constexpr float SlipSpreadDegrees = 34.f;
	static constexpr float CarveSpreadDegrees = 16.f;
	static constexpr float Gravity = 4.4f;
	static constexpr float SlowestThrow = 1.25f;
	static constexpr float SmallestRadius = .0035f;
	static constexpr float LargestRadius = .0095f;
	static constexpr float GlowStrength = 1.25f;
	static constexpr float FadeMid = .55f;
	static constexpr float FadeMidScale = .75f;

private:
	struct FGlint
	{
		FVector At = FVector::ZeroVector;
		FVector Velocity = FVector::ZeroVector;
		float Age = 0.f;
		float Radius = .008f;
	};

	FVector Source = FVector::ZeroVector;
	FVector Toward = FVector::UpVector;
	float Fastest = 2.4f;
	float SpreadDeg = DefaultSpreadDegrees;
	bool bOn = false;
	float Owed = 0.f;
	bool bDressed = false;
	FRandomStream Random;
	TArray<FGlint> Glints;
	TArray<FTransform> Drawn;
};
