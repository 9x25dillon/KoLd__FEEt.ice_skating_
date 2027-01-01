#include "IceSkater.h"
#include "IceRun.h"
#include "IceSimSpace.h"
#include "IceSpray.h"
#include "IceSparkle.h"
#include "IceBreath.h"
#include "Components/PoseableMeshComponent.h"
#include "Components/PointLightComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/SkeletalMesh.h"
#include "Engine/StaticMesh.h"
#include "ReferenceSkeleton.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Dom/JsonObject.h"
#include "UObject/ConstructorHelpers.h"
#include "Animation/MorphTarget.h"

namespace
{
	// skater.gd's constants, unchanged.
	constexpr double ComHeight = .95;
	constexpr double BodyWeight = 540.0;
	// The face (skater.gd): the eye's radius and the iris's scale on its dome, from build_athlete.py.
	constexpr double EyeDome = .0156;
	constexpr double IrisUvPerM = .42 / .0062;
	constexpr double EyeTurnMax = .3;
	constexpr double EyeDropMax = .2;
	constexpr double EyeSpeed = 8.0;
	constexpr double EyeDropPerHead = .33;
	constexpr double SaccadeBlink = .2;
	constexpr double BlinkClose = .07;
	constexpr double BlinkHold = .03;
	constexpr double BlinkOpen = .16;
	constexpr double BlinkRest = 1.5;
	constexpr double PoseRate = 12.0;
	constexpr double FallHit = .26;
	constexpr double FallRollFrom = .16;
	constexpr double FallRollTo = .62;
	constexpr double InertiaTucked = .95;
	constexpr double InertiaOpen = 4.0;
	// skater.gd's named shapes: sim/moves.ts SPIN_INERTIA_SCALE and SPIN_VARIATION_SCALE,
	// sim/params.ts spinSitKnee, sim/moves.ts SPLIT_RAISE; the rates are presentation.
	constexpr double SpinInertiaScale[3] = {1.0, 1.25, 2.2};
	constexpr double SpinVariationScale[3] = {1.0, 1.24, .85};
	constexpr double SpinSitKnee = .6;
	constexpr double SplitRaise = .85;
	constexpr double ShapeRate = 6.0;
	constexpr double CatchMemory = 1.5;
	constexpr double AirSettledRate = 1.5;
	constexpr double ArmRate = 14.0;
	constexpr double FootRate = 16.0;
	constexpr double PrepRate = 10.0;
	constexpr double SpinExit = 1.6;
	constexpr double SpinArmTurn = UE_DOUBLE_PI / 2.0;
	// How a clean jump landing finishes (the check-out / run-out). Presentation only.
	constexpr double LandingExit = 1.45;
	constexpr double ShoulderHold = .8;
	constexpr double ShouldersLevel = .62;
	constexpr double FreeToeTurnout = 1.3;
	constexpr double GazeDown = .105;
	constexpr double ArmLagStiffness = 36.0;
	constexpr double ArmLagDamping = 8.5;
	constexpr double ArmRateFunction = 12.5;
	constexpr double ArmRateExpression = 7.2;
	constexpr double SwayRateFunction = 1.15;
	constexpr double SwayRateExpression = .85;
	constexpr double SwayFunction = .45;
	constexpr double WristDrag = .085;
	constexpr double WristDroopFunction = .12;
	constexpr double WristDroopExpression = .34;
	constexpr double WristRate = 10.0;
	constexpr double MotionRate = 2.8;
	constexpr double SkirtStiffness = 135.0;
	constexpr double SkirtDrag = .915;
	// Its own fixed step: a spring stepped by the display's frame time hangs differently at every frame rate.
	constexpr double SkirtStep = 1.0 / 120.0;
	constexpr double ThighRadius = .085;
	constexpr double SkirtLegClear = .03;
	constexpr double ShinRadius = .055;
	constexpr double SkirtFlare = .68;
	constexpr double SkirtTop = -.07;
	constexpr double SkirtTrail = .017;
	constexpr double SkirtTrailMax = .095;
	constexpr double SkirtSwing = .030;
	constexpr double SkirtSwingMax = .115;

	// Godot's body frame: x right, y up, z back.
	const FVector Up(0.0, 1.0, 0.0);
	const FVector Down(0.0, -1.0, 0.0);

	double Ease(double Rate, double Dt) { return 1.0 - FMath::Exp(-Rate * Dt); }
	double Smooth(double From, double To, double X) { return FMath::SmoothStep(From, To, X); }

	/** Analytical critically-damped 2nd-order spring (skater.gd spring_step): smooth C1 flow with zero overshoot. */
	void SpringStep(FVector& Pos, FVector& Vel, const FVector& Target, double Omega, double Dt)
	{
		const double W = FMath::Max(Omega, 0.1);
		const double E = FMath::Exp(-W * Dt);
		const FVector D = Pos - Target;
		const FVector Temp = (Vel + D * W) * Dt;
		Vel = (Vel - Temp * W) * E;
		Pos = Target + (D + Temp) * E;
	}

	/** Godot's v.rotated(axis, angle): the right-hand rule, in the body frame's own numbers. */
	FVector Rotated(const FVector& V, const FVector& Axis, double Angle) { return FQuat(Axis, Angle).RotateVector(V); }
	FVector RotY(const FVector& V, double Angle) { return Rotated(V, Up, Angle); }

	double LerpAngle(double From, double To, double Weight)
	{
		const double Difference = FMath::Fmod(To - From, UE_DOUBLE_TWO_PI);
		const double Distance = FMath::Fmod(2.0 * Difference, UE_DOUBLE_TWO_PI) - Difference;
		return From + Distance * Weight;
	}

	double WrapF(double Value, double Min, double Max)
	{
		const double Range = Max - Min;
		return Range == 0.0 ? Min : Min + (Value - Min - Range * FMath::Floor((Value - Min) / Range));
	}

	double Cross2(const FVector2D& A, const FVector2D& B) { return A.X * B.Y - A.Y * B.X; }

	FVector LimitLength(const FVector& V, double Length)
	{
		const double Size = V.Size();
		return Size > Length && Size > 0.0 ? V * (Length / Size) : V;
	}
	/** skater.gd push_off: how far a point must move to stand Radius clear of the segment A-B. */
	FVector PushOff(const FVector& Point, const FVector& A, const FVector& B, double Radius)
	{
		const FVector Along = B - A;
		const FVector Nearest = A + Along * FMath::Clamp(FVector::DotProduct(Point - A, Along) / Along.SizeSquared(), 0.0, 1.0);
		const FVector Away = Point - Nearest;
		const double Size = Away.Size();
		return Size >= Radius || Size < .0001 ? FVector::ZeroVector : Away / Size * (Radius - Size);
	}

	/** Godot's SimSpace.direction: a sim vector in Godot's world frame. */
	FVector GodotDirection(double X, double Y) { return FVector(X, 0.0, -Y); }

	UMaterialInterface* GeneratedMaterial(const TCHAR* Name)
	{
		const FString Path = FString::Printf(TEXT("/Game/Generated/Materials/%s.%s"), Name, Name);
		return LoadObject<UMaterialInterface>(nullptr, *Path, nullptr, LOAD_NoWarn | LOAD_Quiet);
	}
}

AIceSkater::AIceSkater()
{
	PrimaryActorTick.bCanEverTick = true;
	PrimaryActorTick.TickGroup = TG_PostPhysics;
	Root = CreateDefaultSubobject<USceneComponent>(TEXT("Root"));
	SetRootComponent(Root);
	Body = CreateDefaultSubobject<UPoseableMeshComponent>(TEXT("Body"));
	Body->SetupAttachment(Root);
	Body->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	// The pose reaches well past the rest pose's bounds: a spiral, a fall.
	Body->SetBoundsScale(2.5f);
	StandIn = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("StandIn"));
	StandIn->SetupAttachment(Root);
	StandIn->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	static ConstructorHelpers::FObjectFinder<UStaticMesh> Cylinder(TEXT("/Engine/BasicShapes/Cylinder.Cylinder"));
	if (Cylinder.Succeeded())
	{
		StandIn->SetStaticMesh(Cylinder.Object);
	}
	Spray = CreateDefaultSubobject<UIceSpray>(TEXT("Spray"));
	Spray->SetupAttachment(Root);
	Sparkle = CreateDefaultSubobject<UIceSparkle>(TEXT("Sparkle"));
	Sparkle->SetupAttachment(Root);
	Breath = CreateDefaultSubobject<UIceBreath>(TEXT("Breath"));
	Breath->SetupAttachment(Root);
	// skater.gd contact_shadow: one tight grounding shadow per loaded blade.
	ContactShadow = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("ContactShadowLeft"));
	ContactShadow->SetupAttachment(Root);
	ContactShadowRight = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("ContactShadowRight"));
	ContactShadowRight->SetupAttachment(Root);
	static ConstructorHelpers::FObjectFinder<UStaticMesh> ShadowPlane(TEXT("/Engine/BasicShapes/Plane.Plane"));
	if (ShadowPlane.Succeeded())
	{
		ContactShadow->SetStaticMesh(ShadowPlane.Object);
		ContactShadowRight->SetStaticMesh(ShadowPlane.Object);
	}
	for (UStaticMeshComponent* Shadow : {ContactShadow.Get(), ContactShadowRight.Get()})
	{
		Shadow->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Shadow->SetCastShadow(false);
		Shadow->SetRelativeLocation(FVector(0.0, 0.0, 2.2));
		Shadow->SetRelativeScale3D(FVector(.08, .27, 1.0));
		Shadow->SetVisibility(false);
	}
	// skater.gd hero_rim: warm champagne rim/kick light separating hair, shoulders & pleats from dark stands.
	HeroRim = CreateDefaultSubobject<UPointLightComponent>(TEXT("HeroRim"));
	HeroRim->SetupAttachment(Root);
	// skater.gd hero_rim, softened so it no longer blows out her crown or glares on her arms:
	// energy 1.35 -> .55 and specular 1.3 -> .42, moved up, aside and back, reaching 4.8 m.
	HeroRim->SetRelativeLocation(IceSimSpace::FromBody(FVector(.35, 2.35, 1.95)));
	HeroRim->SetLightColor(FLinearColor::FromSRGBColor(FColor::FromHex(TEXT("fff0dc"))));
	HeroRim->SetIntensityUnits(ELightUnits::Candelas);
	HeroRim->SetIntensity(180.f * .55f / 1.35f);
	HeroRim->SetSpecularScale(.42f / 1.3f);
	HeroRim->SetAttenuationRadius(480.f);
	HeroRim->SetCastShadows(false);
	StandIn->SetRelativeLocation(FVector(0.0, 0.0, 85.0));
	StandIn->SetRelativeScale3D(FVector(.32, .32, 1.7));
	StandIn->SetVisibility(true);

	for (FVector& V : TrunkOffsets) V = FVector::ZeroVector;
	FreeFeet[0] = FVector(-.14, .22, .40);
	FreeFeet[1] = FVector(.14, .22, .40);
	FreeVel[0] = FreeVel[1] = FVector::ZeroVector;
	PrepFeet[0] = PrepFeet[1] = FVector::ZeroVector;
	ArmTargets[0] = FVector(-.26, -.11, -.02);
	ArmTargets[1] = FVector(-.45, -.13, -.13);
	ArmTargets[2] = FVector(.26, -.11, -.02);
	ArmTargets[3] = FVector(.45, -.13, -.13);
	for (FVector& V : ArmVel) V = FVector::ZeroVector;
	HandLast[0] = HandLast[1] = FVector::ZeroVector;
	HandAim[0] = HandAim[1] = Down;
	ContactSlide[0] = ContactSlide[1] = FVector::ZeroVector;
}

bool AIceSkater::LoadModel(const FString& ObjectPath)
{
	USkeletalMesh* Mesh = LoadObject<USkeletalMesh>(nullptr, *ObjectPath);
	if (!Mesh)
	{
		UE_LOG(LogIceRun, Error, TEXT("No skater model at %s: run games/ice-run-unreal/tools/prepare.mjs. Showing a stand-in."), *ObjectPath);
		bHasModel = false;
		StandIn->SetVisibility(true);
		return false;
	}
	// A mesh change keeps the component's materials by slot index, and the models order their slots
	// differently: what the last model wore would land on this one's other parts.
	Body->EmptyOverrideMaterials();
	NativeSkates.Empty();
	ClothMaterials.Empty();
	Body->SetSkinnedAssetAndUpdate(Mesh);
	CurrentModelPath = ObjectPath;
	bHasModel = true;
	StandIn->SetVisibility(false);
	MeasureRig();
	SetUpFace();
	return true;
}

int32 AIceSkater::ApplyCostume(const TSharedPtr<FJsonObject>& Skin)
{
	WornCostume = Skin;
	if (!Skin.IsValid() || !bHasModel)
	{
		return 0;
	}
	// skater.gd SKIN_SLOTS, by the material names the .glb carries (Interchange keeps them, '_' for ' ').
	static const TMap<FString, FString> Slots = {
		{TEXT("midnight plum satin"), TEXT("bodice")}, {TEXT("flowing skirt satin"), TEXT("skirt")}, {TEXT("chiffon overskirt"), TEXT("skirt")}, {TEXT("illusion sleeve"), TEXT("sleeve")},
		{TEXT("champagne crystals"), TEXT("trim")}, {TEXT("espresso hair"), TEXT("hair")}, {TEXT("warm porcelain"), TEXT("skin")}, {TEXT("skin-tone tights"), TEXT("tights")}};
	auto Colour = [&Skin](const TCHAR* Key, const TCHAR* Fallback)
	{
		FString Hex;
		if (!Skin->TryGetStringField(Key, Hex))
		{
			Hex = Fallback;
		}
		return FLinearColor::FromSRGBColor(FColor::FromHex(Hex));
	};
	bool bCustom = false;
	Skin->TryGetBoolField(TEXT("custom"), bCustom);
	ClothMaterials.Empty();
	// game/atelier.ts FABRICS order: 0 satin, 1 velvet, 2 lycra, 3 mesh, 4 sequin.
	FString FabricName = TEXT("satin");
	Skin->TryGetStringField(TEXT("fabric"), FabricName);
	static const TArray<FString> Fabrics = {TEXT("satin"), TEXT("velvet"), TEXT("lycra"), TEXT("mesh"), TEXT("sequin")};
	const int32 FabricIndex = FMath::Max(0, Fabrics.IndexOfByKey(FabricName.ToLower()));
	double CrystalDensity = 0.0;
	Skin->TryGetNumberField(TEXT("crystals"), CrystalDensity);
	CrystalDensity = FMath::Clamp(CrystalDensity, 0.0, 1.0);
	const FLinearColor CrystalTint = Colour(TEXT("trim"), TEXT("e8cca0"));
	const bool bIsAthleteModel = CurrentModelPath.Contains(TEXT("Athlete"));
	int32 Worn = 0;
	const TArray<FName> Names = Body->GetMaterialSlotNames();
	const USkeletalMesh* Mesh = Cast<USkeletalMesh>(Body->GetSkinnedAsset());
	bool bHasTightsCover = false;
	for (const FName& SlotName : Names)
	{
		if (SlotName.ToString().Replace(TEXT("_"), TEXT(" ")).ToLower() == TEXT("tights over boot"))
		{
			bHasTightsCover = true;
			break;
		}
	}
	for (int32 I = 0; I < Names.Num(); ++I)
	{
		const FString MaterialName = Names[I].ToString().Replace(TEXT("_"), TEXT(" ")).ToLower();
		const bool bCostumeSurface = Slots.Contains(MaterialName)
			|| MaterialName == TEXT("tights over boot")
			|| (MaterialName == TEXT("boot laces") && !bLacesColoured);
		if (bCostumeSurface && Mesh && Mesh->GetMaterials().IsValidIndex(I))
		{
			// A costume can switch from chiffon to satin, or from a hidden cover back to native.
			// Always start from the imported surface rather than the previous dynamic instance.
			Body->SetMaterial(I, Mesh->GetMaterials()[I].MaterialInterface);
		}
		// skater.gd recolour: hide native laces under tights-over-boot so lace tips never poke through.
		if (MaterialName == TEXT("boot laces") && bHasTightsCover && !bBootColoured && !bLacesColoured)
		{
			if (UMaterialInterface* Hidden = GeneratedMaterial(TEXT("M_HiddenCover")))
			{
				Body->SetMaterial(I, Hidden);
			}
			continue;
		}
		// skater.gd _apply_blade_steel: native blades wear high-polish metallic steel (0.94 metal, 0.11 rough).
		if (MaterialName == TEXT("polished steel") && !NativeSkates.Contains(I))
		{
			if (UMaterialInstanceDynamic* Steel = Body->CreateDynamicMaterialInstance(I))
			{
				Steel->SetScalarParameterValue(TEXT("MetallicFactor"), .94f);
				Steel->SetScalarParameterValue(TEXT("RoughnessFactor"), .11f);
			}
			continue;
		}
		if (MaterialName == TEXT("tights over boot"))
		{
			if (bBootColoured)
			{
				if (UMaterialInterface* Hidden = GeneratedMaterial(TEXT("M_HiddenCover")))
				{
					Body->SetMaterial(I, Hidden);
				}
				continue;
			}
			UMaterialInstanceDynamic* Cover = Body->CreateDynamicMaterialInstance(I);
			if (!Cover)
			{
				continue;
			}
			if (bCustom)
			{
				const FLinearColor Wanted = Colour(TEXT("tights"), TEXT("d4a68b"));
				const FLinearColor Own = FLinearColor::FromSRGBColor(FColor::FromHex(TEXT("d9b39b")));
				FLinearColor Base = FLinearColor::White;
				Cover->GetVectorParameterValue(FHashedMaterialParameterInfo(TEXT("BaseColorFactor")), Base);
				const FLinearColor Ratio(FMath::Min(Wanted.R / Own.R, 1.4f), FMath::Min(Wanted.G / Own.G, 1.4f), FMath::Min(Wanted.B / Own.B, 1.4f));
				Cover->SetVectorParameterValue(TEXT("BaseColorFactor"), FLinearColor(Base.R * Ratio.R, Base.G * Ratio.G, Base.B * Ratio.B, Base.A));
			}
			++Worn;
			continue;
		}
		const FString* Slot = Slots.Find(MaterialName);
		if (!Slot)
		{
			continue;
		}
		UMaterialInstanceDynamic* M = Body->CreateDynamicMaterialInstance(I);
		if (!M)
		{
			continue;
		}
		if (MaterialName == TEXT("chiffon overskirt"))
		{
			if (UMaterialInterface* Chiffon = GeneratedMaterial(TEXT("M_Chiffon")))
			{
				M = UMaterialInstanceDynamic::Create(Chiffon, this);
				M->SetVectorParameterValue(TEXT("Tint"), Colour(TEXT("skirt"), TEXT("ffffff")));
				M->SetScalarParameterValue(TEXT("Motion"), .08f);
				Body->SetMaterial(I, M);
				ClothMaterials.Add(M);
			}
			else
			{
				M->SetVectorParameterValue(TEXT("BaseColorFactor"), Colour(TEXT("skirt"), TEXT("ffffff")));
			}
			++Worn;
			continue;
		}
		if (*Slot == TEXT("bodice") || *Slot == TEXT("skirt") || *Slot == TEXT("sleeve"))
		{
			const FLinearColor Swatch = Colour(**Slot, TEXT("ffffff"));
			if (*Slot == TEXT("sleeve") && bIsAthleteModel)
			{
				if (UMaterialInterface* Sheer = GeneratedMaterial(TEXT("M_Sheer")))
				{
					M = UMaterialInstanceDynamic::Create(Sheer, this);
					M->SetVectorParameterValue(TEXT("Tint"), Swatch);
					Body->SetMaterial(I, M);
					++Worn;
					continue;
				}
			}
			if (UMaterialInterface* FabricBase = GeneratedMaterial(TEXT("M_Fabric")))
			{
				M = UMaterialInstanceDynamic::Create(FabricBase, this);
				M->SetVectorParameterValue(TEXT("Tint"), Swatch);
				M->SetScalarParameterValue(TEXT("IsSkirt"), *Slot == TEXT("skirt") ? 1.f : 0.f);
				M->SetScalarParameterValue(TEXT("IsSleeve"), *Slot == TEXT("sleeve") ? 1.f : 0.f);
				M->SetScalarParameterValue(TEXT("Fabric"), float(FabricIndex));
				// skater.gd: stones gather on the bodice; sleeves get 0.6x and skirt density^2.
				const float SlotCrystals = float(*Slot == TEXT("bodice") ? CrystalDensity : (*Slot == TEXT("sleeve") ? CrystalDensity * .6 : CrystalDensity * CrystalDensity));
				M->SetScalarParameterValue(TEXT("Crystals"), SlotCrystals);
				M->SetVectorParameterValue(TEXT("CrystalTint"), CrystalTint);
				M->SetScalarParameterValue(TEXT("Motion"), .08f);
				Body->SetMaterial(I, M);
				ClothMaterials.Add(M);
				++Worn;
				continue;
			}
		}
		FLinearColor Factor = FLinearColor::White;
		if (*Slot == TEXT("hair"))
		{
			// The paint fades to orange at the tips; the costume's colour settles it (skater.gd).
			Factor = FMath::Lerp(Colour(TEXT("hair"), TEXT("4a3528")), FLinearColor::White, .42f);
			// hair.gdshader (#182/#183): matte roughness 0.62 and zero metal so the close hero rim
			// light does not blow out a hot white crown glint.
			M->SetScalarParameterValue(TEXT("RoughnessFactor"), .62f);
			M->SetScalarParameterValue(TEXT("MetallicFactor"), 0.f);
		}
		else if (*Slot == TEXT("skin") || *Slot == TEXT("tights"))
		{
			// A design tints the paint by its swatch against the paint's own tone, so the detail stays.
			if (bCustom)
			{
				const FLinearColor Wanted = Colour(**Slot, TEXT("d4a68b"));
				const FLinearColor Own = FLinearColor::FromSRGBColor(FColor::FromHex(*Slot == TEXT("skin") ? TEXT("e7bfa6") : TEXT("d9b39b")));
				Factor = FLinearColor(FMath::Min(Wanted.R / Own.R, 1.4f), FMath::Min(Wanted.G / Own.G, 1.4f), FMath::Min(Wanted.B / Own.B, 1.4f));
			}
		}
		else
		{
			Factor = Colour(**Slot, TEXT("ffffff"));
			if (*Slot == TEXT("trim"))
			{
				// skater.gd: champagne crystal trim wears metallic sheen (0.55 metal, 0.22 rough).
				M->SetScalarParameterValue(TEXT("MetallicFactor"), .55f);
				M->SetScalarParameterValue(TEXT("RoughnessFactor"), .22f);
			}
		}
		M->SetVectorParameterValue(TEXT("BaseColorFactor"), Factor);
		++Worn;
	}
	return Worn;
}

int32 AIceSkater::ApplySkates(const TSharedPtr<FJsonObject>& Look)
{
	if (!Look.IsValid() || !bHasModel)
	{
		return 0;
	}
	bBootColoured = false;
	const TSharedPtr<FJsonObject>* Boot = nullptr;
	if (Look->TryGetObjectField(TEXT("boot"), Boot) && *Boot)
	{
		bool bNative = false;
		(*Boot)->TryGetBoolField(TEXT("native"), bNative);
		bBootColoured = !bNative;
	}
	bLacesColoured = false;
	const TSharedPtr<FJsonObject>* Laces = nullptr;
	if (Look->TryGetObjectField(TEXT("laces"), Laces) && *Laces)
	{
		bool bNative = false;
		(*Laces)->TryGetBoolField(TEXT("native"), bNative);
		bLacesColoured = !bNative;
	}
	// skater.gd SKATE_PARTS, by the same material names.
	static const TMap<FString, FString> Parts = {
		{TEXT("ivory leather boots"), TEXT("boot")}, {TEXT("polished steel"), TEXT("blade")}, {TEXT("boot laces"), TEXT("laces")},
		{TEXT("stacked leather heel"), TEXT("heel")}, {TEXT("stacked leather heel l"), TEXT("heel")}, {TEXT("stacked leather heel r"), TEXT("heel")}};
	int32 Worn = 0;
	const TArray<FName> Names = Body->GetMaterialSlotNames();
	for (int32 I = 0; I < Names.Num(); ++I)
	{
		const FString* Part = Parts.Find(Names[I].ToString().Replace(TEXT("_"), TEXT(" ")).ToLower());
		const TSharedPtr<FJsonObject>* Want = nullptr;
		if (!Part || !Look->TryGetObjectField(**Part, Want))
		{
			continue;
		}
		UMaterialInstanceDynamic* M = Body->CreateDynamicMaterialInstance(I);
		if (!M)
		{
			continue;
		}
		// Read the model's own look once, before any repaint, so a native part can be put back.
		if (!NativeSkates.Contains(I))
		{
			FLinearColor Colour = FLinearColor::White;
			float Roughness = 1.f, Metallic = 0.f;
			M->GetVectorParameterValue(FHashedMaterialParameterInfo(TEXT("BaseColorFactor")), Colour);
			M->GetScalarParameterValue(FHashedMaterialParameterInfo(TEXT("RoughnessFactor")), Roughness);
			M->GetScalarParameterValue(FHashedMaterialParameterInfo(TEXT("MetallicFactor")), Metallic);
			NativeSkates.Add(I, MakeTuple(Colour, Roughness, Metallic));
		}
		bool bNative = false;
		(*Want)->TryGetBoolField(TEXT("native"), bNative);
		FString Hex;
		double Roughness = 0.0, Metallic = 0.0;
		(*Want)->TryGetStringField(TEXT("hex"), Hex);
		(*Want)->TryGetNumberField(TEXT("roughness"), Roughness);
		(*Want)->TryGetNumberField(TEXT("metallic"), Metallic);
		// Use M_Heel on heel slots so native walnut heels get skater.gd's banded colour texture and
		// lamination normal at runtime while dyed heels stay clean and undarkened (Banded = 0).
		if (*Part == TEXT("heel"))
		{
			if (UMaterialInterface* HeelBase = GeneratedMaterial(TEXT("M_Heel")))
			{
				UMaterialInstanceDynamic* Existing = Cast<UMaterialInstanceDynamic>(Body->GetMaterial(I));
				if (Existing && Existing->Parent == HeelBase)
				{
					M = Existing;
				}
				else
				{
					M = UMaterialInstanceDynamic::Create(HeelBase, this);
					Body->SetMaterial(I, M);
				}
			}
		}
		const TTuple<FLinearColor, float, float>& Own = NativeSkates[I];
		// The clearcoat of a patent finish has no parameter on the glTF material: it shows as the low roughness alone.
		M->SetVectorParameterValue(TEXT("BaseColorFactor"), bNative || Hex.IsEmpty() ? Own.Get<0>() : FLinearColor::FromSRGBColor(FColor::FromHex(Hex)));
		M->SetScalarParameterValue(TEXT("RoughnessFactor"), bNative ? Own.Get<1>() : float(Roughness));
		M->SetScalarParameterValue(TEXT("MetallicFactor"), bNative ? Own.Get<2>() : float(Metallic));
		// skater.gd's native finishes (the reference realism pass): polished steel (cfd6de, .96 metal,
		// .08 rough), pebbled white leather (ede8df, .48), the stacked walnut heel (M_Heel's banded
		// laminations, with its mean tone #6a4d38 as fallback, .58) and matte cotton laces (f2efe9, .88).
		if (bNative)
		{
			const TCHAR* NativeHex = nullptr;
			float NativeRough = 0.f, NativeMetal = 0.f;
			if (*Part == TEXT("blade")) { NativeHex = TEXT("cfd6de"); NativeRough = .08f; NativeMetal = .96f; }
			else if (*Part == TEXT("boot")) { NativeHex = TEXT("ede8df"); NativeRough = .48f; }
			else if (*Part == TEXT("heel")) { NativeHex = TEXT("6a4d38"); NativeRough = .58f; }
			else if (*Part == TEXT("laces")) { NativeHex = TEXT("f2efe9"); NativeRough = .88f; }
			if (NativeHex)
			{
				M->SetVectorParameterValue(TEXT("BaseColorFactor"), FLinearColor::FromSRGBColor(FColor::FromHex(NativeHex)));
				M->SetScalarParameterValue(TEXT("RoughnessFactor"), NativeRough);
				M->SetScalarParameterValue(TEXT("MetallicFactor"), NativeMetal);
			}
		}
		// The pebbled leather grain and the heel's laminations: .42 on the native boot and .36 on a
		// dyed one, .55 and banded colour on the native heel, flat and undarkened on a dyed heel.
		if (*Part == TEXT("boot"))
		{
			M->SetScalarParameterValue(TEXT("NormalScale"), bNative ? .42f : .36f);
		}
		else if (*Part == TEXT("heel"))
		{
			M->SetScalarParameterValue(TEXT("NormalScale"), bNative ? .55f : 0.f);
			M->SetScalarParameterValue(TEXT("Banded"), bNative ? 1.f : 0.f);
			M->SetScalarParameterValue(TEXT("SpecularFactor"), bNative ? .24f : .5f);
		}
		++Worn;
	}
	// skater.gd recolour() sees both choices together; a skate change must update the cover too.
	if (WornCostume.IsValid())
	{
		ApplyCostume(WornCostume);
	}
	return Worn;
}

void AIceSkater::MeasureRig()
{
	const USkeletalMesh* Mesh = Cast<USkeletalMesh>(Body->GetSkinnedAsset());
	if (!Mesh)
	{
		return;
	}
	const FReferenceSkeleton& Ref = Mesh->GetRefSkeleton();
	const TArray<FTransform>& Local = Ref.GetRefBonePose();
	TArray<FTransform> Component;
	Component.SetNum(Ref.GetNum());
	Rest.Reset();
	for (int32 I = 0; I < Ref.GetNum(); ++I)
	{
		const int32 Parent = Ref.GetParentIndex(I);
		Component[I] = Parent == INDEX_NONE ? Local[I] : Local[I] * Component[Parent];
		Rest.Add(Ref.GetBoneName(I), Component[I]);
	}
	const FTransform* ThighL = Rest.Find(TEXT("ThighL"));
	const FTransform* ThighR = Rest.Find(TEXT("ThighR"));
	const FTransform* ShinL = Rest.Find(TEXT("ShinL"));
	if (!ThighL || !ThighR || !ShinL || !Rest.Contains(TEXT("ArmL")))
	{
		UE_LOG(LogIceRun, Error, TEXT("The skater model lacks the Hips/Spine/Head/Thigh/Shin/Foot/Arm/Forearm skeleton skater.gd poses."));
		return;
	}

	// Which local axis runs along a bone: whatever the importer made of Blender's +Y.
	const FVector Along = ThighL->GetRotation().UnrotateVector((ShinL->GetLocation() - ThighL->GetLocation()).GetSafeNormal());
	const FVector Abs = Along.GetAbs();
	AlongLocal = Abs.X >= Abs.Y && Abs.X >= Abs.Z ? FVector(FMath::Sign(Along.X), 0, 0)
		: Abs.Y >= Abs.Z ? FVector(0, FMath::Sign(Along.Y), 0)
		: FVector(0, 0, FMath::Sign(Along.Z));

	// Face the model along the actor's +X: its right is from the left thigh to the right.
	const FVector RightSide = FVector(ThighR->GetLocation() - ThighL->GetLocation()).GetSafeNormal2D();
	const FVector Forward = FVector::CrossProduct(RightSide, FVector::UpVector);
	Body->SetRelativeRotation(FRotator(0.0, -FMath::RadiansToDegrees(FMath::Atan2(Forward.Y, Forward.X)), 0.0));
	Body->SetRelativeLocation(FVector::ZeroVector);

	const FQuat Turn = Body->GetRelativeRotation().Quaternion();
	auto At = [&](const TCHAR* Bone)
	{
		const FTransform* T = Rest.Find(Bone);
		return T ? IceSimSpace::ToBody(Turn.RotateVector(T->GetLocation())) : FVector::ZeroVector;
	};
	Thigh = FVector::Dist(At(TEXT("ThighL")), At(TEXT("ShinL")));
	Shin = FVector::Dist(At(TEXT("ShinL")), At(TEXT("FootL")));
	AnkleHeight = At(TEXT("FootL")).Y;
	HipHalfWidth = FMath::Abs(At(TEXT("ThighL")).X);
	ComAboveHip = ComHeight - At(TEXT("ThighL")).Y;
	HipsLength = FVector::Dist(At(TEXT("Hips")), At(TEXT("Spine")));
	SpineLength = FVector::Dist(At(TEXT("Spine")), At(TEXT("Head")));
	ShoulderRest = FVector2D(FMath::Abs(At(TEXT("ArmL")).X), At(TEXT("Head")).Y - At(TEXT("ArmL")).Y);
	UpperArm = FVector::Dist(At(TEXT("ArmL")), At(TEXT("ForearmL")));
	if (Rest.Contains(TEXT("HandL")))
	{
		Forearm = FVector::Dist(At(TEXT("ForearmL")), At(TEXT("HandL")));
	}
	MeasureSkirt();
	UE_LOG(LogIceRun, Log, TEXT("Skater rig: %d bones, along-axis %s, facing turn %.1f deg; thigh %.3f shin %.3f ankle %.3f hip half-width %.3f spine %.3f upper arm %.3f forearm %.3f m"),
		Ref.GetNum(), *AlongLocal.ToString(), Body->GetRelativeRotation().Yaw, Thigh, Shin, AnkleHeight, HipHalfWidth, SpineLength, UpperArm, Forearm);
}

void AIceSkater::ApplyFrame(const FIceFrame& Frame, bool bSnap)
{
	State = Frame.State;
	bPreviewFall = false;
	bPreviewing = false;
	// game/choreo.ts: the bridge's plans; one it has dropped fades out from where it is.
	if (bSnap)
	{
		BasePlan = FIcePlan();
		TopPlan = FIcePlan();
	}
	auto Take = [](FIcePlan& Mine, double& MyAt, const FIcePlan& Theirs)
	{
		if (Theirs.bValid)
		{
			if (!Mine.bValid || Mine.Id != Theirs.Id)
			{
				Mine = Theirs;
			}
			else
			{
				Mine.Dur = Theirs.Dur;
				Mine.BlendOut = Theirs.BlendOut;
			}
			MyAt = Theirs.At;
		}
		else if (Mine.bValid)
		{
			Mine.Dur = FMath::Min(Mine.Dur, MyAt + FMath::Min(Mine.BlendOut, .3));
		}
	};
	Take(BasePlan, BaseAt, Frame.Base);
	Take(TopPlan, TopAt, Frame.Top);
	bHaveState = true;
	// game/motion/player.ts: the clip for this frame, if any; the last pose is kept to ease out of.
	const TSharedPtr<FJsonObject>* Motion = nullptr;
	bMotionLive = Frame.Raw.IsValid() && Frame.Raw->TryGetObjectField(TEXT("motion"), Motion) && Motion->IsValid();
	if (bMotionLive)
	{
		const TSharedPtr<FJsonObject>* P = nullptr;
		if ((*Motion)->TryGetObjectField(TEXT("pose"), P)) MotionPose = *P;
		(*Motion)->TryGetStringField(TEXT("layer"), MotionLayer);
	}
	bPoseLow = Frame.bLow;
	ArmStyle = Frame.ArmStyle;
	// sim/solver.ts freeLegRaiseTick and sim/moves.ts spinVariation, read where FIceState does not carry them.
	FreeRaise = -1.0;
	SpinVariation = 0;
	const TSharedPtr<FJsonObject>* RawState = nullptr;
	if (Frame.Raw.IsValid() && Frame.Raw->TryGetObjectField(TEXT("state"), RawState) && RawState->IsValid())
	{
		double Raise = 0.0;
		if ((*RawState)->TryGetNumberField(TEXT("freeRaise"), Raise)) FreeRaise = Raise;
		const TSharedPtr<FJsonObject>* RawSpin = nullptr;
		double Variation = 0.0;
		if ((*RawState)->TryGetObjectField(TEXT("spin"), RawSpin) && RawSpin->IsValid() && (*RawSpin)->TryGetNumberField(TEXT("variation"), Variation))
		{
			SpinVariation = FMath::Clamp(int32(Variation), 0, 2);
		}
	}
	FrameAge = 0.0;
	if (bSnap || !bInitialized)
	{
		Spray->Clear();
		Sparkle->Clear();
		Breath->Clear();
		bSkirtDirty = true;
		PrepFeet[0] = PrepFeet[1] = FVector::ZeroVector;
		PrepAmount[0] = PrepAmount[1] = 0.0;
		bBladeWasOnIce[0] = bBladeWasOnIce[1] = true;
		CheckoutLandedTick = State.Landed.bValid ? State.Landed.Tick : -1;
		LastBurstLandedTick = CheckoutLandedTick;
		bWasFallenBurst = State.bFallen;
		LandingExitLeft = 0.0;
		EdgeFlow = 0.0;
		HeadTilt = 0.0;
		for (FVector& V : ArmVel) V = FVector::ZeroVector;
		FreeVel[0] = FreeVel[1] = FVector::ZeroVector;
		Facing = FMath::Atan2(State.Heading.Y, State.Heading.X);
		SetActorLocationAndRotation(IceSimSpace::Point(State.Pos.X, State.Pos.Y, FMath::Max(0.0, State.JumpZ) + LiftHeight),
			FRotator(0.0, -FMath::RadiansToDegrees(Facing), 0.0));
		bInitialized = true;
	}
}

void AIceSkater::PlayTrack(const TSharedPtr<FJsonObject>& Baked)
{
	Track = Baked;
	TrackT = 0.0;
}

void AIceSkater::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	if (!bHaveState)
	{
		return;
	}
	// game/motion/track.ts: step through the baked poses by time, looping or held on the last.
	const TArray<TSharedPtr<FJsonValue>>* Poses = nullptr;
	if (Track.IsValid() && Track->TryGetArrayField(TEXT("poses"), Poses) && Poses->Num() > 0)
	{
		TrackT += FMath::Min(DeltaSeconds, .1f);
		bool bLoop = false;
		double Fps = 30.0;
		Track->TryGetBoolField(TEXT("loop"), bLoop);
		Track->TryGetNumberField(TEXT("fps"), Fps);
		const int32 I = FMath::FloorToInt32(TrackT * Fps);
		MotionPose = (*Poses)[bLoop ? I % Poses->Num() : FMath::Min(I, Poses->Num() - 1)]->AsObject();
		MotionLayer = TEXT("full");
		bMotionLive = MotionPose.IsValid();
	}
	Pose(FMath::Min(DeltaSeconds, .1f));
	Spray->Step(FMath::Min(DeltaSeconds, .1f));
	Sparkle->Step(FMath::Min(DeltaSeconds, .1f));
	Breath->Step(FMath::Min(DeltaSeconds, .1f));
}

FVector AIceSkater::BodyFromSim(double X, double Y) const
{
	const double Forward = X * FMath::Cos(Facing) + Y * FMath::Sin(Facing);
	const double Left = -X * FMath::Sin(Facing) + Y * FMath::Cos(Facing);
	return FVector(-Left, 0.0, -Forward);
}

FVector AIceSkater::ToComponent(const FVector& BodyPoint) const
{
	return Body->GetRelativeTransform().InverseTransformPosition(IceSimSpace::FromBody(BodyPoint));
}

FVector AIceSkater::ToComponentDir(const FVector& BodyDir) const
{
	return Body->GetRelativeTransform().InverseTransformVectorNoScale(IceSimSpace::DirFromBody(BodyDir));
}

void AIceSkater::AimBone(FName Name, const FVector& Head, const FVector& Tail, double Twist)
{
	const FTransform* RestPose = Rest.Find(Name);
	if (!RestPose)
	{
		return;
	}
	const FVector A = ToComponent(Head);
	const FVector Direction = (ToComponent(Tail) - A).GetSafeNormal();
	if (Direction.IsNearlyZero())
	{
		return;
	}
	const FQuat RestRotation = RestPose->GetRotation();
	FQuat Aimed = FQuat::FindBetweenNormals(RestRotation.RotateVector(AlongLocal), Direction) * RestRotation;
	if (Twist != 0.0)
	{
		// A turn about the bone, anticlockwise from above in the body frame: the
		// opposite sense in Unreal's left-handed numbers.
		Aimed = FQuat(Direction, -Twist) * Aimed;
	}
	Body->SetBoneTransformByName(Name, FTransform(Aimed, A, RestPose->GetScale3D()), EBoneSpaces::ComponentSpace);
}

void AIceSkater::AimFoot(FName Name, const FVector& Ankle, const FVector& Toe, const FVector& UpDir)
{
	const FTransform* RestPose = Rest.Find(Name);
	if (!RestPose)
	{
		return;
	}
	const FQuat RestRotation = RestPose->GetRotation();
	const FVector RestAlong = RestRotation.RotateVector(AlongLocal);
	const FVector RestToe = FVector(RestAlong.X, RestAlong.Y, 0.0).GetSafeNormal();
	const FVector T = ToComponentDir(Toe).GetSafeNormal();
	const FVector U = ToComponentDir(UpDir).GetSafeNormal();
	if (RestToe.IsNearlyZero() || T.IsNearlyZero())
	{
		return;
	}
	// The turn that carries the rest boot's toe and top onto the blade's (skater.gd bone_frame).
	const FQuat ToToe = FQuat::FindBetweenNormals(RestToe, T);
	const FVector Rolled = ToToe.RotateVector(FVector::UpVector);
	const FVector From = (Rolled - T * FVector::DotProduct(Rolled, T)).GetSafeNormal();
	const FVector To = (U - T * FVector::DotProduct(U, T)).GetSafeNormal();
	const double Roll = FMath::Atan2(FVector::DotProduct(FVector::CrossProduct(From, To), T), FVector::DotProduct(From, To));
	const FQuat Aimed = FQuat(T, Roll) * ToToe * RestRotation;
	Body->SetBoneTransformByName(Name, FTransform(Aimed, ToComponent(Ankle), RestPose->GetScale3D()), EBoneSpaces::ComponentSpace);
}

FVector AIceSkater::PlantLeg(const FString& Suffix, const FVector& Hip, const FVector& Ankle, const FVector& Pole)
{
	const FVector Delta = Ankle - Hip;
	const double Reach = FMath::Clamp(Delta.Size(), .1, Thigh + Shin - .001);
	const FVector Direction = Delta.GetSafeNormal();
	const FVector Bend = (Pole - Direction * FVector::DotProduct(Pole, Direction)).GetSafeNormal();
	const double Along = (Thigh * Thigh - Shin * Shin + Reach * Reach) / (2.0 * Reach);
	const FVector Knee = Hip + Direction * Along + Bend * FMath::Sqrt(FMath::Max(0.0, Thigh * Thigh - Along * Along));
	AimBone(FName(TEXT("Thigh") + Suffix), Hip, Knee);
	AimBone(FName(TEXT("Shin") + Suffix), Knee, Ankle);
	return Knee;
}

double AIceSkater::ExitProgress() const
{
	return 1.0 - SpinExitLeft / SpinExit;
}

double AIceSkater::ExitAmount() const
{
	if (SpinExitLeft <= 0.0)
	{
		return 0.0;
	}
	const double At = ExitProgress();
	return Smooth(0.0, .22, At) * (1.0 - Smooth(.7, 1.0, At));
}

int32 AIceSkater::LiftedBlade() const
{
	return ExitAmount() > .01 ? 1 - SpinFoot : -1;
}

void AIceSkater::TrackFall(float Dt)
{
	// The landing hip is the side she was already going down on, latched (skater.gd track_fall).
	if (!State.bFallen)
	{
		FallClock = -1.0;
		return;
	}
	if (FallClock >= 0.0)
	{
		FallClock += Dt;
		return;
	}
	FallClock = 0.0;
	const double TowardLeft = FMath::Abs(State.Lean) > .02 ? FMath::Sign(State.Lean) : (State.SupportFoot == 0 ? 1.0 : -1.0);
	const FVector SimLeft = BodyFromSim(-State.Heading.Y, State.Heading.X);
	FallSide = SimLeft.X != 0.0 ? FMath::Sign(SimLeft.X) * TowardLeft : -TowardLeft;
}

void AIceSkater::FollowSpin(float Dt, bool bUpright, bool bAir)
{
	if (bUpright)
	{
		SpinRate = FMath::Abs(State.YawRate);
		if (State.YawRate != 0.0)
		{
			SpinSign = FMath::Sign(State.YawRate);
		}
		SpinFoot = State.SupportFoot;
		bWasSpinning = true;
	}
	else if (bWasSpinning)
	{
		bWasSpinning = false;
		if (!bAir && !State.bFallen)
		{
			SpinExitLeft = SpinExit;
			// The harder she was spinning, the bigger the finish.
			SpinExitPower = FMath::Clamp(SpinRate / 28.0, .45, 1.0);
		}
	}
	if (bAir || State.bFallen)
	{
		SpinExitLeft = 0.0;
	}
	SpinExitLeft = FMath::Max(0.0, SpinExitLeft - Dt);
	double Opened = 1.0;
	if (bUpright)
	{
		Opened = FMath::Clamp((State.SpinInertia - InertiaTucked) / (InertiaOpen - InertiaTucked), 0.0, 1.0);
	}
	// The shoulder travelling forward with the spin leads: the right one anticlockwise.
	const int32 Leading = SpinSign > 0.0 ? 1 : 0;
	ArmOpen[Leading] = FMath::Lerp(ArmOpen[Leading], Opened, Ease(16.0, Dt));
	const double Behind = FMath::Clamp(SpinArmTurn / FMath::Max(SpinRate, .1), .04, .35);
	ArmOpen[1 - Leading] = FMath::Lerp(ArmOpen[1 - Leading], ArmOpen[Leading], 1.0 - FMath::Exp(-Dt / Behind));
}

void AIceSkater::FollowShapes(float Dt, bool bUpright, bool bSit, bool bAir, bool bComingDown)
{
	// skater.gd follow_shapes, line for line. Each shape keeps to the inertia the sim gives it.
	const double Rate = FMath::Abs(State.YawRate);
	const int32 Position = FMath::Clamp(State.SpinPosition, 0, 2);
	const double Scale = SpinInertiaScale[Position] * SpinVariationScale[SpinVariation];
	const double Open = FMath::Clamp((State.SpinInertia / Scale - InertiaTucked) / (InertiaOpen - InertiaTucked), 0.0, 1.0);
	const double Raised = FreeRaise >= SplitRaise ? 1.0 : 0.0;
	const double Expression = FMath::Clamp(ArmStyle, 0.0, 1.0);
	double Lay = 0.0, Catching = 0.0, Biel = 0.0;
	if (bUpright)
	{
		const double Fast = Smooth(3.0, 7.0, Rate);
		const double Attitude = SpinVariation == 1 ? 1.0 : 0.0;
		Lay = FMath::Max(Smooth(.45, .85, Open) * Expression, Attitude) * Fast;
		// Only a leg the sim has raised and bent (its attitude) is held.
		Catching = Lay * Attitude;
		const double Pulled = 1.0 - Smooth(.2, .45, Open);
		if (Catching > .5 || (BiellmannW > .5 && Pulled > .5))
		{
			CatchHeld = 1.0;
		}
		else
		{
			CatchHeld = FMath::Max(0.0, CatchHeld - Dt / CatchMemory);
		}
		Biel = FMath::Max(Pulled * CatchHeld, Raised);
		Lay *= 1.0 - Biel;
		Catching *= 1.0 - Biel;
	}
	else
	{
		CatchHeld = 0.0;
	}
	double Cannon = 0.0, Pancake = 0.0, Broken = 0.0;
	if (bSit)
	{
		const double Depth = FMath::Clamp((State.Knee - SpinSitKnee) / (1.0 - SpinSitKnee), 0.0, 1.0);
		const double Compact = 1.0 - Smooth(.15, .5, Open);
		Cannon = Compact * Smooth(.35, .75, Depth);
		Pancake = Compact - Cannon;
		Broken = Smooth(.55, .9, Open);
	}
	double Cross = 0.0, Tano = 0.0, Rippon = 0.0;
	if (bAir)
	{
		// The jump's inertia settles where the carriage holds it; a pull-in under way is not a pose.
		const double Inertia = State.JumpInertia;
		const int32 Tick = State.Tick;
		if (AirTickLast < 0)
		{
			AirSettled = 0.0;
		}
		else if (Tick > AirTickLast)
		{
			const double Moving = FMath::Abs(Inertia - AirInertiaLast) / (double(Tick - AirTickLast) / 120.0);
			AirSettled = Moving < AirSettledRate ? 1.0 : 0.0;
		}
		if (Tick != AirTickLast)
		{
			AirInertiaLast = Inertia;
			AirTickLast = Tick;
		}
		const double OpenJ = FMath::Clamp((Inertia - InertiaTucked) / (InertiaOpen - InertiaTucked), 0.0, 1.0);
		const double Overhead = AirSettled * Smooth(.06, .2, OpenJ) * (bComingDown ? 0.0 : 1.0);
		// game/armfocus.ts styles: Function 0 tucks, Shared 0.5 a Tano, Expression 1 a Rippon.
		Tano = Overhead * Smooth(.25, .45, Expression);
		Rippon = Tano * Smooth(.85, 1.0, Expression);
		Tano -= Rippon;
		Cross = bComingDown ? 0.0 : 1.0;
	}
	else
	{
		AirTickLast = -1;
	}
	const double Blend = Ease(ShapeRate, Dt);
	LaybackW = FMath::Lerp(LaybackW, Lay, Blend);
	CatchW = FMath::Lerp(CatchW, Catching, Blend);
	BiellmannW = FMath::Lerp(BiellmannW, Biel, Blend);
	CannonballW = FMath::Lerp(CannonballW, Cannon, Blend);
	PancakeW = FMath::Lerp(PancakeW, Pancake, Blend);
	BrokenW = FMath::Lerp(BrokenW, Broken, Blend);
	const double BlendAir = Ease(ShapeRate * 2.0, Dt);
	CrossW = FMath::Lerp(CrossW, Cross, BlendAir);
	TanoW = FMath::Lerp(TanoW, Tano, BlendAir);
	RipponW = FMath::Lerp(RipponW, Rippon, BlendAir);
}

double AIceSkater::CheckoutProgress() const
{
	return 1.0 - LandingExitLeft / LandingExit;
}

double AIceSkater::CheckoutAmount() const
{
	if (LandingExitLeft <= 0.0)
	{
		return 0.0;
	}
	const double At = CheckoutProgress();
	return Smooth(0.0, .14, At) * (1.0 - Smooth(.68, 1.0, At));
}

void AIceSkater::FollowLanding(float Dt, bool bAir, bool bSpinning)
{
	if (State.Landed.bValid && !bAir)
	{
		const int32 Tick = State.Landed.Tick;
		if (Tick >= 0 && Tick != CheckoutLandedTick)
		{
			CheckoutLandedTick = Tick;
			if (!State.bFallen && !State.Landed.bFall && !State.Landed.bStepOut)
			{
				const int32 Revs = State.Landed.Revolutions;
				const double Qual = FMath::Clamp(State.Landed.LandingQuality, .35, 1.0);
				const bool bTwoFoot = State.Landed.bTwoFoot;
				LandingFoot = State.SupportFoot;
				LandingSign = State.Landed.Direction >= 0.0 ? 1.0 : -1.0;
				LandingExitPower = FMath::Clamp((.55 + .15 * double(FMath::Min(Revs, 3))) * Qual * (bTwoFoot ? .55 : 1.0), .40, 1.0);
				LandingExitLeft = LandingExit;
			}
		}
	}
	if (bAir || bSpinning || State.bFallen || bPoseLow)
	{
		LandingExitLeft = 0.0;
	}
	LandingExitLeft = FMath::Max(0.0, LandingExitLeft - Dt);
}

void AIceSkater::Pose(float Dt)
{
	// game/choreo.ts: where each plan is now, and how much of it shows.
	BaseAt += Dt;
	TopAt += Dt;
	if (bPreviewFall && TopAt >= TopPlan.Dur)
	{
		bPreviewFall = false;
		State.bFallen = false;
	}
	const FIceKey BaseKey = BasePlan.bValid ? BasePlan.Sample(BaseAt) : FIceKey();
	const FIceKey TopKey = TopPlan.bValid ? TopPlan.Sample(TopAt) : FIceKey();
	const double BaseW = BasePlan.bValid ? BasePlan.Blend(BaseAt) * BasePlan.Weight : 0.0;
	const double TopW = TopPlan.bValid ? TopPlan.Blend(TopAt) * TopPlan.Weight : 0.0;
	const FIceState& S = State;
	// skater.gd: drive cloth & chiffon flutter smoothly from linear speed and spin rate (0.08 idle).
	const float ClothMotion = bEffects
		? float(FMath::Clamp(S.Vel.Size() * .12 + FMath::Abs(S.YawRate) * .08, 0.0, 1.0))
		: .08f;
	for (UMaterialInstanceDynamic* Cloth : ClothMaterials)
	{
		if (Cloth)
		{
			Cloth->SetScalarParameterValue(TEXT("Motion"), ClothMotion);
		}
	}
	const bool bAir = S.JumpPhase == IceJumpPhase::Air;
	// The last moment of a flight opens up for the ice: arms, free leg, landing foot.
	const bool bComingDown = bAir && S.JumpVz < 0.0 && S.JumpZ < -S.JumpVz * .14;

	// Frames arrive unevenly from the bridge. Carry the body on the sim's own
	// velocity between them and only ease out what that leaves.
	const FVector Velocity = IceSimSpace::Direction(S.Vel.X, S.Vel.Y) * IceSimSpace::CmPerM;
	const double Rise = bAir ? S.JumpVz : 0.0;
	const FVector Truth = IceSimSpace::Point(S.Pos.X, S.Pos.Y, FMath::Max(0.0, S.JumpZ + Rise * FrameAge) + LiftHeight) + Velocity * FrameAge;
	const FVector Position = bInitialized
		? FMath::Lerp(GetActorLocation() + (Velocity + FVector::UpVector * Rise * IceSimSpace::CmPerM) * Dt, Truth, Ease(18.0, Dt))
		: Truth;
	bInitialized = true;
	double Heading = FMath::Atan2(S.Heading.Y, S.Heading.X);
	if (bAir)
	{
		Heading += S.JumpRotation;
	}
	Facing = LerpAngle(Facing + S.YawRate * Dt, Heading + S.YawRate * FrameAge, Ease(24.0, Dt));
	SetActorLocationAndRotation(Position, FRotator(0.0, -FMath::RadiansToDegrees(Facing), 0.0));
	FrameAge = FMath::Min(FrameAge + Dt, .05);
	if (!bHasModel || Rest.Num() == 0)
	{
		return;
	}

	// The blades in the body's own frame, measured from the centre of mass
	// (s.pos): wherever the eased body has got to, they stay on their tracings.
	FVector Contacts[2];
	FVector Base = FVector::ZeroVector;
	double Support = 0.0;
	for (int32 I = 0; I < 2; ++I)
	{
		const FIceBlade& B = S.Blade[I];
		Contacts[I] = BodyFromSim(B.Contact.X - S.Pos.X, B.Contact.Y - S.Pos.Y);
		if (!S.Support.bValid && B.bInContact)
		{
			Base += Contacts[I] * B.Weight;
			Support += B.Weight;
		}
	}
	// The support signal's pressure and shares, the one reading scripts/skater.gd poses from too.
	if (S.Support.bValid)
	{
		Support = S.Support.Share[0] + S.Support.Share[1];
		Base = BodyFromSim(S.Support.Cop.X - S.Pos.X, S.Support.Cop.Y - S.Pos.Y) * Support;
	}

	// Godot's contact shader gets one tread and one load for each blade. Unreal uses one small
	// plane per blade so a loaded edge leaves a tight shadow at its own contact instead of a
	// centered disc between the feet.
	FVector ShadowTreads[2] = {Contacts[0], Contacts[1]};
	FVector ShadowToes[2] = {FVector(0.0, 0.0, -1.0), FVector(0.0, 0.0, -1.0)};
	double ShadowLoads[2] = {0.0, 0.0};
	for (int32 I = 0; I < 2; ++I)
	{
		const FIceBlade& Blade = S.Blade[I];
		const double Share = S.Support.bValid ? S.Support.Share[I] : Blade.Weight;
		const bool bCarries = S.Support.bValid ? Share > 0.0 : Blade.bInContact;
		ShadowLoads[I] = !bAir && !S.bFallen && bCarries ? FMath::Clamp(Share, 0.0, 1.0) : 0.0;
	}
	const auto UpdateContactShadows = [&]()
	{
		if (!bContactShadowDressed)
		{
			bContactShadowDressed = true;
			if (UMaterialInterface* ShadowBase = GeneratedMaterial(TEXT("M_ContactShadow")))
			{
				ContactShadowMat = UMaterialInstanceDynamic::Create(ShadowBase, this);
				ContactShadowRightMat = UMaterialInstanceDynamic::Create(ShadowBase, this);
				ContactShadow->SetMaterial(0, ContactShadowMat);
				ContactShadowRight->SetMaterial(0, ContactShadowRightMat);
			}
		}
		const double HeightM = Position.Z / IceSimSpace::CmPerM;
		const double HeightScale = 1.0 + HeightM * .3;
		UStaticMeshComponent* Shadows[2] = {ContactShadow.Get(), ContactShadowRight.Get()};
		UMaterialInstanceDynamic* Materials[2] = {ContactShadowMat.Get(), ContactShadowRightMat.Get()};
		for (int32 I = 0; I < 2; ++I)
		{
			if (!Shadows[I])
			{
				continue;
			}
			FVector Relative = IceSimSpace::FromBody(ShadowTreads[I]);
			Relative.Z = 2.2 - Position.Z;
			const FVector Horizontal = FVector(ShadowToes[I].X, 0.0, ShadowToes[I].Z).GetSafeNormal();
			const FVector PlaneDirection = IceSimSpace::DirFromBody(Horizontal);
			// BasicShapes/Plane lies in local X/Y; its long local Y side must point down the blade.
			const double PlaneYaw = FMath::RadiansToDegrees(FMath::Atan2(PlaneDirection.Y, PlaneDirection.X)) - 90.0;
			Shadows[I]->SetRelativeLocation(Relative);
			Shadows[I]->SetRelativeRotation(FRotator(0.0, PlaneYaw, 0.0));
			Shadows[I]->SetRelativeScale3D(FVector(.08 * HeightScale, .27 * HeightScale, 1.0));
			Shadows[I]->SetVisibility(ShadowLoads[I] > .001);
			if (Materials[I])
			{
				const double HeightFade = 1.0 - FMath::Clamp(HeightM * .25, 0.0, .8);
				Materials[I]->SetScalarParameterValue(TEXT("Opacity"), float(ShadowLoads[I] * HeightFade));
			}
		}
	};
	UpdateContactShadows();
	const bool bGrounded = Support > 0.0 && !bAir && !S.bFallen;
	TrackFall(Dt);
	const double FallRoll = Smooth(FallRollFrom, FallRollTo, FallClock);
	const bool bSpinning = S.Move == IceMove::Spin;
	const bool bCamel = (bSpinning && S.SpinPosition == 2) || S.Move == IceMove::Spiral;
	const bool bSit = bSpinning && S.SpinPosition == 1;
	const bool bUprightSpin = bSpinning && S.SpinPosition == 0;
	FollowSpin(Dt, bUprightSpin, bAir);
	const double Finish = ExitAmount();
	FollowLanding(Dt, bAir, bSpinning);
	const double Checkout = CheckoutAmount();
	FollowShapes(Dt, bUprightSpin, bSit, bAir, bComingDown);
	// The body hangs along the solver's own pendulum, contact to centre of mass,
	// which already holds its lean and its fore-aft pitch.
	const FVector Com(0.0, S.ComZ, 0.0);
	const FVector BodyAxis = bGrounded ? (Com - Base / Support).GetSafeNormal() : Up;
	const double Knee = S.Knee;
	const FVector SettledHip = Com - BodyAxis * ComAboveHip + FVector(0.0, 0.0, Knee * .035);
	// Figure-skating carriage: bend from the knees and hip crease while lifting the sternum,
	// keeping lateral lean (X/Y) identical to the solver's pendulum.
	const double ChestLift = .065 + Checkout * .055 * LandingExitPower + Finish * .045 * SpinExitPower - Knee * .04;
	const FVector SettledSpine = SettledHip + (BodyAxis + FVector(0.0, 0.0, -Knee * .24)).GetSafeNormal() * HipsLength;
	const FVector SettledNeck = SettledSpine + (BodyAxis + FVector(0.0, 0.0, ChestLift)).GetSafeNormal() * SpineLength;
	const FVector SettledHead = SettledNeck + FVector(0.0, .12, 0.0);
	FVector Hip = SettledHip;
	FVector Spine = SettledSpine;
	FVector Neck = SettledNeck;
	FVector Head = SettledHead;
	if (bCamel)
	{
		Spine = Hip + FVector(BodyAxis.X * .08, .08, -.15);
		Neck = Spine + FVector(BodyAxis.X * .05, .10, -.31);
		Head = Neck + FVector(0.0, .1, -.07);
	}
	else if (bSit)
	{
		Hip.Y = .50;
		Spine = Hip + FVector(0.0, .13, -.12);
		Neck = Spine + FVector(0.0, .29, -.13);
		Head = Neck + FVector(0.0, .12, 0.0);
	}
	// skater.gd's named shapes (FollowShapes) over the basic positions.
	if (LaybackW > .001)
	{
		// Layback: the pelvis near upright (the skirt hangs from it), the back arched above it,
		// the head dropped back; holding the blade (haircutter), the arch goes deeper toward it.
		const double Held = FMath::Clamp(CatchW / FMath::Max(LaybackW, .001), 0.0, 1.0);
		const FVector LHip = SettledHip + FVector(0.0, -.02, -.04);
		const FVector LSpine = LHip + FVector(0.0, 1.0, .10).GetSafeNormal() * HipsLength;
		const FVector LNeck = LSpine + FVector(0.0, .50 - .12 * Held, .86 + .08 * Held).GetSafeNormal() * SpineLength;
		Hip = FMath::Lerp(Hip, LHip, LaybackW);
		Spine = FMath::Lerp(Spine, LSpine, LaybackW);
		Neck = FMath::Lerp(Neck, LNeck, LaybackW);
		Head = FMath::Lerp(Head, LNeck + FVector(0.0, -.12, .20), LaybackW);
	}
	if (BiellmannW > .001)
	{
		// Biellmann: tall over the blade, the chest open and the back a little arched under the raised leg.
		const FVector BHip = SettledHip + FVector(0.0, 0.0, -.03);
		const FVector BSpine = BHip + FVector(0.0, 1.0, -.06).GetSafeNormal() * HipsLength;
		const FVector BNeck = BSpine + FVector(0.0, 1.0, .18).GetSafeNormal() * SpineLength;
		Hip = FMath::Lerp(Hip, BHip, BiellmannW);
		Spine = FMath::Lerp(Spine, BSpine, BiellmannW);
		Neck = FMath::Lerp(Neck, BNeck, BiellmannW);
		Head = FMath::Lerp(Head, BNeck + FVector(0.0, .10, -.04), BiellmannW);
	}
	if (bSit && CannonballW + PancakeW + BrokenW > .001)
	{
		// Cannonball: folded down onto the thighs. Pancake: taller, the free ankle across the skating knee.
		// Broken leg: as tall as a sit, the free leg folded out to the side.
		struct FSitShape { double W; double HipY; FVector Spine; FVector Neck; FVector Head; };
		const FSitShape Shapes[3] = {
			{CannonballW, .45, FVector(0.0, .10, -.15), FVector(0.0, .12, -.29), FVector(0.0, .08, -.08)},
			{PancakeW, .52, FVector(0.0, .15, -.07), FVector(0.0, .31, -.06), FVector(0.0, .12, 0.0)},
			{BrokenW, .50, FVector(0.0, .14, -.09), FVector(0.0, .30, -.09), FVector(0.0, .12, 0.0)},
		};
		for (const FSitShape& Shape : Shapes)
		{
			if (Shape.W <= .001) continue;
			const FVector SHip(Hip.X, Shape.HipY, Hip.Z);
			const FVector SSpine = SHip + Shape.Spine;
			const FVector SNeck = SSpine + Shape.Neck;
			Hip = FMath::Lerp(Hip, SHip, Shape.W);
			Spine = FMath::Lerp(Spine, SSpine, Shape.W);
			Neck = FMath::Lerp(Neck, SNeck, Shape.W);
			Head = FMath::Lerp(Head, SNeck + Shape.Head, Shape.W);
		}
	}
	if (bPoseLow)
	{
		// The closing pose, as skater.gd draws it (2026-11-12, the owner found the old crouch "off putting"):
		// up to a soft knee, the trunk tall with the chest lifted a little, the chin up. Presentation only.
		Hip.Y += .07;
		Spine = Hip + FVector(0.0, 1.0, .10).GetSafeNormal() * HipsLength;
		Neck = Spine + FVector(0.0, 1.0, .06).GetSafeNormal() * SpineLength;
		Head = Neck + FVector(0.0, .12, -.015);
	}
	if (S.bFallen)
	{
		// Down and out onto the hip with the trunk still up, then over onto the forearm.
		Hip = FVector(FallSide * .16, .13 - .02 * FMath::Sin(UE_DOUBLE_PI * FMath::Clamp((FallClock - FallHit) / .2, 0.0, 1.0)), .02);
		Spine = Hip + FMath::Lerp(FVector(-FallSide * .03, .20, -.04), FVector(FallSide * .16, .14, .03), FallRoll);
		Neck = Spine + FMath::Lerp(FVector(-FallSide * .02, .36, -.02), FVector(FallSide * .30, .22, .05), FallRoll);
		Head = Neck + FVector(-FallSide * .02, .10, -.03);
		if (TopW > 0.0 && TopKey.Fall.bHas)
		{
			// The way down the physics chose (game/choreo.ts), x toward the side she falls on.
			const FVector Mirror(FallSide, 1.0, 1.0);
			Hip = FMath::Lerp(Hip, TopKey.Fall.Hip * Mirror, TopW);
			Spine = FMath::Lerp(Spine, TopKey.Fall.Spine * Mirror, TopW);
			Neck = FMath::Lerp(Neck, TopKey.Fall.Neck * Mirror, TopW);
			Head = FMath::Lerp(Head, TopKey.Fall.Head * Mirror, TopW);
		}
	}
	// Authored poses ease in as offsets, so a settled skater is the sim exactly.
	const double EasePose = Ease(PoseRate, Dt);
	TrunkOffsets[0] = FMath::Lerp(TrunkOffsets[0], Hip - SettledHip, EasePose);
	TrunkOffsets[1] = FMath::Lerp(TrunkOffsets[1], Spine - SettledSpine, EasePose);
	TrunkOffsets[2] = FMath::Lerp(TrunkOffsets[2], Neck - SettledNeck, EasePose);
	TrunkOffsets[3] = FMath::Lerp(TrunkOffsets[3], Head - SettledHead, EasePose);
	Hip = SettledHip + TrunkOffsets[0];
	Spine = SettledSpine + TrunkOffsets[1];
	Neck = SettledNeck + TrunkOffsets[2];
	Head = SettledHead + TrunkOffsets[3];
	// game/choreo.ts: the plans' bend of the trunk (a bow, an absorb, an arch), and their shoulder
	// twist, head turn and chin, toward side A where a side applies. Zero with no plan.
	double PlanTwist = 0.0, PlanTurn = 0.0, PlanChin = 0.0;
	{
		double Pitch = 0.0, Roll = 0.0;
		auto AddTrunk = [&](const FIcePlan& Plan, const FIceKey& Key, double W)
		{
			if (W <= 0.0 || !Key.Trunk.bHas)
			{
				return;
			}
			const double A = SideA(Plan) == 1 ? 1.0 : -1.0;
			Pitch = FMath::Lerp(Pitch, Key.Trunk.Pitch, W);
			Roll = FMath::Lerp(Roll, -A * Key.Trunk.Roll, W);
			PlanTwist = FMath::Lerp(PlanTwist, -A * Key.Trunk.Twist, W);
			PlanTurn = FMath::Lerp(PlanTurn, -A * Key.Trunk.Turn, W);
			PlanChin = FMath::Lerp(PlanChin, Key.Trunk.Chin, W);
		};
		AddTrunk(BasePlan, BaseKey, BaseW);
		AddTrunk(TopPlan, TopKey, TopW);
		if (!S.bFallen && (Pitch != 0.0 || Roll != 0.0))
		{
			// A forward bend turns up toward -z about x; a roll toward +x is negative about z.
			const FQuat Bend = FQuat(FVector(1.0, 0.0, 0.0), -Pitch) * FQuat(FVector(0.0, 0.0, 1.0), Roll);
			Spine = Hip + Bend.RotateVector(Spine - Hip);
			Neck = Hip + Bend.RotateVector(Neck - Hip);
			Head = Hip + Bend.RotateVector(Head - Hip);
		}
	}
	// Breath: the chest and shoulders rise and fall, quicker and deeper as the sim's wind and legs run
	// out (late in a program you can see it). Presentation of the stamina the solver keeps.
	if (!S.bFallen && !bAir)
	{
		const double Spent = 1.0 - FMath::Clamp(FMath::Min(S.Wind, S.Legs), 0.0, 1.0);
		ChestClock = FMath::Fmod(ChestClock + Dt * (1.6 + 3.4 * Spent), UE_DOUBLE_TWO_PI);
		const double Lift = FMath::Sin(ChestClock) * (.006 + .03 * Spent);
		Neck += FVector(0.0, Lift, Lift * .3);
		Head += FVector(0.0, Lift, Lift * .3);
	}
	// The trunk's bones keep their lengths through every authored shape.
	Spine = Hip + (Spine - Hip).GetSafeNormal() * HipsLength;
	Neck = Spine + (Neck - Spine).GetSafeNormal() * SpineLength;
	AimBone(TEXT("Hips"), Hip, Spine);

	const double EaseArm = Ease(ArmRate, Dt);
	const double EaseFoot = Ease(FootRate, Dt);
	const double EasePrep = Ease(PrepRate, Dt);
	// How hard the arms are working, from what the sim is asking of the body.
	const double YawRateNow = S.YawRate;
	const double SpeedNow = S.Vel.Size();
	const double Stroking = FMath::Sin(FMath::Clamp(S.StrokeTime * 2.8, 0.0, 1.0) * UE_DOUBLE_PI);
	const double Carrying = S.ArmsL;
	const double Asked = FMath::Max(FMath::Max(FMath::Abs(YawRateNow) / 3.5, Stroking * .8), FMath::Max(FMath::Abs(S.IntAccel) * .25, FMath::Abs(Carrying) * .12));
	ArmEnergy = FMath::Lerp(ArmEnergy, FMath::Clamp(Asked + ArmStyle * .12, 0.0, 1.0), Ease(4.0, Dt));
	BreathClock += Dt * (1.35 + SpeedNow * .09) * FMath::Lerp(SwayRateFunction, SwayRateExpression, ArmStyle);
	const double CarveSignal = bGrounded && !bSpinning ? FMath::Clamp(YawRateNow * .55 + S.Lean * 1.4, -1.0, 1.0) : 0.0;
	EdgeFlow = FMath::Lerp(EdgeFlow, CarveSignal, Ease(3.2, Dt));
	// The hands have weight: a body that turns leaves them behind, and they swing back.
	const double YawPull = FMath::Clamp((YawRateNow - ArmLastYaw) / FMath::Max(double(Dt), .001), -60.0, 60.0);
	ArmLastYaw = YawRateNow;
	ArmLagRate += (-ArmLagStiffness * (ArmLag - FMath::Clamp(Carrying * .04, -.5, .5)) - ArmLagDamping * ArmLagRate - YawPull * .9) * Dt;
	ArmLag = FMath::Clamp(ArmLag + ArmLagRate * Dt, -.6, .6);
	const double Curve = bGrounded ? FMath::Clamp(YawRateNow * .14, -.4, .4) : 0.0;
	// Subtle stroke counter-twist and breathing poise in the upper torso, not a runner's sway.
	const double PushTwist = (S.StrokeFoot == 0 ? 1.0 : -1.0) * Stroking * .06;
	const double TrunkSwing = bGrounded && !bSpinning ? PushTwist + FMath::Sin(BreathClock) * .025 * ArmStyle : 0.0;
	// The shoulders hold square across the line of travel, whichever way the hips have turned.
	double OverTheHips = 0.0;
	if (bGrounded && !bSpinning && SpeedNow > 1.0)
	{
		const double OffLine = WrapF(FMath::Atan2(Cross2(S.Heading, S.Vel), FVector2D::DotProduct(S.Heading, S.Vel)), -UE_DOUBLE_PI / 2.0, UE_DOUBLE_PI / 2.0);
		OverTheHips = OffLine * Smooth(0.0, .5, UE_DOUBLE_PI / 2.0 - FMath::Abs(OffLine));
	}
	UpperTurn = FMath::Lerp(UpperTurn, S.Twist + Curve + TrunkSwing + FMath::Clamp(OverTheHips, -ShoulderHold, ShoulderHold), EaseArm);
	// The shoulders as drawn: the physics' turn and the plan's twist (zero with no plan).
	const double Shoulders = UpperTurn + PlanTwist;
	// Forward, the eyes go where the ice is going; backward, down along the blade's own line.
	double Looking = 0.0;
	double EyesDown = 0.0;
	const FIceBlade& SkatingBlade = S.Blade[FMath::Clamp(S.SupportFoot, 0, 1)];
	if (bGrounded && !bSpinning && SkatingBlade.LongSpeed < -.8)
	{
		const FVector2D Along = SkatingBlade.Tangent;
		Looking = FMath::Clamp(FMath::Atan2(Cross2(S.Heading, Along), FVector2D::DotProduct(S.Heading, Along)), -1.25, 1.25) - Shoulders;
		EyesDown = 1.0;
	}
	else if (SpeedNow > .8 && !bAir)
	{
		Looking = FMath::Clamp(FMath::Atan2(Cross2(S.Heading, S.Vel), FVector2D::DotProduct(S.Heading, S.Vel)), -1.25, 1.25) - Shoulders;
	}
	HeadTurn = FMath::Lerp(HeadTurn, Looking, Ease(5.0, Dt));
	HeadDown = FMath::Lerp(HeadDown, EyesDown, Ease(4.0, Dt));
	const double TiltTarget = bGrounded && !bSpinning ? EdgeFlow * .024 * ArmStyle * (1.0 - HeadDown) : 0.0;
	HeadTilt = FMath::Lerp(HeadTilt, TiltTarget, Ease(4.0, Dt));
	const double ChinLift = bGrounded && !bSpinning ? (.012 * ArmStyle + .016 * Checkout * LandingExitPower) * (1.0 - HeadDown) : 0.0;
	UpdateFace(Dt, Looking, EyesDown, bAir);
	AimBone(TEXT("Spine"), Spine, Neck, Shoulders);
	// The chin lifts the head's aim back (+z); a plan's turn adds to where she looks.
	AimBone(TEXT("Head"), Neck, Head + FVector(0.0, .17, 0.0) + RotY(FVector(HeadTilt, 0.0, -GazeDown * HeadDown + ChinLift + PlanChin * .17), HeadTurn + PlanTurn + Shoulders), HeadTurn + PlanTurn);
	const FQuat TrunkTilt = FQuat::FindBetweenNormals(Up, BodyAxis);
	// The trunk leans with the edge; the shoulders stay nearer level than it does.
	const FQuat ShoulderTilt = FQuat::FindBetweenNormals(Up, FMath::Lerp(BodyAxis, Up, ShouldersLevel).GetSafeNormal());
	Backing = FMath::Lerp(Backing, bGrounded && !bSpinning && SkatingBlade.LongSpeed < -.8 ? 1.0 : 0.0, Ease(5.0, Dt));
	const double SpeedFlow = Smooth(1.0, 5.2, SpeedNow);
	const double EdgeDepth = FMath::Clamp(FMath::Abs(S.Lean) * 2.2, 0.0, 1.0);
	const double GlideLine = FMath::Clamp(SpeedFlow * .65 + EdgeDepth * .45, 0.0, 1.0);
	const double Extension = FMath::Clamp(S.StrokeTime * 2.5, 0.0, 1.0);
	const double ExtReach = FMath::Max(Extension, GlideLine * .85);

	TArray<FVector> Legs;
	FVector SprayAnkles[2] = {FVector::ZeroVector, FVector::ZeroVector};
	for (int32 I = 0; I < 2; ++I)
	{
		const FString Suffix = I == 0 ? TEXT("L") : TEXT("R");
		const double Side = I == 0 ? -1.0 : 1.0;
		const FIceBlade& Blade = S.Blade[I];
		const double Share = S.Support.bValid ? S.Support.Share[I] : Blade.Weight;
		const bool bCarries = S.Support.bValid ? Share > 0.0 : Blade.bInContact;
		const bool bOnIce = bCarries && !bAir && !S.bFallen && !(Finish > .01 && I != SpinFoot);
		// The loaded hip rides higher than the unloaded one.
		FVector H = Hip + TrunkTilt.RotateVector(FVector(Side * HipHalfWidth, bGrounded ? (Share - .5) * .05 : 0.0, 0.0));
		const bool bUnder = S.bFallen && Side == FallSide;
		if (S.bFallen)
		{
			H.Y += bUnder ? -.035 : .05;
		}
		FVector Free(Side * .04, .25, I == 0 ? .04 : -.03);
		if (!bAir || bComingDown)
		{
			// Trailing behind the skating foot and clear of it, lengthening smoothly with speed and edge depth.
			Free = FVector(Side * (.11 + Extension * .16 + GlideLine * .05), .21 + ExtReach * .10, .38 + ExtReach * .17);
			if (bGrounded)
			{
				Free.X += Base.X / Support;
			}
			if (bCamel)
			{
				Free = FVector(Side * .08, .94, .68);
			}
			else if (bSit)
			{
				Free = FVector(Side * .1, .20, -.60);
			}
			// Preparation (game/footprep.ts): drawn in beside the skating foot before it takes the
			// load, extended behind on a long glide, crossed in front (or across with crossPlaceMode)
			// on a crossover, held in through a turn. Presentation only; the sim's own free-leg
			// swing still turns it about the hip below.
			else
			{
				double PrepWeight = 0.0;
				if (bGrounded && S.FootPrep[I].bValid)
				{
					const FIceFootPrep& Prep = S.FootPrep[I];
					PrepWeight = FMath::Clamp(Prep.Weight, 0.0, 1.0);
					if (PrepWeight > 0.0)
					{
						const FVector At = BodyFromSim(Prep.At.X, Prep.At.Y);
						const FVector Target = At + FVector(0.0, Prep.Lift + AnkleHeight, 0.0);
						PrepFeet[I] = PrepAmount[I] < .001 ? Target : FMath::Lerp(PrepFeet[I], Target, EasePrep);
					}
				}
				PrepAmount[I] = FMath::Lerp(PrepAmount[I], PrepWeight, EasePrep);
				if (PrepAmount[I] > .001)
				{
					Free = FMath::Lerp(Free, PrepFeet[I], PrepAmount[I]);
				}
			}
			Free = H + RotY(Free - H, S.FreeSwing);
		}
		if (bUnder)
		{
			// The outer thigh on the ice, the knee out to that side and the foot trailing.
			Free = FVector(FallSide * .42, .08, .30);
		}
		else if (S.bFallen)
		{
			// The other knee up and that foot flat ahead of her, ready to get up from.
			Free = FVector(-FallSide * .10, AnkleHeight, -.50);
		}
		if (S.bFallen && TopW > 0.0 && TopKey.Fall.bHas)
		{
			const FVector Mirror(FallSide, 1.0, 1.0);
			Free = FMath::Lerp(Free, (bUnder ? TopKey.Fall.Under : TopKey.Fall.Other) * Mirror, TopW);
		}
		else if (!S.bFallen && I != S.SupportFoot)
		{
			// game/choreo.ts: the free leg's line, a landing's extension, an arabesque, a curtsey.
			auto LegTo = [&](const FIceKey& Key, double W)
			{
				if (W > 0.0 && Key.bHasLeg)
				{
					// Within the leg's own length: a line authored past reach straightens the knee
					// without placing the boot beyond the shin (measured: 0.91 m asked of a 0.77 m leg).
					const FVector Line(Side * Key.Leg.X + (bGrounded ? Base.X / Support : 0.0), Key.Leg.Y, Key.Leg.Z);
					Free = FMath::Lerp(Free, H + (Line - H).GetClampedToMaxSize(Thigh + Shin - .01), W);
				}
			};
			LegTo(BaseKey, BaseW);
			LegTo(TopKey, TopW);
		}
		// Spinning, the free foot draws in to cross the skating knee as the arms do.
		if (bUprightSpin)
		{
			Free = FMath::Lerp(Free, FVector(-Side * .02, .36, -.09), 1.0 - (ArmOpen[0] + ArmOpen[1]) * .5);
		}
		// skater.gd's named shapes. A finish lets go of the upright ones at once: its own order governs the exit.
		const bool bShaping = (bSpinning || Finish > 0.0) && I != SpinFoot;
		const double Kept = 1.0 - Finish;
		if (bShaping)
		{
			// Layback: hooked behind at hip height. Catch-foot: the blade lifted toward the head.
			// Biellmann: overhead behind it. Cannonball: straight ahead. Pancake: across the skating
			// knee. Broken leg: folded out to the side, the shin back.
			Free = FMath::Lerp(Free, FVector(Side * .36, .76, .30), LaybackW * Kept);
			Free = FMath::Lerp(Free, FVector(Side * .10, 1.25, .36), CatchW * Kept);
			Free = FMath::Lerp(Free, FVector(Side * .03, 1.60, .30), BiellmannW * Kept);
			Free = FMath::Lerp(Free, FVector(Side * .05, .24, -.66), CannonballW);
			Free = FMath::Lerp(Free, FVector(-Side * .06, .64, -.36), PancakeW);
			Free = FMath::Lerp(Free, FVector(Side * .34, .30, .16), BrokenW);
		}
		if (bAir && !bComingDown && CrossW > .001)
		{
			// Flight: the ankles cross, the free foot over in front of the landing one.
			const bool bLandingLeg = I == S.SupportFoot;
			Free = FMath::Lerp(Free, bLandingLeg ? FVector(Side * .015, .22, .02) : FVector(-Side * .05, .26, -.05), CrossW);
		}
		// Clean jump landing check-out: sweep the free leg long and proud behind the landing hip.
		if (Checkout > 0.0 && I != LandingFoot && !bOnIce)
		{
			const FVector CheckLine(Side * .14 + (bGrounded ? Base.X / Support : 0.0), .34 + .11 * LandingExitPower, .62);
			const double CheckSweep = -LandingSign * .22 * (1.0 - Smooth(0.0, .45, CheckoutProgress()));
			Free = FMath::Lerp(Free, H + RotY(CheckLine - H, CheckSweep), Checkout);
		}
		// The finish: the free leg sweeps round behind her and extends, trailing the spin.
		if (Finish > 0.0 && I != SpinFoot)
		{
			const FVector LongLine(Side * .12 + (bGrounded ? Base.X / Support : 0.0), .32 + .16 * SpinExitPower, .68);
			const double Sweep = -SpinSign * .9 * (1.0 - Smooth(0.0, .35, ExitProgress()));
			Free = FMath::Lerp(Free, H + RotY(LongLine - H, Sweep), Finish);
		}
		const double FootOmega = (bAir || S.bFallen || bSpinning) ? 17.0 : 10.5;
		SpringStep(FreeFeet[I], FreeVel[I], Free, FootOmega, Dt);
		// Coming down, the landing foot reaches for the ice ahead of the touchdown.
		const bool bReaching = bComingDown && I == S.SupportFoot;
		const bool bWasOnIce = bBladeWasOnIce[I];
		bBladeWasOnIce[I] = bOnIce;
		FootOnIce[I] = FMath::Lerp(FootOnIce[I], bOnIce || bReaching ? 1.0 : 0.0, EaseFoot);
		if (FootOnIce[I] > .995)
		{
			FootOnIce[I] = 1.0;
		}
		// The blade's top leans toward perpLeft(tangent) by its tilt, and the
		// ankle stands on that line, so a deep edge rolls the whole boot over.
		const FVector Toe = BodyFromSim(Blade.Tangent.X, Blade.Tangent.Y);
		const FVector BladeLeft = FVector::CrossProduct(Up, Toe).GetSafeNormal();
		const FVector BladeUp = Up * FMath::Cos(Blade.Tilt) + BladeLeft * FMath::Sin(Blade.Tilt);
		// The solver moves a contact in one step when the support changes; the boot carries it.
		// Only for a blade already on the ice: a blade touching down from the air lands at its
		// new contact rather than sliding from its old unloaded one.
		if (bWasOnIce && LastContacts.Num() == 2 && FVector::Dist(Contacts[I], LastContacts[I]) > .02)
		{
			ContactSlide[I] += LastContacts[I] - Contacts[I];
		}
		ContactSlide[I] = FMath::Lerp(ContactSlide[I], FVector::ZeroVector, EaseFoot);
		const FVector Planted = Contacts[I] + ContactSlide[I] + BladeUp * AnkleHeight;
		const double Planting = Smooth(0.0, 1.0, FootOnIce[I]);
		const FVector Ankle = FMath::Lerp(FreeFeet[I], Planted, Planting);
		// A free foot turns out from the hip and points down the line on both forward and backward glides.
		const double TurnoutFwd = FMath::Lerp(.82, 1.15, FMath::Max(Checkout, FMath::Max(Finish, ExtReach * .7)));
		const FVector PointedFwd = FVector(Side * FMath::Sin(TurnoutFwd), -.44, -FMath::Cos(TurnoutFwd)).GetSafeNormal();
		const FVector PointedBack = FVector(Side * FMath::Sin(FreeToeTurnout), -.42, -FMath::Cos(FreeToeTurnout)).GetSafeNormal();
		FVector LooseToe = FMath::Lerp(FMath::Lerp(PointedFwd, PointedBack, Backing), Toe, Planting).GetSafeNormal();
		FVector LooseUp = FMath::Lerp(Up, BladeUp, Planting);
		if (!S.bFallen && I != S.SupportFoot)
		{
			// A plan's extended leg points its toe, turned out.
			const double Pointing = FMath::Max(BaseKey.bHasLeg ? BaseKey.Point * BaseW : 0.0, TopKey.bHasLeg ? TopKey.Point * TopW : 0.0);
			const FVector Pointed = FMath::Lerp(PointedFwd, PointedBack, Backing).GetSafeNormal();
			LooseToe = FMath::Lerp(LooseToe, Pointed, Pointing * (1.0 - Planting)).GetSafeNormal();
		}
		const FVector SkatingPole = FMath::Lerp(FVector(0.0, 0.0, -1.0), Toe, .5);
		FVector FreePole = FVector(Side * .42, .06, -.90).GetSafeNormal();
		if (bCamel)
		{
			FreePole = FVector(Side * .35, -.35, -.85).GetSafeNormal();
		}
		else if (bSit)
		{
			FreePole = FVector(Side * .18, .45, -.88).GetSafeNormal();
		}
		else if (bUprightSpin)
		{
			FreePole = FVector(Side * .22, 0.0, -.97).GetSafeNormal();
		}
		if (bShaping)
		{
			// Where each shape's free knee points.
			FreePole = FMath::Lerp(FreePole, FVector(Side * .8, -.3, .5).GetSafeNormal(), LaybackW * Kept);
			FreePole = FMath::Lerp(FreePole, FVector(Side * .5, -.7, .5).GetSafeNormal(), CatchW * Kept);
			FreePole = FMath::Lerp(FreePole, FVector(Side * .2, 0.0, 1.0).GetSafeNormal(), BiellmannW * Kept);
			FreePole = FMath::Lerp(FreePole, FVector(Side * .1, .95, -.3).GetSafeNormal(), CannonballW);
			FreePole = FMath::Lerp(FreePole, FVector(Side * .95, .2, -.2).GetSafeNormal(), PancakeW);
			FreePole = FMath::Lerp(FreePole, FVector(Side * .45, .1, -.88).GetSafeNormal(), BrokenW).GetSafeNormal();
		}
		FVector Pole = FMath::Lerp(FreePole, SkatingPole, Planting);
		if (bUnder)
		{
			Pole = FVector(FallSide, .1, -.6);
		}
		else if (S.bFallen)
		{
			Pole = FVector(-FallSide * .1, 1.0, -.4);
		}
		const FVector KneeAt = PlantLeg(Suffix, H, Ankle, Pole);
		Legs.Append({H, KneeAt, Ankle});
		if (bUnder)
		{
			// The boot lies on its side, its top along the shin.
			LooseToe = FVector(FallSide * .8, 0.0, -.5).GetSafeNormal();
			LooseUp = (KneeAt - Ankle).GetSafeNormal();
		}
		else if (S.bFallen)
		{
			LooseToe = FVector(-FallSide * .25, 0.0, -1.0).GetSafeNormal();
			LooseUp = Up;
		}
		AimFoot(FName(TEXT("Foot") + Suffix), Ankle, LooseToe, LooseUp);
		const double ShadowLoad = bOnIce ? FMath::Clamp(Share, 0.0, 1.0) : 0.0;
		ShadowTreads[I] = Ankle - LooseUp * AnkleHeight;
		ShadowToes[I] = LooseToe;
		ShadowLoads[I] = ShadowLoad;
		// skater.gd: frost from just under the ankle, thrown back and low, when this edge slips sideways
		// at speed on the ice (the more the blade is loaded, the harder it throws), or on a deep loaded
		// carve (a crisp low fan, harder the faster she goes).
		SprayAnkles[I] = Ankle;
		const FTransform& Here = GetActorTransform();
		const bool bSlipSpray = Blade.LatSlipAccel > .24 && FMath::Abs(Blade.LongSpeed) > .9;
		const bool bCarveSpray = !S.bFallen && FMath::Abs(S.Lean) > .26 && FMath::Abs(Blade.LongSpeed) > 2.4 && Blade.NormalLoad > BodyWeight * .35;
		Spray->Feed(I, Here.TransformPosition(IceSimSpace::FromBody(Ankle - FVector(0.0, .08, 0.0))),
			Here.TransformVectorNoScale(IceSimSpace::DirFromBody(FVector(0.0, .28, 1.0))),
			bSlipSpray ? float(1.25 + 1.85 * FMath::Clamp(Blade.NormalLoad / BodyWeight, 0.0, 1.5))
				: float(.9 + .9 * FMath::Clamp(FMath::Abs(Blade.LongSpeed) / 8.0, 0.0, 1.2)),
			bEffects && bOnIce && (bSlipSpray || bCarveSpray));

		const FVector Shoulder = Neck + ShoulderTilt.RotateVector(RotY(FVector(Side * ShoulderRest.X, -ShoulderRest.Y, 0.0), Shoulders));
		double Spread = !bAir ? .45 : FMath::Clamp(S.JumpInertia / 6.0, .12, .45);
		if (bSpinning)
		{
			Spread = .15 + FMath::Clamp(S.SpinInertia / 6.0, 0.0, 1.0) * .34;
		}
		// Figure-skating port de bras: lifted off the ribs with rounded elbows and open
		// hands, staying gracefully below shoulder height rather than dropping to the hips.
		FVector Elbow = FMath::Lerp(FVector(Side * .22, -.17, -.04), FVector(Side * .26, -.11, -.02), ArmStyle);
		FVector Hand = FMath::Lerp(FVector(Side * .37, -.24, -.18), FVector(Side * .45, -.13, -.13), ArmStyle);
		// Asymmetric circle-checking carriage: curving into an edge floats the inside arm
		// forward along the tracing while the outside arm opens wide and back to check.
		const double Lead = FMath::Clamp(S.YawRate * .6, -1.0, 1.0);
		const FVector WideElbow(Side * Spread * .66, -.06, -.02 + Side * Lead * .06);
		const FVector WideHand(Side * Spread * 1.14, -.02, -.10 + Side * Lead * .18);
		const double Catching = FMath::Clamp(FMath::Abs(S.IntAccel) * .05 + FMath::Abs(S.BalanceError) / .25, 0.0, 1.0);
		const double Out = bUprightSpin ? 1.0 : FMath::Max(Finish, Catching * .75);
		const double CarveStyle = FMath::Lerp(.45, 1.0, ArmStyle) * (1.0 - Out) * (1.0 - Checkout);
		const double InsideEdge = -Side * EdgeFlow;
		if (InsideEdge >= 0.0)
		{
			Elbow += FVector(-Side * .04, .03, -.09) * InsideEdge * CarveStyle;
			Hand += FVector(-Side * .11, .055, -.20) * InsideEdge * CarveStyle;
		}
		else
		{
			const double OutsideEdge = -InsideEdge;
			Elbow += FVector(Side * .03, -.015, .08) * OutsideEdge * CarveStyle;
			Hand += FVector(Side * .06, -.025, .17) * OutsideEdge * CarveStyle;
		}
		Elbow = FMath::Lerp(Elbow, WideElbow, Out);
		Hand = FMath::Lerp(Hand, WideHand, Out);
		// Clean jump landing check-out: skating-side arm checks wide and back, free-side
		// arm floats forward along the landing curve.
		if (Checkout > 0.0)
		{
			const double CheckSide = Side * LandingSign;
			const FVector CheckElbow = CheckSide > 0.0 ? FVector(Side * .29, -.05, .06) : FVector(Side * .22, -.04, -.14);
			const FVector CheckHand = CheckSide > 0.0 ? FVector(Side * .51, -.03, .14) : FVector(Side * .33, -.01, -.34);
			const double CheckBlend = Checkout * FMath::Lerp(.65, 1.0, LandingExitPower);
			Elbow = FMath::Lerp(Elbow, CheckElbow, CheckBlend);
			Hand = FMath::Lerp(Hand, CheckHand, CheckBlend);
		}
		// An upright spin's arms follow the sim's own inertia, meeting at the chest as it draws in.
		Elbow = FMath::Lerp(FVector(Side * .17, -.15, -.09), Elbow, ArmOpen[I]);
		Hand = FMath::Lerp(FVector(Side * .015, -.15, -.17), Hand, ArmOpen[I]);
		if (Finish > 0.0)
		{
			const double Leads = Side * SpinSign;
			Hand += FVector(Side * .04, .10 * SpinExitPower, -Leads * .16) * Finish;
			Elbow += FVector(0.0, .05 * SpinExitPower, -Leads * .07) * Finish;
		}
		if (bAir && !bComingDown)
		{
			Elbow = FVector(Side * .13, -.18, -.10);
			Hand = FVector(-Side * .11, -.12, -.19);
		}
		else if (bCamel)
		{
			Elbow = FVector(Side * .23, .03, .08);
			Hand = FVector(Side * .45, .01, .16);
		}
		else if (bSit)
		{
			Elbow = FVector(Side * .10, -.05, -.24);
			Hand = FVector(Side * .08, -.09, -.46);
		}
		if (bSpinning || Finish > 0.0)
		{
			// Layback: open and lifted with the arch.
			Elbow = FMath::Lerp(Elbow, FVector(Side * .22, .10, .08), LaybackW * Kept);
			Hand = FMath::Lerp(Hand, FVector(Side * .34, .30, .16), LaybackW * Kept);
			// Catch-foot: the free side's hand back to the hooked blade, the other arm curved overhead.
			if (I != SpinFoot)
			{
				Elbow = FMath::Lerp(Elbow, FVector(Side * .16, .02, .20), CatchW * Kept);
				Hand = FMath::Lerp(Hand, FVector(Side * .08, 0.0, .46), CatchW * Kept);
			}
			else
			{
				Elbow = FMath::Lerp(Elbow, FVector(Side * .12, .26, .04), CatchW * Kept);
				Hand = FMath::Lerp(Hand, FVector(Side * .02, .48, .10), CatchW * Kept);
			}
			// Biellmann: both hands overhead at the blade behind the head.
			Elbow = FMath::Lerp(Elbow, FVector(Side * .12, .26, .10), BiellmannW * Kept);
			Hand = FMath::Lerp(Hand, FVector(Side * .02, .50, .22), BiellmannW * Kept);
			// Cannonball: hands down to the free shin. Pancake: open over the crossed leg. Broken leg: wide.
			Elbow = FMath::Lerp(Elbow, FVector(Side * .08, -.14, -.22), CannonballW);
			Hand = FMath::Lerp(Hand, FVector(Side * .03, -.32, -.42), CannonballW);
			Elbow = FMath::Lerp(Elbow, FVector(Side * .22, -.02, -.16), PancakeW);
			Hand = FMath::Lerp(Hand, FVector(Side * .40, .02, -.26), PancakeW);
			Elbow = FMath::Lerp(Elbow, FVector(Side * .28, 0.0, -.04), BrokenW);
			Hand = FMath::Lerp(Hand, FVector(Side * .52, .04, -.08), BrokenW);
		}
		if (bAir && !bComingDown && TanoW + RipponW > .001)
		{
			// Tano: the arm across from the landing leg goes overhead. Rippon: both.
			const double UpArm = RipponW + (I != S.SupportFoot ? TanoW : 0.0);
			Elbow = FMath::Lerp(Elbow, FVector(Side * .10, .26, .02), UpArm);
			Hand = FMath::Lerp(Hand, FVector(Side * .01, .50, 0.0), UpArm);
		}
		if (bPoseLow)
		{
			// Fourth en haut: one arm curved overhead, the other open to the side and a little forward.
			Elbow = Side > 0 ? FVector(Side * .16, .24, -.05) : FVector(Side * .26, -.04, -.06);
			Hand = Side > 0 ? FVector(Side * .05, .50, -.09) : FVector(Side * .50, .02, -.14);
		}
		if (bUnder)
		{
			// Out and ready, then taking what is left of the fall on the forearm, after the hip.
			Elbow = FMath::Lerp(FVector(FallSide * .22, -.10, .02), FVector(FallSide * .20, -Shoulder.Y * .5, .12), FallRoll);
			Hand = FMath::Lerp(FVector(FallSide * .40, -.20, .02), FVector(FallSide * .16, .03 - Shoulder.Y, .04), FallRoll);
		}
		else if (S.bFallen)
		{
			// The other hand comes to the raised knee.
			Elbow = FVector(-FallSide * .12, -.16, -.12);
			Hand = FVector(-FallSide * .02, -.28, -.26);
		}
		// Fluid port-de-bras phrasing: slow breathing float with elbow-to-hand ripple,
		// gentle push-and-bloom on strokes, and turn-inertia follow-through instead of jogger pumping.
		const bool bFreeToSwing = !(bSpinning || (bAir && !bComingDown) || bCamel || bSit || bPoseLow || S.bFallen);
		if (bFreeToSwing)
		{
			const double Settle = (1.0 - Finish) * (1.0 - Checkout * .7);
			const double FlowSize = FMath::Lerp(SwayFunction, 1.0, ArmStyle) * Settle;
			const double BreathE = FMath::Sin(BreathClock);
			const double BreathH = FMath::Sin(BreathClock - .75);
			const double PushSide = I == S.StrokeFoot ? 1.0 : -1.0;
			const double StrokeBloom = Stroking * Settle * FMath::Lerp(.5, 1.0, ArmStyle);
			const double ArmLagAmount = ArmLag * FMath::Lerp(.45, .95, ArmStyle) * Settle;
			Elbow += FVector(Side * (.012 * BreathE + .025 * StrokeBloom), .018 * BreathE + .015 * StrokeBloom, PushSide * .045 * StrokeBloom) * FlowSize;
			Elbow = RotY(Elbow, ArmLagAmount * .35);
			FVector HangingForearm = Hand - Elbow;
			HangingForearm += FVector(Side * (.018 * BreathH + .035 * StrokeBloom), .026 * BreathH + .025 * StrokeBloom, PushSide * .075 * StrokeBloom) * FlowSize;
			Hand = Elbow + RotY(HangingForearm, ArmLagAmount);
		}
		// game/choreo.ts: the plans' arms over the pose the physics gave. Balance first: a phrase gives
		// way as the arms catch an edge; a spin's line follows the sim's own inertia; the air is the
		// physics' alone. The wrist lengthens with the position.
		double DroopScale = 1.0;
		{
			auto ArmTo = [&](const FIcePlan& Plan, const FIceKey& Key, double W)
			{
				const FIceArmShape& Shape = I == SideA(Plan) ? Key.ArmA : Key.ArmB;
				if (W <= 0.0 || !Shape.bHas)
				{
					return;
				}
				FVector Reach(Side * Shape.H.X, Shape.H.Y, Shape.H.Z);
				if (Shape.bIce)
				{
					// A hand down: its height is above the ice, the shoulder's own height below it.
					Reach.Y = Shape.H.Y - Shoulder.Y;
				}
				Elbow = FMath::Lerp(Elbow, FVector(Side * Shape.E.X, Shape.E.Y, Shape.E.Z), W);
				Hand = FMath::Lerp(Hand, Reach, W);
				DroopScale = FMath::Lerp(DroopScale, 1.0 - Shape.W, W);
			};
			const bool bFlying = bAir && !bComingDown;
			double WB = BaseW;
			if (BasePlan.Kind == TEXT("phrase")) WB *= 1.0 - .6 * Catching;
			if (BasePlan.Kind == TEXT("spin") && bUprightSpin) WB *= ArmOpen[I];
			// An air position (a Tano, a Rippon) is the one plan the flight takes; it lets go for the ice.
			const bool bAirPlan = BasePlan.Kind == TEXT("air");
			ArmTo(BasePlan, BaseKey, bAirPlan ? (bFlying || bPreviewing ? WB : 0.0) : (bFlying ? 0.0 : WB));
			ArmTo(TopPlan, TopKey, bFlying ? 0.0 : TopW);
		}
		// Critically-damped springs with hierarchical wave lag (hands soften slightly behind elbows),
		// staying crisp on saves, air tucks, falls, and spin finishes so arm-open ordering stays exact.
		double ElbowOmega = 18.0;
		double HandOmega = 18.0;
		if (bFreeToSwing && Finish <= 0.0)
		{
			if (Checkout > 0.0)
			{
				ElbowOmega = 12.0;
				HandOmega = 9.5;
			}
			else
			{
				ElbowOmega = FMath::Lerp(ArmRateFunction, ArmRateExpression, ArmStyle * (1.0 - Catching));
				HandOmega = ElbowOmega * FMath::Lerp(.88, .76, ArmStyle * (1.0 - Catching));
			}
		}
		else if (Finish > 0.0)
		{
			ElbowOmega = 16.0;
			HandOmega = 16.0;
		}
		SpringStep(ArmTargets[I * 2], ArmVel[I * 2], Elbow, ElbowOmega, Dt);
		SpringStep(ArmTargets[I * 2 + 1], ArmVel[I * 2 + 1], Hand, HandOmega, Dt);
		// The arms ride the shoulders round and over with the trunk.
		const FQuat Carried = ShoulderTilt * FQuat(Up, Shoulders);
		const FVector ElbowAt = Shoulder + Carried.RotateVector(ArmTargets[I * 2]).GetSafeNormal() * UpperArm;
		const FVector HandAt = ElbowAt + (Shoulder + Carried.RotateVector(ArmTargets[I * 2 + 1]) - ElbowAt).GetSafeNormal() * Forearm;
		AimBone(FName(TEXT("Arm") + Suffix), Shoulder, ElbowAt);
		AimBone(FName(TEXT("Forearm") + Suffix), ElbowAt, HandAt);
		// The wrist: the hand trails its forearm when moving and droops when not.
		const FVector Along = (HandAt - ElbowAt).GetSafeNormal();
		const FVector HandMoved = (HandAt - HandLast[I]) / FMath::Max(double(Dt), .001);
		HandLast[I] = HandAt;
		const double Droop = FMath::Lerp(WristDroopFunction, WristDroopExpression, ArmStyle) * DroopScale;
		const FVector Bend = LimitLength(Down * Droop - HandMoved * WristDrag * ArmStyle, .7);
		HandAim[I] = FMath::Lerp(HandAim[I], (Along + Bend).GetSafeNormal(), Ease(WristRate, Dt)).GetSafeNormal();
		AimBone(FName(TEXT("Hand") + Suffix), HandAt, HandAt + HandAim[I] * .1);
	}
	{
		// skater.gd sparkle_spray: bright ice glints off the heavier-loaded blade on hard slip or deep carve.
		const FTransform& Here = GetActorTransform();
		const int32 BestI = S.Blade[0].NormalLoad >= S.Blade[1].NormalLoad ? 0 : 1;
		const FIceBlade& MainBlade = S.Blade[BestI];
		const double Spd = FMath::Abs(MainBlade.LongSpeed);
		const bool bHardSlip = MainBlade.LatSlipAccel > .45 && Spd > 1.4;
		const bool bHardCarve = !S.bFallen && FMath::Abs(S.Lean) > .38 && Spd > 4.2 && MainBlade.NormalLoad > BodyWeight * .55;
		Sparkle->Feed(Here.TransformPosition(IceSimSpace::FromBody(SprayAnkles[BestI] - FVector(0.0, .06, 0.0))),
			Here.TransformVectorNoScale(IceSimSpace::DirFromBody(FVector(0.0, .38, 1.0))),
			float(FMath::Clamp(1.5 + Spd * .38 + MainBlade.LatSlipAccel * .65, 1.6, 4.4)),
			bHardSlip ? UIceSparkle::SlipSpreadDegrees : UIceSparkle::CarveSpreadDegrees,
			bEffects && !bAir && MainBlade.bInContact && (bHardSlip || bHardCarve));
		// skater.gd (#180/#184): she breathes on the sim's clock (120 ticks/s, ~4.3 s period) or
		// continuously when wind drops below 0.92, never while airborne or fallen.
		const double WindNow = FMath::Clamp(S.Wind, 0.0, 1.0);
		const bool bExhale = FMath::Sin(double(S.Tick) / 120.0 * 1.45) > .35;
		Breath->Feed(Here.TransformPosition(IceSimSpace::FromBody(Neck + FVector(0.0, .14, -.14))),
			Here.TransformVectorNoScale(IceSimSpace::DirFromBody(FVector(0.0, .22, -1.0))),
			bEffects && !bAir && !S.bFallen && (WindNow < .92 || bExhale));
		// skater.gd trigger_ice_burst: radial snow splash on jump touchdown or fall impact.
		bool bBurstFiredThisTick = false;
		if (S.Landed.bValid && S.Landed.Tick >= 0 && S.Landed.Tick > LastBurstLandedTick)
		{
			LastBurstLandedTick = S.Landed.Tick;
			bBurstFiredThisTick = true;
			const int32 SupportIdx = FMath::Clamp(S.SupportFoot, 0, 1);
			const FVector BurstBody = S.Landed.bFall
				? FVector(Hip.X, .025, Hip.Z)
				: FVector(Contacts[SupportIdx].X, .025, Contacts[SupportIdx].Z);
			const float Impact = float(.7 + FMath::Min(1.3, FMath::Sqrt(FMath::Max(0.0, S.Landed.Height))));
			if (bEffects)
			{
				Spray->Burst(Here.TransformPosition(IceSimSpace::FromBody(BurstBody)), Impact, S.Landed.bFall);
			}
		}
		if (S.bFallen && !bWasFallenBurst && !bBurstFiredThisTick && bEffects)
		{
			Spray->Burst(Here.TransformPosition(IceSimSpace::FromBody(FVector(Hip.X, .025, Hip.Z))), 1.05f, true);
		}
		bWasFallenBurst = S.bFallen;
	}
	UpdateContactShadows();
	LastContacts = {Contacts[0], Contacts[1]};
	ApplyMotion(Dt, Hip, Spine, Legs);
	SwingSkirt(Dt, Hip, Spine, Legs);
}

FVector AIceSkater::BoneHead(FName Name) const
{
	if (!Rest.Contains(Name)) return FVector::ZeroVector;
	return IceSimSpace::ToBody(Body->GetRelativeTransform().TransformPosition(Body->GetBoneLocationByName(Name, EBoneSpaces::ComponentSpace)));
}

FVector AIceSkater::SegDir(const TCHAR* Name, const FVector& Fallback) const
{
	const TSharedPtr<FJsonObject>* Seg = nullptr;
	const TArray<TSharedPtr<FJsonValue>>* V = nullptr;
	if (!MotionPose.IsValid() || !MotionPose->TryGetObjectField(TEXT("seg"), Seg) || !(*Seg)->TryGetArrayField(Name, V) || V->Num() < 3) return Fallback;
	return FVector((*V)[0]->AsNumber(), (*V)[1]->AsNumber(), (*V)[2]->AsNumber()).GetSafeNormal();
}

namespace
{
	/** A right-handed turn of V about a unit axis, in the body frame's own (right-handed) numbers. */
	FVector TurnAbout(const FVector& V, const FVector& Axis, double Angle)
	{
		const double C = FMath::Cos(Angle), S = FMath::Sin(Angle);
		return V * C + FVector::CrossProduct(Axis, V) * S + Axis * FVector::DotProduct(Axis, V) * (1.0 - C);
	}
}

void AIceSkater::ApplyMotion(float Dt, FVector& Hip, FVector& Spine, TArray<FVector>& Legs)
{
	MotionWeight = FMath::Clamp(MotionWeight + (bMotionLive ? 1.0 : -1.0) * Dt * MotionRate, 0.0, 1.0);
	if (MotionWeight <= 0.0 || !MotionPose.IsValid()) return;
	const double W = MotionWeight * MotionWeight * (3.0 - 2.0 * MotionWeight);
	auto Mix = [&](const TCHAR* Bone, const FVector& Target) { return FMath::Lerp(BoneHead(FName(Bone)), Target, W); };
	auto Limb = [&](const FString& Upper, const FString& Lower, const FString& End, const FVector& From, const FVector& D1, double L1, const FVector& D2, double L2, FVector& Tip)
	{
		const FVector Mid = Mix(*Lower, From + D1 * L1);
		Tip = Rest.Contains(FName(*End)) ? Mix(*End, Mid + D2 * L2) : Mid + D2 * L2;
		AimBone(FName(*Upper), From, Mid);
		AimBone(FName(*Lower), Mid, Tip);
		return Mid;
	};
	double PelvisHeight = 0.0;
	if ((MotionLayer == TEXT("full") || MotionLayer == TEXT("body")) && MotionPose->TryGetNumberField(TEXT("pelvis"), PelvisHeight))
	{
		// "body" (a spin's position, a spiral, an Ina Bauer): all but the arms, which are physics there
		// (their reach is the spin's inertia). They keep the sim's shape, carried round with the trunk.
		const bool bBodyOnly = MotionLayer == TEXT("body");
		const FVector SimTrunk = (BoneHead(TEXT("Head")) - BoneHead(TEXT("Spine"))).GetSafeNormal();
		FVector SimUpper[2], SimFore[2];
		for (int32 I = 0; I < 2; ++I)
		{
			const FString Sfx = I == 0 ? TEXT("L") : TEXT("R");
			SimUpper[I] = (BoneHead(FName(TEXT("Forearm") + Sfx)) - BoneHead(FName(TEXT("Arm") + Sfx))).GetSafeNormal();
			SimFore[I] = (BoneHead(FName(TEXT("Hand") + Sfx)) - BoneHead(FName(TEXT("Forearm") + Sfx))).GetSafeNormal();
		}
		FVector PelvisRight(1.0, 0.0, 0.0);
		const TArray<TSharedPtr<FJsonValue>>* R = nullptr;
		if (MotionPose->TryGetArrayField(TEXT("pelvisRight"), R) && R->Num() >= 3) PelvisRight = FVector((*R)[0]->AsNumber(), (*R)[1]->AsNumber(), (*R)[2]->AsNumber()).GetSafeNormal();
		double TwistDeg = 0.0;
		MotionPose->TryGetNumberField(TEXT("twist"), TwistDeg);
		const double Twist = FMath::DegreesToRadians(FMath::Clamp(TwistDeg, -60.0, 60.0)) * W;
		const FVector Pelvis = Mix(TEXT("Hips"), FVector(0.0, PelvisHeight, 0.0));
		const FVector Trunk = SegDir(TEXT("trunk"), FVector(0.0, 1.0, 0.0));
		// The turn that takes the sim's trunk onto the clip's, about their common normal.
		const FVector CarryAxis = FVector::CrossProduct(SimTrunk, Trunk);
		const double CarryAngle = FMath::Atan2(CarryAxis.Size(), FVector::DotProduct(SimTrunk, Trunk));
		auto Carry = [&](const FVector& V) { return CarryAxis.SizeSquared() > 1e-12 ? TurnAbout(V, CarryAxis.GetSafeNormal(), CarryAngle) : V; };
		const FVector SpineAt = Pelvis + Trunk * HipsLength;
		const FVector Neck = SpineAt + Trunk * SpineLength;
		AimBone(TEXT("Hips"), Pelvis, SpineAt);
		// A positive library twist takes her right shoulder back: clockwise from above, AimBone's negative.
		AimBone(TEXT("Spine"), SpineAt, Neck, -Twist);
		AimBone(TEXT("Head"), Neck, Neck + SegDir(TEXT("head"), Trunk) * .22);
		const FVector Across = TurnAbout((PelvisRight - Trunk * FVector::DotProduct(PelvisRight, Trunk)).GetSafeNormal(), Trunk, -Twist);
		Legs.Reset();
		for (int32 I = 0; I < 2; ++I)
		{
			const FString Sfx = I == 0 ? TEXT("L") : TEXT("R");
			const double Side = I == 0 ? -1.0 : 1.0;
			FVector Ankle, Wrist;
			const FVector HipJoint = Pelvis + PelvisRight * HipHalfWidth * Side;
			const FVector Knee = Limb(TEXT("Thigh") + Sfx, TEXT("Shin") + Sfx, TEXT("Foot") + Sfx, HipJoint,
				SegDir(*(TEXT("thigh") + Sfx), FVector(0, -1, 0)), Thigh, SegDir(*(TEXT("shin") + Sfx), FVector(0, -1, 0)), Shin, Ankle);
			Legs.Append({HipJoint, Knee, Ankle});
			AimBone(FName(TEXT("Foot") + Sfx), Ankle, Ankle + SegDir(*(TEXT("foot") + Sfx), FVector(0, -.34, -.94)) * .2);
			const FVector Shoulder = Neck - Trunk * ShoulderRest.Y + Across * ShoulderRest.X * Side;
			const FVector UpperDir = bBodyOnly ? Carry(SimUpper[I]) : SegDir(*(TEXT("upperArm") + Sfx), FVector(0, -1, 0));
			const FVector ForeDir = bBodyOnly ? Carry(SimFore[I]) : SegDir(*(TEXT("forearm") + Sfx), FVector(0, -1, 0));
			const FVector Elbow = Limb(TEXT("Arm") + Sfx, TEXT("Forearm") + Sfx, TEXT("Hand") + Sfx, Shoulder, UpperDir, UpperArm, ForeDir, Forearm, Wrist);
			AimBone(FName(TEXT("Hand") + Sfx), Wrist, Wrist + (Wrist - Elbow).GetSafeNormal() * .1);
		}
		Hip = Pelvis;
		Spine = SpineAt;
		return;
	}
	// A layer over the skating: the shoulders stay where the sim's pose put them.
	const FVector Neck = BoneHead(TEXT("Head"));
	AimBone(TEXT("Head"), Neck, FMath::Lerp(Neck + FVector(0, .22, 0), Neck + SegDir(TEXT("head"), FVector(0, 1, 0)) * .22, W));
	for (int32 I = 0; I < 2; ++I)
	{
		const FString Sfx = I == 0 ? TEXT("L") : TEXT("R");
		FVector Wrist;
		const FVector Shoulder = BoneHead(FName(TEXT("Arm") + Sfx));
		const FVector Elbow = Limb(TEXT("Arm") + Sfx, TEXT("Forearm") + Sfx, TEXT("Hand") + Sfx, Shoulder,
			SegDir(*(TEXT("upperArm") + Sfx), FVector(0, -1, 0)), UpperArm, SegDir(*(TEXT("forearm") + Sfx), FVector(0, -1, 0)), Forearm, Wrist);
		AimBone(FName(TEXT("Hand") + Sfx), Wrist, Wrist + (Wrist - Elbow).GetSafeNormal() * .1);
	}
}

FVector AIceSkater::GodotWorld(const FVector& BodyPoint) const
{
	const FVector At = GetActorLocation();
	return FVector(At.X, At.Z, At.Y) / IceSimSpace::CmPerM + RotY(BodyPoint, GodotYaw());
}

FVector AIceSkater::GodotLocal(const FVector& WorldPoint) const
{
	const FVector At = GetActorLocation();
	return RotY(WorldPoint - FVector(At.X, At.Z, At.Y) / IceSimSpace::CmPerM, -GodotYaw());
}

void AIceSkater::MeasureSkirt()
{
	// skater.gd measure_skirt: each panel's pivot and resting hem, from the hips, in the body frame.
	SkirtBones.Reset();
	SkirtPivots.Reset();
	SkirtRestTips.Reset();
	bSkirtDirty = true;
	const FTransform* Hips = Rest.Find(TEXT("Hips"));
	const FTransform* ThighL = Rest.Find(TEXT("ThighL"));
	if (!Hips || !ThighL)
	{
		return;
	}
	const FQuat Turn = Body->GetRelativeRotation().Quaternion();
	auto BodyPoint = [&](const FVector& Component) { return IceSimSpace::ToBody(Turn.RotateVector(Component)); };
	const FVector HipsAt = BodyPoint(Hips->GetLocation());
	const double Hem = BodyPoint(ThighL->GetLocation()).Y - .205;
	TArray<FName> Names;
	Rest.GetKeys(Names);
	Names.Sort([](const FName& A, const FName& B) { return A.LexicalLess(B); });
	for (const FName& Name : Names)
	{
		if (!Name.ToString().StartsWith(TEXT("Skirt")))
		{
			continue;
		}
		const FTransform& Panel = Rest[Name];
		const FVector Origin = BodyPoint(Panel.GetLocation());
		const FVector Hang = IceSimSpace::ToBody(Turn.RotateVector(Panel.GetRotation().RotateVector(AlongLocal))).GetSafeNormal();
		// A bone's length is not in a glTF; the builder's panels all hang from the waist to the hem.
		const double Length = (Origin.Y - Hem) / FMath::Max(.2, -Hang.Y);
		SkirtBones.Add(Name);
		SkirtPivots.Add(Origin - HipsAt);
		SkirtRestTips.Add(Origin + Hang * Length - HipsAt);
	}
	SkirtGap = SkirtRestTips.Num() > 1 ? FVector::Dist(SkirtRestTips[0], SkirtRestTips[1]) : 0.0;
}

void AIceSkater::SwingSkirt(float Dt, const FVector& Hip, const FVector& Spine, const TArray<FVector>& Legs)
{
	const int32 Count = SkirtBones.Num();
	if (Count == 0)
	{
		return;
	}
	const FQuat Hang = FQuat::FindBetweenNormals(Up, (Spine - Hip).GetSafeNormal());
	TArray<FVector> Pivots, Rests;
	for (int32 I = 0; I < Count; ++I)
	{
		Pivots.Add(GodotWorld(Hip + Hang.RotateVector(SkirtPivots[I])));
		Rests.Add(GodotWorld(Hip + Hang.RotateVector(SkirtRestTips[I])));
	}
	if (bSkirtDirty || SkirtTips.Num() != Count || FVector::Dist(SkirtTips[0], Rests[0]) > 1.2)
	{
		SkirtTips = Rests;
		SkirtLast = Rests;
		SkirtCentreLast = GodotWorld(Hip);
		SkirtYawLast = GodotYaw();
		bSkirtDirty = false;
	}
	FVector Wind = LimitLength(-GodotDirection(State.Vel.X, State.Vel.Y) * SkirtTrail, SkirtTrailMax);
	// On an edge the cloth swings out of the curve; an edge pulls the body the other way.
	const FVector Pulled = GodotDirection(-State.Heading.Y, State.Heading.X) * State.LatAccel;
	Wind += LimitLength(-Pulled * SkirtSwing, SkirtSwingMax);
	SkirtClock = FMath::Min(SkirtClock + Dt, SkirtStep * 8.0);
	const int32 Waiting = FMath::FloorToInt32(SkirtClock / SkirtStep);
	const FVector Centre = GodotWorld(Hip);
	const FVector Carried = (Centre - SkirtCentreLast) / FMath::Max(1, Waiting);
	// The cloth turns with the body and flares outward by an explicit force.
	const double YawStep = WrapF(GodotYaw() - SkirtYawLast, -UE_DOUBLE_PI, UE_DOUBLE_PI) / FMath::Max(1, Waiting);
	const double SpinRateNow = YawStep / SkirtStep;
	TArray<FVector> LegsWorld;
	for (const FVector& Point : Legs)
	{
		LegsWorld.Add(GodotWorld(Point));
	}
	while (SkirtClock >= SkirtStep)
	{
		SkirtClock -= SkirtStep;
		for (int32 I = 0; I < Count; ++I)
		{
			// Drag acts on how the cloth moves against the skater, not against the ice.
			SkirtTips[I] = Centre + RotY(SkirtTips[I] - Centre, YawStep);
			SkirtLast[I] = Centre + RotY(SkirtLast[I] - Centre, YawStep);
			const FVector Moving = Carried + (SkirtTips[I] - SkirtLast[I] - Carried) * SkirtDrag;
			FVector Radius = SkirtTips[I] - Centre;
			Radius.Y = 0.0;
			SkirtLast[I] = SkirtTips[I];
			SkirtTips[I] += Moving + ((Rests[I] + Wind - SkirtTips[I]) * SkirtStiffness + Radius * SpinRateNow * SpinRateNow * SkirtFlare) * SkirtStep * SkirtStep;
		}
		for (int32 Relax = 0; Relax < 3; ++Relax)
		{
			// Neighbours stay one cloth; no panel leaves the waist or passes through a leg.
			for (int32 I = 0; I < Count; ++I)
			{
				const int32 Next = (I + 1) % Count;
				const FVector Between = SkirtTips[Next] - SkirtTips[I];
				const double Length = Between.Size();
				const double Wanted = FMath::Clamp(Length, SkirtGap * .55, SkirtGap * 1.7);
				if (Length > .0001)
				{
					const FVector Fix = Between / Length * (Length - Wanted) * .5;
					SkirtTips[I] += Fix;
					SkirtTips[Next] -= Fix;
				}
			}
			for (int32 I = 0; I < Count; ++I)
			{
				const FVector From = Pivots[I];
				bool bLegPushed = false;
				for (const double Reach : {.5, .75, 1.0})
				{
					const FVector At = FMath::Lerp(From, SkirtTips[I], Reach);
					for (int32 Leg = 0; Leg + 2 < LegsWorld.Num(); Leg += 3)
					{
						const FVector Pushed = PushOff(At, LegsWorld[Leg], LegsWorld[Leg + 1], ThighRadius + SkirtLegClear)
							+ PushOff(At, LegsWorld[Leg + 1], LegsWorld[Leg + 2], ShinRadius + SkirtLegClear);
						if (Pushed.SizeSquared() > 1e-8)
						{
							bLegPushed = true;
							// Cloth rides out and over a leg rather than parting round it.
							FVector Outward = At - Centre;
							Outward.Y = 0.0;
							SkirtTips[I] += (Outward.GetSafeNormal() * .8 + Up * .45) * Pushed.Size() / Reach;
						}
					}
				}
				FVector Hanging = LimitLength(SkirtTips[I] - From, FVector::Dist(Rests[I], From));
				// Cloth does not stand above its own waist in spins; a raised/seated thigh may lift a front panel over it.
				Hanging.Y = FMath::Min(Hanging.Y, bLegPushed ? FMath::Max(SkirtTop, 0.04) : SkirtTop);
				SkirtTips[I] = From + Hanging;
			}
		}
	}
	if (Waiting > 0)
	{
		SkirtCentreLast = Centre;
		SkirtYawLast = GodotYaw();
	}
	for (int32 I = 0; I < Count; ++I)
	{
		AimBone(SkirtBones[I], GodotLocal(Pivots[I]), GodotLocal(SkirtTips[I]));
	}
}

void AIceSkater::SetUpFace()
{
	EyeMaterial = nullptr;
	BlinkWeight = -1;
	Body->ActiveMorphTargets.Empty();
	Body->MorphTargetWeights.Reset();
	USkeletalMesh* Mesh = Cast<USkeletalMesh>(Body->GetSkinnedAsset());
	if (!Mesh)
	{
		return;
	}
	// The lids: build_athlete.py's Blink shape, driven on the poseable mesh as an animation would.
	if (UMorphTarget* Blink = Mesh->FindMorphTarget(TEXT("Blink")))
	{
		Body->MorphTargetWeights.SetNumZeroed(Mesh->GetMorphTargets().Num());
		BlinkWeight = Mesh->GetMorphTargets().IndexOfByKey(Blink);
		Body->ActiveMorphTargets.Add(Blink, BlinkWeight);
	}
	// The eyes: the model's own iris image on M_Eye, which slides it as she looks (eye.gdshader). Only
	// an image the model carries itself: an instance without one reports its parent's default.
	UMaterialInterface* EyeBase = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Generated/Materials/M_Eye.M_Eye"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	const TArray<FSkeletalMaterial>& Own = Mesh->GetMaterials();
	for (int32 I = 0; EyeBase && I < Own.Num(); ++I)
	{
		UTexture* Iris = nullptr;
		if (Own[I].MaterialSlotName == TEXT("Eyes") && Own[I].MaterialInterface
			&& Own[I].MaterialInterface->GetTextureParameterValue(FMaterialParameterInfo(TEXT("BaseColorTexture")), Iris, true) && Iris)
		{
			EyeMaterial = UMaterialInstanceDynamic::Create(EyeBase, this);
			EyeMaterial->SetTextureParameterValue(TEXT("Iris"), Iris);
			Body->SetMaterial(I, EyeMaterial);
		}
	}
	EyeGaze = EyeFixation = FVector2D::ZeroVector;
	FixationLeft = 0.0;
	BlinkAge = -1.0;
	SinceBlink = BlinkRest;
	UE_LOG(LogIceRun, Log, TEXT("Face: eyes %s, lids %s."), EyeMaterial ? TEXT("move") : TEXT("still"), BlinkWeight >= 0 ? TEXT("blink") : TEXT("still"));
}

void AIceSkater::StartBlink()
{
	if (BlinkAge < 0.0 && SinceBlink >= BlinkRest)
	{
		BlinkAge = 0.0;
		SinceBlink = 0.0;
		BlinkWait = FaceRandom.FRandRange(2.2, 6.0);
	}
}

double AIceSkater::BlinkAmount() const
{
	if (BlinkAge < 0.0) return 0.0;
	if (BlinkAge < BlinkClose) return FMath::SmoothStep(0.0, BlinkClose, BlinkAge);
	if (BlinkAge < BlinkClose + BlinkHold) return 1.0;
	return 1.0 - FMath::SmoothStep(BlinkClose + BlinkHold, BlinkClose + BlinkHold + BlinkOpen, BlinkAge);
}

void AIceSkater::UpdateFace(float Dt, double Looking, double EyesDown, bool bAir)
{
	if (!EyeMaterial && BlinkWeight < 0)
	{
		return;
	}
	FixationLeft -= Dt;
	if (FixationLeft <= 0.0)
	{
		EyeFixation = FVector2D(FaceRandom.FRandRange(-.07, .07), FaceRandom.FRandRange(-.035, .035));
		FixationLeft = FaceRandom.FRandRange(.7, 2.6);
	}
	const FVector2D Lead(Looking - HeadTurn, (HeadDown - EyesDown) * EyeDropPerHead);
	FVector2D Aim = Lead + EyeFixation;
	Aim = FVector2D(FMath::Clamp(Aim.X, -EyeTurnMax, EyeTurnMax), FMath::Clamp(Aim.Y, -EyeDropMax, EyeDropMax));
	// Large gaze shifts tend to bring a blink with them.
	if (FVector2D::Distance(EyeGaze, Aim) > SaccadeBlink)
	{
		StartBlink();
	}
	const FVector2D Toward = Aim - EyeGaze;
	const double Step = EyeSpeed * Dt;
	EyeGaze = Toward.Size() <= Step ? Aim : EyeGaze + Toward.GetSafeNormal() * Step;
	// Touching down after a jump brings a reflex blink; otherwise they come every few seconds.
	if (bFaceWasAirborne && !bAir)
	{
		StartBlink();
	}
	bFaceWasAirborne = bAir;
	SinceBlink += Dt;
	BlinkWait -= Dt;
	if (BlinkWait <= 0.0)
	{
		StartBlink();
	}
	if (BlinkAge >= 0.0)
	{
		BlinkAge += Dt;
		if (BlinkAge > BlinkClose + BlinkHold + BlinkOpen)
		{
			BlinkAge = -1.0;
		}
	}
	// The upper lid follows the eye down, resting lower the further down she looks.
	const double LidRest = FMath::Clamp(.05 - EyeGaze.Y * .9 + HeadDown * .15, 0.0, .4);
	if (EyeMaterial)
	{
		const FVector2D Slide = FVector2D(-FMath::Sin(EyeGaze.X), FMath::Sin(EyeGaze.Y)) * EyeDome * IrisUvPerM;
		EyeMaterial->SetVectorParameterValue(TEXT("Gaze"), FLinearColor(Slide.X, Slide.Y, 0.f, 0.f));
	}
	if (Body->MorphTargetWeights.IsValidIndex(BlinkWeight))
	{
		Body->MorphTargetWeights[BlinkWeight] = float(FMath::Max(LidRest, BlinkAmount()));
	}
}

int32 AIceSkater::ForeignMaterials() const
{
	const USkeletalMesh* Mesh = Cast<USkeletalMesh>(Body->GetSkinnedAsset());
	if (!Mesh)
	{
		return 0;
	}
	int32 Count = 0;
	const TArray<FSkeletalMaterial>& Own = Mesh->GetMaterials();
	for (int32 I = 0; I < Own.Num(); ++I)
	{
		const UMaterialInterface* Worn = Body->GetMaterial(I);
		if (const UMaterialInstanceDynamic* Made = Cast<UMaterialInstanceDynamic>(Worn))
		{
			if (Made == EyeMaterial)
			{
				continue;
			}
			Worn = Made->Parent;
		}
		// These generated presentation materials intentionally do not inherit the imported glTF
		// instance, but they are still the model's own costume surfaces, not a leaked prior model.
		const FString SlotName = Own[I].MaterialSlotName.ToString().Replace(TEXT("_"), TEXT(" ")).ToLower();
		const bool bHeelSlot = SlotName == TEXT("stacked leather heel")
			|| SlotName == TEXT("stacked leather heel l")
			|| SlotName == TEXT("stacked leather heel r");
		if (Worn == GeneratedMaterial(TEXT("M_Chiffon"))
			|| Worn == GeneratedMaterial(TEXT("M_Fabric"))
			|| Worn == GeneratedMaterial(TEXT("M_Sheer"))
			|| (Worn == GeneratedMaterial(TEXT("M_Heel")) && bHeelSlot)
			|| Worn == GeneratedMaterial(TEXT("M_HiddenCover")))
		{
			continue;
		}
		Count += Worn != Own[I].MaterialInterface ? 1 : 0;
	}
	return Count;
}

int32 AIceSkater::SideA(const FIcePlan& Plan) const
{
	if (Plan.Rel == TEXT("left")) return 0;
	if (Plan.Rel == TEXT("right")) return 1;
	// FallSide is +1 when she goes down to her right (x right in the body frame).
	if (Plan.Rel == TEXT("fall")) return FallSide > 0.0 ? 1 : 0;
	return FMath::Clamp(State.SupportFoot, 0, 1);
}

void AIceSkater::PlayPreview(const FIcePlan& Plan)
{
	if (!Plan.bValid)
	{
		return;
	}
	FIcePlan Shown = Plan;
	Shown.Id = -1;
	bPreviewing = true;
	const bool bBase = Plan.Kind == TEXT("phrase") || Plan.Kind == TEXT("spin") || Plan.Kind == TEXT("spiral") || Plan.Kind == TEXT("air");
	(bBase ? BasePlan : TopPlan) = Shown;
	(bBase ? BaseAt : TopAt) = 0.0;
	if (!bBase && BasePlan.bValid)
	{
		// The preview is the whole show: what she was dancing before lets go.
		BasePlan.Dur = FMath::Min(BasePlan.Dur, BaseAt + .2);
	}
	if (Plan.Kind == TEXT("fall"))
	{
		// Down for the length of the preview, then up again.
		bPreviewFall = true;
		State.bFallen = true;
		FallClock = -1.0;
	}
}
