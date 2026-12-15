#include "IceBreath.h"
#include "IceSimSpace.h"
#include "Camera/PlayerCameraManager.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "UObject/ConstructorHelpers.h"

UIceBreath::UIceBreath()
{
	static ConstructorHelpers::FObjectFinder<UStaticMesh> Plane(TEXT("/Engine/BasicShapes/Plane.Plane"));
	if (Plane.Succeeded())
	{
		SetStaticMesh(Plane.Object);
	}
	SetCollisionEnabled(ECollisionEnabled::NoCollision);
	SetCastShadow(false);
	SetNumCustomDataFloats(1);
	// Puffs drift in world space after leaving the mouth (local_coords = false).
	SetUsingAbsoluteLocation(true);
	SetUsingAbsoluteRotation(true);
	SetUsingAbsoluteScale(true);
	Random.Initialize(FixedSeed);
}

void UIceBreath::Feed(const FVector& At, const FVector& Direction, bool bExhaling)
{
	Source = At;
	Toward = Direction.GetSafeNormal();
	if (Toward.IsNearlyZero())
	{
		Toward = FVector::ForwardVector;
	}
	bOn = bExhaling;
}

void UIceBreath::Clear()
{
	Puffs.Reset();
	Owed = 0.f;
	bOn = false;
	Random.Initialize(FixedSeed);
	ClearInstances();
}

void UIceBreath::Step(float Dt)
{
	if (!bDressed)
	{
		bDressed = true;
		UMaterialInterface* Base = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Generated/Materials/M_Breath.M_Breath"), nullptr, LOAD_NoWarn | LOAD_Quiet);
		if (Base)
		{
			UMaterialInstanceDynamic* Mist = UMaterialInstanceDynamic::Create(Base, this);
			Mist->SetVectorParameterValue(TEXT("Color"), FLinearColor::FromSRGBColor(FColor(224, 240, 255)));
			SetMaterial(0, Mist);
		}
	}
	if (bOn)
	{
		Owed += Dt * Amount / Lifetime;
		while (Owed >= 1.f)
		{
			Owed -= 1.f;
			if (Puffs.Num() >= Amount)
			{
				continue;
			}
			FPuff P;
			P.At = Source;
			P.Velocity = Random.VRandCone(Toward, FMath::DegreesToRadians(SpreadDegrees)) * Random.FRandRange(SlowestDrift, FastestDrift) * IceSimSpace::CmPerM;
			P.Size = Random.FRandRange(SmallestSize, LargestSize);
			Puffs.Add(P);
		}
	}
	else
	{
		Owed = 0.f;
	}
	for (int32 I = Puffs.Num() - 1; I >= 0; --I)
	{
		FPuff& P = Puffs[I];
		P.Age += Dt;
		if (P.Age >= Lifetime)
		{
			Puffs.RemoveAtSwap(I);
			continue;
		}
		P.Velocity.Z += Buoyancy * IceSimSpace::CmPerM * Dt;
		P.At += P.Velocity * Dt;
	}
	FVector CamAt = Source + Toward * IceSimSpace::CmPerM;
	if (const UWorld* World = GetWorld())
	{
		if (const APlayerController* PC = World->GetFirstPlayerController())
		{
			if (PC->PlayerCameraManager)
			{
				CamAt = PC->PlayerCameraManager->GetCameraLocation();
			}
		}
	}
	// /Engine/BasicShapes/Plane is 100 cm (1 m) across with normal +Z: scaling by Size * Spread
	// yields an exact metre-sized quad facing the camera while custom data 0 fades opacity in/out.
	Drawn.Reset(Puffs.Num());
	Fades.Reset(Puffs.Num());
	for (const FPuff& P : Puffs)
	{
		const float Life = FMath::Clamp(P.Age / Lifetime, 0.f, 1.f);
		const float Spread = FMath::Lerp(SpreadStart, 1.f, Life);
		const float Fade = Life < FadePeak
			? (Life / FadePeak)
			: FMath::Lerp(1.f, 0.f, (Life - FadePeak) / (1.f - FadePeak));
		const FVector ToCam = (CamAt - P.At).GetSafeNormal();
		const FQuat Billboard = ToCam.IsNearlyZero() ? FQuat::Identity : FRotationMatrix::MakeFromZ(ToCam).ToQuat();
		Drawn.Add(FTransform(Billboard, P.At, FVector(P.Size * Spread)));
		Fades.Add(Fade);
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
	for (int32 I = 0; I < Fades.Num(); ++I)
	{
		SetCustomData(I, TArrayView<const float>(&Fades[I], 1), I == Fades.Num() - 1);
	}
}
