#include "IceSparkle.h"
#include "IceSimSpace.h"
#include "Engine/StaticMesh.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "UObject/ConstructorHelpers.h"

UIceSparkle::UIceSparkle()
{
	static ConstructorHelpers::FObjectFinder<UStaticMesh> Sphere(TEXT("/Engine/BasicShapes/Sphere.Sphere"));
	if (Sphere.Succeeded())
	{
		SetStaticMesh(Sphere.Object);
	}
	SetCollisionEnabled(ECollisionEnabled::NoCollision);
	SetCastShadow(false);
	SetUsingAbsoluteLocation(true);
	SetUsingAbsoluteRotation(true);
	SetUsingAbsoluteScale(true);
	Random.Initialize(0x5A1);
}

void UIceSparkle::Feed(const FVector& At, const FVector& Direction, float FastestThrow, float ConeSpreadDegrees, bool bGlinting)
{
	Source = At;
	Toward = Direction.GetSafeNormal();
	if (Toward.IsNearlyZero())
	{
		Toward = FVector::UpVector;
	}
	Fastest = FMath::Max(SlowestThrow, FastestThrow);
	SpreadDeg = ConeSpreadDegrees;
	bOn = bGlinting;
}

void UIceSparkle::Clear()
{
	Glints.Reset();
	Owed = 0.f;
	bOn = false;
	ClearInstances();
}

void UIceSparkle::Step(float Dt)
{
	if (!bDressed)
	{
		bDressed = true;
		UMaterialInterface* Base = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Generated/Materials/M_Surface.M_Surface"), nullptr, LOAD_NoWarn | LOAD_Quiet);
		if (Base)
		{
			UMaterialInstanceDynamic* GlintMat = UMaterialInstanceDynamic::Create(Base, this);
			GlintMat->SetVectorParameterValue(TEXT("Color"), FLinearColor::FromSRGBColor(FColor(230, 245, 255)));
			GlintMat->SetScalarParameterValue(TEXT("Roughness"), .08f);
			GlintMat->SetScalarParameterValue(TEXT("Emissive"), GlowStrength);
			SetMaterial(0, GlintMat);
		}
	}
	if (bOn)
	{
		Owed += Dt * Amount / Lifetime;
		while (Owed >= 1.f)
		{
			Owed -= 1.f;
			if (Glints.Num() >= Amount)
			{
				continue;
			}
			FGlint G;
			G.At = Source;
			G.Velocity = Random.VRandCone(Toward, FMath::DegreesToRadians(SpreadDeg)) * Random.FRandRange(SlowestThrow, Fastest) * IceSimSpace::CmPerM;
			G.Radius = Random.FRandRange(SmallestRadius, LargestRadius);
			Glints.Add(G);
		}
	}
	else
	{
		Owed = 0.f;
	}
	for (int32 I = Glints.Num() - 1; I >= 0; --I)
	{
		FGlint& G = Glints[I];
		G.Age += Dt;
		if (G.Age >= Lifetime)
		{
			Glints.RemoveAtSwap(I);
			continue;
		}
		G.Velocity.Z -= Gravity * IceSimSpace::CmPerM * Dt;
		G.At += G.Velocity * Dt;
		const float FloorZ = G.Radius * IceSimSpace::CmPerM;
		if (G.At.Z < FloorZ)
		{
			G.At.Z = FloorZ;
			G.Velocity = FVector::ZeroVector;
		}
	}
	Drawn.Reset(Glints.Num());
	for (const FGlint& G : Glints)
	{
		const float Life = FMath::Clamp(G.Age / Lifetime, 0.f, 1.f);
		const float Fade = Life < FadeMid
			? FMath::Lerp(1.f, FadeMidScale, Life / FadeMid)
			: FMath::Lerp(FadeMidScale, 0.f, (Life - FadeMid) / (1.f - FadeMid));
		Drawn.Add(FTransform(FQuat::Identity, G.At, FVector(G.Radius * 2.f * Fade)));
	}
	const int32 Have = GetInstanceCount();
	if (Have > Drawn.Num())
	{
		for (int32 I = Have - 1; I >= Drawn.Num(); --I)
		{
			RemoveInstance(I);
		}
	}
	const int32 Kept = FMath::Min(Have, Drawn.Num());
	if (Kept > 0)
	{
		BatchUpdateInstancesTransforms(0, TArrayView<const FTransform>(Drawn.GetData(), Kept), true, true, true);
	}
	if (Drawn.Num() > Kept)
	{
		AddInstances(TArray<FTransform>(Drawn.GetData() + Kept, Drawn.Num() - Kept), false, true, false);
	}
}
