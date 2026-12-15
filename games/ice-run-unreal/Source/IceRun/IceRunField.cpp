// The career's field on the ice: the warm-up group before a program (game/warmup.ts) and the
// kiss-and-cry and the podium after a result (game/kisscry.ts, game/podium.ts). The twin of main.gd's
// apply_warmup, scripts/kiss_cry.gd and scripts/podium.gd.
// Every skater here is posed by AIceSkater from a sim state the bridge sent, like the player and
// the pairs partner; nothing here scores, places or moves anyone.
#include "IceRunGameMode.h"
#include "IceRun.h"
#include "IceSkater.h"
#include "IceRink.h"
#include "IceSimSpace.h"
#include "IceShotCamera.h"
#include "IceRunPlayerController.h"
#include "Engine/World.h"
#include "HAL/FileManager.h"
#include "UnrealClient.h"
#include "Engine/StaticMesh.h"
#include "Engine/StaticMeshActor.h"
#include "Engine/TextRenderActor.h"
#include "Engine/PointLight.h"
#include "Components/TextRenderComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Components/PointLightComponent.h"
#include "Materials/MaterialInterface.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Misc/Paths.h"
#include "Misc/FileHelper.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

namespace
{
	/** IceRunMenus.cpp's Characters, by key, in main.gd's CHARACTERS order. */
	const TCHAR* const CharacterKeys[] = {TEXT("Athlete"), TEXT("Competition"), TEXT("Berserker"), TEXT("Violet")};
	/** scripts/podium.gd's band colours, by place. */
	const FLinearColor PlaceColours[] = {FLinearColor(FColor(0xd8, 0xb2, 0x5a)), FLinearColor(FColor(0xc4, 0xcc, 0xd4)), FLinearColor(FColor(0xb9, 0x82, 0x50))};
}

FString AIceRunGameMode::SkaterAsset(const FString& Folder) const
{
	FString Manifest, Path;
	TSharedPtr<FJsonObject> Skaters;
	if (FFileHelper::LoadFileToString(Manifest, *FPaths::Combine(FPaths::ProjectContentDir(), TEXT("Generated/skaters.json")))
		&& FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Manifest), Skaters) && Skaters.IsValid())
	{
		Skaters->TryGetStringField(Folder, Path);
	}
	return Path;
}

FString AIceRunGameMode::OwnSkaterAsset() const
{
	return SkaterAsset(CharacterKeys[FMath::Clamp(CharacterIndex, 0, int32(UE_ARRAY_COUNT(CharacterKeys)) - 1)]);
}

TSharedPtr<FJsonObject> AIceRunGameMode::RivalLook(const FString& Name) const
{
	const TSharedPtr<FJsonObject>* Story = nullptr;
	const TArray<TSharedPtr<FJsonValue>>* Cast = nullptr;
	if (!Catalog.IsValid() || !Catalog->TryGetObjectField(TEXT("story"), Story) || !(*Story)->TryGetArrayField(TEXT("cast"), Cast)) return nullptr;
	for (const TSharedPtr<FJsonValue>& V : *Cast)
	{
		const TSharedPtr<FJsonObject> C = V->AsObject();
		const TSharedPtr<FJsonObject>* Look = nullptr;
		if (C.IsValid() && C->GetStringField(TEXT("name")) == Name && C->TryGetObjectField(TEXT("look"), Look)) return *Look;
	}
	return nullptr;
}

AIceSkater* AIceRunGameMode::SpawnFieldSkater(const FString& Name, bool bYou)
{
	FActorSpawnParameters Params;
	Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
	AIceSkater* S = GetWorld()->SpawnActor<AIceSkater>(Params);
	if (!S) return nullptr;
	FString Path;
	TSharedPtr<FJsonObject> Costume;
	if (bYou)
	{
		Path = SkaterAsset(CharacterKeys[FMath::Clamp(CharacterIndex, 0, int32(UE_ARRAY_COUNT(CharacterKeys)) - 1)]);
		const TArray<TSharedPtr<FJsonObject>> List = Costumes();
		if (List.IsValidIndex(CostumeIndex)) Costume = List[CostumeIndex];
	}
	else if (const TSharedPtr<FJsonObject> Look = RivalLook(Name))
	{
		FString Model;
		// A rival without a model of their own yet (game/cast.ts: null) wears the athlete's, in their costume.
		if (Look->TryGetStringField(TEXT("model"), Model)) Path = SkaterAsset(Model);
		const TSharedPtr<FJsonObject>* Worn = nullptr;
		if (Look->TryGetObjectField(TEXT("costume"), Worn)) Costume = *Worn;
	}
	if (Path.IsEmpty()) Path = SkaterAsset(TEXT("Athlete"));
	S->LoadModel(Path);
	if (Costume.IsValid()) S->ApplyCostume(Costume);
	if (bYou) S->ApplySkates(SkatesLook);
	return S;
}

void AIceRunGameMode::PresentWarmup(bool bSnap)
{
	const TSharedPtr<FJsonObject>* Group = nullptr;
	const TArray<TSharedPtr<FJsonValue>>* List = nullptr;
	const bool bWarm = Latest.Raw.IsValid() && Latest.Raw->TryGetObjectField(TEXT("warmup"), Group) && (*Group)->TryGetArrayField(TEXT("skaters"), List);
	if (!bWarm)
	{
		if (WarmupSkaters.Num() > 0)
		{
			// The group leaves the ice; the program starts fresh, from its own start.
			for (const TPair<FString, TObjectPtr<AIceSkater>>& K : WarmupSkaters) if (K.Value) K.Value->Destroy();
			WarmupSkaters.Empty();
			Skater->ApplyFrame(Latest, true);
			Rink->ClearTraces();
			Announce(TEXT("THE GROUP LEAVES THE ICE"), TEXT("Your program"));
		}
		return;
	}
	for (const TSharedPtr<FJsonValue>& V : *List)
	{
		const TSharedPtr<FJsonObject> K = V->AsObject();
		if (!K.IsValid()) continue;
		const FString Name = K->GetStringField(TEXT("name"));
		const bool bFresh = !WarmupSkaters.Contains(Name);
		if (bFresh) WarmupSkaters.Add(Name, SpawnFieldSkater(Name, false));
		AIceSkater* S = WarmupSkaters[Name];
		const FIceFrame Theirs = FIceFrame::Parse(K);
		if (S && Theirs.bValid)
		{
			S->SetEffects(bPlaying && !bPaused);
			S->ApplyFrame(Theirs, bSnap || bFresh);
		}
	}
}

void AIceRunGameMode::PresentCompanion(bool bSnap)
{
	if (!CompanionSkater)
	{
		return;
	}
	const bool bCeremony = bKissRunning || PodiumSkaters.Num() > 0 || Replay.Active();
	const TSharedPtr<FJsonObject>* AuroraObj = nullptr;
	const TSharedPtr<FJsonObject>* AuroraCompFrame = nullptr;
	const bool bHasAurora = !bCeremony && Latest.Raw.IsValid()
		&& Latest.Raw->TryGetObjectField(TEXT("aurora"), AuroraObj) && AuroraObj->IsValid()
		&& (*AuroraObj)->TryGetObjectField(TEXT("companionFrame"), AuroraCompFrame) && AuroraCompFrame->IsValid();

	const TSharedPtr<FJsonObject>* GhostObj = nullptr;
	const bool bHasGhost = !bCeremony && !bHasAurora && Latest.Raw.IsValid()
		&& Latest.Raw->TryGetObjectField(TEXT("ghost"), GhostObj) && GhostObj->IsValid();

	if (!bHasAurora && !bHasGhost)
	{
		CompanionSkater->SetActorHiddenInGame(true);
		return;
	}

	if (!CompanionSkater->HasModel())
	{
		const FString Path = OwnSkaterAsset();
		if (!Path.IsEmpty())
		{
			CompanionSkater->LoadModel(Path);
		}
	}
	const int32 DesiredKind = bHasAurora ? 1 : 2;
	if (CompanionKind != DesiredKind)
	{
		CompanionKind = DesiredKind;
		TSharedRef<FJsonObject> Holo = MakeShared<FJsonObject>();
		if (bHasAurora)
		{
			Holo->SetStringField(TEXT("dress"), TEXT("26dec8"));
			Holo->SetStringField(TEXT("skirt"), TEXT("5cf5e2"));
			Holo->SetStringField(TEXT("trim"), TEXT("c8b8ff"));
			Holo->SetStringField(TEXT("tights"), TEXT("173a4f"));
			Holo->SetStringField(TEXT("hair"), TEXT("b6f6ff"));
		}
		else
		{
			Holo->SetStringField(TEXT("dress"), TEXT("8ad2e8"));
			Holo->SetStringField(TEXT("skirt"), TEXT("bfeaf7"));
			Holo->SetStringField(TEXT("trim"), TEXT("f2fbff"));
			Holo->SetStringField(TEXT("tights"), TEXT("5b879c"));
			Holo->SetStringField(TEXT("hair"), TEXT("d9f3fc"));
		}
		CompanionSkater->ApplyCostume(Holo);
	}
	CompanionSkater->SetEffects(false);
	CompanionSkater->SetActorHiddenInGame(false);
	const FIceFrame Theirs = FIceFrame::Parse(bHasAurora ? *AuroraCompFrame : *GhostObj);
	if (Theirs.bValid)
	{
		CompanionSkater->SetLift(0.0);
		CompanionSkater->ApplyFrame(Theirs, bSnap);
	}
}

void AIceRunGameMode::BuildPodium()
{
	const TSharedPtr<FJsonObject>* Result = nullptr;
	const TArray<TSharedPtr<FJsonValue>>* Rows = nullptr;
	if (bPodiumBuilt || !Latest.Raw.IsValid() || !Latest.Raw->TryGetObjectField(TEXT("result"), Result) || !(*Result)->TryGetArrayField(TEXT("podium"), Rows)) return;
	BuildPodiumFrom(*Rows);
}

void AIceRunGameMode::BuildPodiumFrom(const TArray<TSharedPtr<FJsonValue>>& InRows)
{
	const TArray<TSharedPtr<FJsonValue>>* Rows = &InRows;
	bPodiumBuilt = true;
	UStaticMesh* Cube = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cube.Cube"));
	UStaticMesh* Cyl = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cylinder.Cylinder"));
	UStaticMesh* Sph = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Sphere.Sphere"));
	UMaterialInterface* Plain = LoadObject<UMaterialInterface>(nullptr, TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"));
	FActorSpawnParameters Params;
	Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;

	auto Mat = [this, Plain](const FLinearColor& Col, float Rough = .4f, float Metal = 0.f, float Emissive = 0.f) -> UMaterialInterface*
	{
		if (Rink)
		{
			if (UMaterialInstanceDynamic* M = Rink->Surface(Col, Rough, Metal, Emissive)) return M;
		}
		return Plain;
	};
	auto SpawnShape = [this, &Params, Plain](UStaticMesh* Mesh, const FVector& Scale, const FVector& At, UMaterialInterface* Material, const FLinearColor& FallbackCol, const FRotator& Rot = FRotator::ZeroRotator)
	{
		if (!Mesh) return;
		AStaticMeshActor* A = GetWorld()->SpawnActor<AStaticMeshActor>(Params);
		if (!A) return;
		A->SetMobility(EComponentMobility::Movable);
		UStaticMeshComponent* C = A->GetStaticMeshComponent();
		C->SetStaticMesh(Mesh);
		C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		A->SetActorScale3D(Scale);
		A->SetActorLocationAndRotation(At, Rot);
		if (Material && Material != Plain)
		{
			C->SetMaterial(0, Material);
		}
		else if (Plain)
		{
			UMaterialInstanceDynamic* M = UMaterialInstanceDynamic::Create(Plain, A);
			M->SetVectorParameterValue(TEXT("Color"), FallbackCol);
			C->SetMaterial(0, M);
		}
		PodiumBlocks.Add(A);
	};

	const FLinearColor CarpetCol = FLinearColor::FromSRGBColor(FColor(0x15, 0x20, 0x33));
	const FLinearColor SlateCol = FLinearColor::FromSRGBColor(FColor(0x1c, 0x26, 0x36));
	const FLinearColor PearlCol = FLinearColor::FromSRGBColor(FColor(0xee, 0xf2, 0xf7));
	const FLinearColor BrassCol = FLinearColor::FromSRGBColor(FColor(0xd8, 0xb2, 0x5a));
	const FLinearColor FoliageCol = FLinearColor::FromSRGBColor(FColor(0x17, 0x44, 0x30));
	UMaterialInterface* CarpetMat = Mat(CarpetCol, .86f, .05f);
	UMaterialInterface* SlateMat = Mat(SlateCol, .36f, .28f);
	UMaterialInterface* PearlMat = Mat(PearlCol, .28f, .06f);
	UMaterialInterface* BrassMat = Mat(BrassCol, .22f, .88f);
	UMaterialInterface* FoliageMat = Mat(FoliageCol, .74f, 0.f);

	bool bFoundCentre = false;
	for (const TSharedPtr<FJsonValue>& V : *Rows)
	{
		const TSharedPtr<FJsonObject> Row = V->AsObject();
		const FIceFrame Theirs = FIceFrame::Parse(Row);
		if (Theirs.bValid && int32(Row->GetNumberField(TEXT("place"))) == 1)
		{
			PodiumCentre = IceSimSpace::Point(Theirs.State.Pos.X, Theirs.State.Pos.Y);
			bFoundCentre = true;
			break;
		}
	}
	const auto PLocal = [this](double X, double YUp, double ZCam)
	{
		return PodiumCentre + FVector(X, ZCam, YUp) * IceSimSpace::CmPerM;
	};
	if (bFoundCentre)
	{
		// 1. Ceremonial stage carpet runner & brushed-gold edge trim flush at ice level (scripts/podium.gd).
		SpawnShape(Cube, FVector(4.35, 1.85, .028), PLocal(0.0, -.014, 0.0), CarpetMat, CarpetCol);
		SpawnShape(Cube, FVector(4.42, .045, .016), PLocal(0.0, .004, .92), BrassMat, BrassCol);
		SpawnShape(Cube, FVector(4.42, .045, .016), PLocal(0.0, .004, -.92), BrassMat, BrassCol);
		SpawnShape(Cube, FVector(.045, 1.88, .016), PLocal(-2.19, .004, 0.0), BrassMat, BrassCol);
		SpawnShape(Cube, FVector(.045, 1.88, .016), PLocal(2.19, .004, 0.0), BrassMat, BrassCol);

		// 3. Flanking ceremonial floral stanchions framing the medalists.
		const FLinearColor Blooms[] = {
			FLinearColor::FromSRGBColor(FColor(0xf5, 0xe9, 0xdc)),
			FLinearColor::FromSRGBColor(FColor(0xe8, 0xb9, 0x54)),
			FLinearColor::FromSRGBColor(FColor(0xe4, 0x5a, 0x78)),
			FLinearColor::FromSRGBColor(FColor(0xff, 0xf5, 0xea)),
		};
		for (const double Sgn : {-1.0, 1.0})
		{
			const double SX = Sgn * 1.88, SZ = -.06;
			SpawnShape(Cyl, FVector(.40, .40, .04), PLocal(SX, .02, SZ), BrassMat, BrassCol);
			SpawnShape(Cyl, FVector(.28, .28, .42), PLocal(SX, .23, SZ), SlateMat, SlateCol);
			SpawnShape(Cyl, FVector(.36, .36, .035), PLocal(SX, .455, SZ), BrassMat, BrassCol);
			for (int32 K = 0; K < 7; ++K)
			{
				const double Ang = UE_DOUBLE_TWO_PI * double(K) / 7.0;
				const double ROff = K > 0 ? .085 : 0.0;
				const double YOff = .56 + (K == 0 ? .04 : double(K % 2) * .02);
				const FLinearColor& BC = Blooms[K % UE_ARRAY_COUNT(Blooms)];
				SpawnShape(Sph, FVector(.084), PLocal(SX + FMath::Cos(Ang) * ROff, YOff, SZ + FMath::Sin(Ang) * ROff), Mat(BC, .55f, 0.f), BC);
				if (K > 0)
				{
					SpawnShape(Sph, FVector(.072), PLocal(SX + FMath::Cos(Ang + .4) * .11, .51, SZ + FMath::Sin(Ang + .4) * .11), FoliageMat, FoliageCol);
				}
			}
		}

		// 4. Ceremonial hero three-point lighting.
		auto AddPodiumLight = [this, &Params](const FVector& At, const FLinearColor& Col, float Candelas, float RadiusCm)
		{
			if (APointLight* L = GetWorld()->SpawnActor<APointLight>(Params))
			{
				L->SetMobility(EComponentMobility::Movable);
				L->SetActorLocation(At);
				UPointLightComponent* LC = L->PointLightComponent;
				LC->SetIntensityUnits(ELightUnits::Candelas);
				LC->SetIntensity(Candelas);
				LC->SetLightColor(Col);
				LC->SetAttenuationRadius(RadiusCm);
				LC->SetCastShadows(false);
				PodiumBlocks.Add(L);
			}
		};
		AddPodiumLight(PLocal(0.0, 3.2, 2.4), FLinearColor::FromSRGBColor(FColor(0xff, 0xf6, 0xe8)), 1450.f, 850.f);
		AddPodiumLight(PLocal(2.1, 2.1, -1.1), FLinearColor::FromSRGBColor(FColor(0xff, 0xe0, 0xa8)), 780.f, 600.f);
		AddPodiumLight(PLocal(-2.1, 2.1, -1.1), FLinearColor::FromSRGBColor(FColor(0xa8, 0xdc, 0xff)), 780.f, 600.f);
	}

	static const TCHAR* const MedalLabels[] = {TEXT("GOLD"), TEXT("SILVER"), TEXT("BRONZE")};
	for (const TSharedPtr<FJsonValue>& V : *Rows)
	{
		const TSharedPtr<FJsonObject> Row = V->AsObject();
		const FIceFrame Theirs = FIceFrame::Parse(Row);
		if (!Theirs.bValid) continue;
		const int32 Place = int32(Row->GetNumberField(TEXT("place")));
		const double Height = Row->GetNumberField(TEXT("height"));
		bool bYou = false;
		Row->TryGetBoolField(TEXT("you"), bYou);
		const FVector Foot = IceSimSpace::Point(Theirs.State.Pos.X, Theirs.State.Pos.Y);
		if (Place == 1) PodiumCentre = Foot;
		const int32 Idx = FMath::Clamp(Place - 1, 0, 2);
		const FLinearColor MedalCol = FLinearColor::FromSRGBColor(Place == 1 ? FColor(0xd8, 0xb2, 0x5a) : (Place == 2 ? FColor(0xc4, 0xcc, 0xd4) : FColor(0xb9, 0x82, 0x50)));
		UMaterialInterface* MetalMat = Mat(MedalCol, .24f, .82f);
		UMaterialInterface* HaloMat = Mat(MedalCol, .2f, .05f, 380.f);

		// Architectural medal riser (standing height preserved verbatim at Height).
		SpawnShape(Cube, FVector(.98, .78, .05), Foot + FVector(0, 0, .025 * IceSimSpace::CmPerM), SlateMat, SlateCol);
		SpawnShape(Cube, FVector(.90, .70, Height), Foot + FVector(0, 0, Height * .5 * IceSimSpace::CmPerM), PearlMat, PearlCol);
		SpawnShape(Cube, FVector(.93, .73, .048), Foot + FVector(0, 0, (Height - .028) * IceSimSpace::CmPerM), MetalMat, PlaceColours[Idx]);
		SpawnShape(Cube, FVector(.915, .715, .016), Foot + FVector(0, 0, (Height - .062) * IceSimSpace::CmPerM), HaloMat, PlaceColours[Idx]);

		const double PlaqueH = FMath::Min(Height * .62, .26);
		const double PlaqueY = Height * .44;
		SpawnShape(Cube, FVector(.46, .018, PlaqueH), Foot + FVector(0, .352 * IceSimSpace::CmPerM, PlaqueY * IceSimSpace::CmPerM), SlateMat, SlateCol);
		SpawnShape(Cube, FVector(.48, .022, .014), Foot + FVector(0, .352 * IceSimSpace::CmPerM, (PlaqueY + PlaqueH * .5) * IceSimSpace::CmPerM), MetalMat, PlaceColours[Idx]);
		SpawnShape(Cube, FVector(.48, .022, .014), Foot + FVector(0, .352 * IceSimSpace::CmPerM, (PlaqueY - PlaqueH * .5) * IceSimSpace::CmPerM), MetalMat, PlaceColours[Idx]);

		if (ATextRenderActor* NumAct = GetWorld()->SpawnActor<ATextRenderActor>(Params))
		{
			UTextRenderComponent* T = NumAct->GetTextRender();
			T->SetText(FText::FromString(FString::FromInt(Place)));
			T->SetWorldSize(17.f);
			T->SetHorizontalAlignment(EHTA_Center);
			T->SetVerticalAlignment(EVRTA_TextCenter);
			T->SetTextRenderColor(MedalCol.ToFColor(true));
			NumAct->SetActorLocationAndRotation(Foot + FVector(0, .368 * IceSimSpace::CmPerM, (PlaqueY + .018) * IceSimSpace::CmPerM), FRotator(0, 90, 0));
			PodiumBlocks.Add(NumAct);
		}
		if (Height >= .30)
		{
			if (ATextRenderActor* CapAct = GetWorld()->SpawnActor<ATextRenderActor>(Params))
			{
				UTextRenderComponent* T = CapAct->GetTextRender();
				T->SetText(FText::FromString(MedalLabels[Idx]));
				T->SetWorldSize(5.2f);
				T->SetHorizontalAlignment(EHTA_Center);
				T->SetVerticalAlignment(EVRTA_TextCenter);
				T->SetTextRenderColor(FColor(0xdc, 0xe6, 0xf0));
				CapAct->SetActorLocationAndRotation(Foot + FVector(0, .368 * IceSimSpace::CmPerM, (PlaqueY - PlaqueH * .32) * IceSimSpace::CmPerM), FRotator(0, 90, 0));
				PodiumBlocks.Add(CapAct);
			}
		}

		FString Name = Row->GetStringField(TEXT("name"));
		AIceSkater* S = SpawnFieldSkater(Name, bYou);
		if (!S) continue;
		// Standing on the block: the bridge's settled standing state, carried up by the block's height.
		S->SetLift(Height);
		S->SetEffects(false);
		S->ApplyFrame(Theirs, true);
		PodiumSkaters.Add(S);
		PodiumClips.Add(Row->HasTypedField<EJson::String>(TEXT("clip")) ? Row->GetStringField(TEXT("clip")) : FString());
	}
	// game/podium.ts: each place's clip, baked once by the bridge.
	TArray<FString> Asked;
	for (const FString& Clip : PodiumClips)
	{
		if (Clip.IsEmpty() || Asked.Contains(Clip)) continue;
		Asked.Add(Clip);
		TSharedRef<FJsonObject> Options = MakeShared<FJsonObject>();
		Options->SetStringField(TEXT("id"), Clip);
		TSharedRef<FJsonObject> Payload = MakeShared<FJsonObject>();
		Payload->SetObjectField(TEXT("options"), Options);
		SendOp(TEXT("motionTrack"), Payload);
	}
	if (PodiumSkaters.Num() > 0 && Skater) Skater->SetActorHiddenInGame(true);
	UE_LOG(LogIceRun, Log, TEXT("Podium: %d skaters."), PodiumSkaters.Num());
}

void AIceRunGameMode::ClearPodium()
{
	for (AIceSkater* S : PodiumSkaters) if (S) S->Destroy();
	for (AActor* B : PodiumBlocks) if (B) B->Destroy();
	PodiumSkaters.Empty();
	PodiumClips.Empty();
	PodiumBlocks.Empty();
	bPodiumBuilt = false;
	if (Skater) Skater->SetActorHiddenInGame(false);
}

namespace
{
	// scripts/kiss_cry.gd, in its own frame: facing the camera along +z, so x is across the bench.
	// That frame is the world's turned to face the podium camera (Unreal +Y): (x, y up, z) -> (x, z, y).
	// Facing the camera, the skater's left is +x (ceremony.ts kc.listen: "coach on her left").
	constexpr double KissSkaterX = -.32;
	constexpr double KissCoachX = .34;
	/** Each turned a little toward the other, radians (kiss_cry.gd: rotation.y PI + .06 and PI - .14). */
	constexpr double KissSkaterTurn = .06;
	constexpr double KissCoachTurn = -.14;
	/** Mara's hair only (kiss_cry.gd COACH_SKIN): her jacket and trousers are not costume slots. */
	const TCHAR* const KissCoachHair = TEXT("4a3528");

	/** A state moved across the bench by X metres and turned by Turn radians, anticlockwise in the sim's plan. */
	FIceFrame Seated(FIceFrame Frame, double X, double Turn)
	{
		FIceState& S = Frame.State;
		const auto Rotate = [Turn](const FVector2D& V) { return FVector2D(V.X * FMath::Cos(Turn) - V.Y * FMath::Sin(Turn), V.X * FMath::Sin(Turn) + V.Y * FMath::Cos(Turn)); };
		S.Pos.X += X;
		S.Heading = Rotate(S.Heading);
		for (FIceBlade& B : S.Blade)
		{
			B.Contact.X += X;
			B.Tangent = Rotate(B.Tangent);
		}
		S.Vel = FVector2D::ZeroVector;
		S.YawRate = 0.0;
		return Frame;
	}
}

void AIceRunGameMode::BuildKissCry(const TSharedPtr<FJsonObject>& KissCry)
{
	ClearKissCry();
	const FIceFrame Bench = KissCry.IsValid() ? FIceFrame::Parse(KissCry) : FIceFrame();
	if (!Bench.bValid) return;
	for (int32 Who = 0; Who < 2; ++Who)
	{
		const TArray<TSharedPtr<FJsonValue>>* Steps = nullptr;
		if (!KissCry->TryGetArrayField(Who == 0 ? TEXT("sequence") : TEXT("coachSequence"), Steps)) continue;
		for (const TSharedPtr<FJsonValue>& V : *Steps)
		{
			const TSharedPtr<FJsonObject> Step = V.IsValid() ? V->AsObject() : nullptr;
			if (Step.IsValid()) KissSequence[Who].Add(TPair<FString, double>(Step->GetStringField(TEXT("clip")), Step->GetNumberField(TEXT("seconds"))));
		}
	}
	if (KissSequence[0].Num() == 0) return;
	KissTotal = 0.0;
	for (const TPair<FString, double>& Step : KissSequence[0])
	{
		KissTotal += FMath::Max(0.0, Step.Value);
	}
	KissTrackWait = 0.0;
	KissCentre = IceSimSpace::Point(Bench.State.Pos.X, Bench.State.Pos.Y);
	const auto Local = [this](double X, double Y, double Z) { return KissCentre + FVector(X, Z, Y) * IceSimSpace::CmPerM; };

	// Olympic Kiss & Cry set (scripts/kiss_cry.gd parity): carpeted dais, tufted velvet bench,
	// champagne-gold sponsor backdrop with louvers & glowing ice pylons, floral bouquet & tissue box
	// plinth, angled LIVE SCORES broadcast monitor, and warm/cool/rim three-point broadcast lighting.
	FActorSpawnParameters Params;
	Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
	UStaticMesh* Cube = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cube.Cube"));
	UStaticMesh* Cyl = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cylinder.Cylinder"));
	UStaticMesh* Sph = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Sphere.Sphere"));
	UMaterialInterface* Plain = LoadObject<UMaterialInterface>(nullptr, TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"));

	auto Mat = [this, Plain](const FLinearColor& Col, float Rough = .5f, float Metal = 0.f, float Emissive = 0.f) -> UMaterialInterface*
	{
		if (Rink)
		{
			if (UMaterialInstanceDynamic* M = Rink->Surface(Col, Rough, Metal, Emissive)) return M;
		}
		return Plain;
	};
	auto SpawnProp = [this, &Params, Plain](UStaticMesh* Mesh, const FVector& GodotSize, const FVector& At, UMaterialInterface* Material, const FLinearColor& FallbackCol, const FRotator& Rot = FRotator::ZeroRotator)
	{
		if (!Mesh) return;
		AStaticMeshActor* Prop = GetWorld()->SpawnActor<AStaticMeshActor>(Params);
		if (!Prop) return;
		Prop->SetMobility(EComponentMobility::Movable);
		UStaticMeshComponent* C = Prop->GetStaticMeshComponent();
		C->SetStaticMesh(Mesh);
		C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Prop->SetActorScale3D(FVector(GodotSize.X, GodotSize.Z, GodotSize.Y));
		Prop->SetActorLocationAndRotation(At, Rot);
		if (Material && Material != Plain)
		{
			C->SetMaterial(0, Material);
		}
		else if (Plain)
		{
			UMaterialInstanceDynamic* M = UMaterialInstanceDynamic::Create(Plain, Prop);
			M->SetVectorParameterValue(TEXT("Color"), FallbackCol);
			C->SetMaterial(0, M);
		}
		KissProps.Add(Prop);
	};

	const FLinearColor CarpetCol = FLinearColor::FromSRGBColor(FColor(0x16, 0x20, 0x30));
	const FLinearColor VelvetCol = FLinearColor::FromSRGBColor(FColor(0x1d, 0x2a, 0x3f));
	const FLinearColor VelvetDarkCol = FLinearColor::FromSRGBColor(FColor(0x14, 0x1d, 0x2c));
	const FLinearColor NavyWallCol = FLinearColor::FromSRGBColor(FColor(0x22, 0x33, 0x52));
	const FLinearColor SlateCol = FLinearColor::FromSRGBColor(FColor(0x1a, 0x22, 0x2f));
	const FLinearColor BrassCol = FLinearColor::FromSRGBColor(FColor(0xcf, 0xb0, 0x72));
	const FLinearColor GlassPylonCol = FLinearColor::FromSRGBColor(FColor(0x9a, 0xd8, 0xff));
	const FLinearColor WarmRailCol = FLinearColor::FromSRGBColor(FColor(0xff, 0xe2, 0xb2));
	const FLinearColor ScreenGlowCol = FLinearColor::FromSRGBColor(FColor(0x66, 0xd4, 0xf2));
	const FLinearColor FoliageCol = FLinearColor::FromSRGBColor(FColor(0x18, 0x46, 0x32));

	UMaterialInterface* Carpet = Mat(CarpetCol, .88f, .04f);
	UMaterialInterface* Velvet = Mat(VelvetCol, .78f, .05f);
	UMaterialInterface* VelvetDark = Mat(VelvetDarkCol, .82f, .06f);
	UMaterialInterface* NavyWall = Mat(NavyWallCol, .46f, .08f);
	UMaterialInterface* Slate = Mat(SlateCol, .42f, .25f);
	UMaterialInterface* Brass = Mat(BrassCol, .24f, .86f);
	UMaterialInterface* GlassPylon = Mat(GlassPylonCol, .18f, .12f, 420.f);
	UMaterialInterface* WarmRail = Mat(WarmRailCol, .25f, .05f, 480.f);
	UMaterialInterface* ScreenGlow = Mat(ScreenGlowCol, .20f, .05f, 440.f);
	UMaterialInterface* Foliage = Mat(FoliageCol, .72f, 0.f);

	// 1. Ceremonial carpeted dais flush under feet (top at y = 0.0 so seated height is untouched).
	SpawnProp(Cube, FVector(3.6, .03, 1.7), Local(0.0, -.015, -.15), Carpet, CarpetCol);
	SpawnProp(Cube, FVector(3.66, .016, .04), Local(0.0, .004, .70), Brass, BrassCol);
	SpawnProp(Cube, FVector(3.66, .016, .04), Local(0.0, .004, -1.00), Brass, BrassCol);
	SpawnProp(Cube, FVector(.04, .016, 1.72), Local(-1.81, .004, -.15), Brass, BrassCol);
	SpawnProp(Cube, FVector(.04, .016, 1.72), Local(1.81, .004, -.15), Brass, BrassCol);

	// 2. Plush tufted velvet championship bench (seat top stays at y = 0.42, z = -0.14).
	SpawnProp(Cube, FVector(1.74, .14, .52), Local(0.0, .35, -.14), Velvet, VelvetCol);
	SpawnProp(Cube, FVector(1.70, .06, .48), Local(0.0, .25, -.14), VelvetDark, VelvetDarkCol);
	SpawnProp(Cube, FVector(1.66, .03, .44), Local(0.0, .21, -.14), Brass, BrassCol);
	SpawnProp(Cube, FVector(1.52, .025, .04), Local(0.0, .05, .07), WarmRail, WarmRailCol);
	SpawnProp(Cube, FVector(1.78, .54, .12), Local(0.0, .65, -.42), Velvet, VelvetCol);
	SpawnProp(Cube, FVector(1.80, .035, .14), Local(0.0, .935, -.42), Brass, BrassCol);
	for (int32 Tuft = 0; Tuft < 5; ++Tuft)
	{
		const double TX = (double(Tuft) - 2.0) * .32;
		SpawnProp(Cube, FVector(.018, .46, .02), Local(TX, .65, -.355), VelvetDark, VelvetDarkCol);
	}
	for (const double Sgn : {-1.0, 1.0})
	{
		SpawnProp(Cube, FVector(.14, .42, .56), Local(Sgn * .93, .44, -.16), Velvet, VelvetCol);
		SpawnProp(Cube, FVector(.16, .03, .58), Local(Sgn * .93, .66, -.16), Brass, BrassCol);
		SpawnProp(Cyl, FVector(.052, .22, .052), Local(Sgn * .80, .11, .06), Brass, BrassCol);
		SpawnProp(Cyl, FVector(.052, .22, .052), Local(Sgn * .80, .11, -.34), Brass, BrassCol);
	}

	// 3. Championship sponsor backdrop with champagne-gold frame, horizontal louvers & glowing ice pylons.
	SpawnProp(Cube, FVector(3.32, 1.92, .07), Local(0.0, .96, -.78), NavyWall, NavyWallCol);
	SpawnProp(Cube, FVector(3.42, .06, .11), Local(0.0, 1.94, -.77), Brass, BrassCol);
	SpawnProp(Cube, FVector(3.42, .06, .11), Local(0.0, .03, -.77), Brass, BrassCol);
	for (int32 Rib = 0; Rib < 4; ++Rib)
	{
		SpawnProp(Cube, FVector(3.16, .014, .02), Local(0.0, .34 + double(Rib) * .34, -.735), Slate, SlateCol);
	}
	for (const double Sgn : {-1.0, 1.0})
	{
		SpawnProp(Cube, FVector(.14, 1.96, .14), Local(Sgn * 1.72, .98, -.76), Slate, SlateCol);
		SpawnProp(Cube, FVector(.045, 1.82, .045), Local(Sgn * 1.67, .98, -.69), GlassPylon, GlassPylonCol);
		SpawnProp(Cube, FVector(.18, .05, .18), Local(Sgn * 1.72, 1.98, -.76), Brass, BrassCol);
	}
	if (ATextRenderActor* Title = GetWorld()->SpawnActor<ATextRenderActor>(Params))
	{
		UTextRenderComponent* T = Title->GetTextRender();
		T->SetText(FText::FromString(TEXT("KISS & CRY")));
		T->SetWorldSize(31.f);
		T->SetHorizontalAlignment(EHTA_Center);
		T->SetVerticalAlignment(EVRTA_TextCenter);
		T->SetTextRenderColor(FColor(0xf2, 0xf5, 0xfa));
		// A text render reads along its +X; yaw 90 turns it to the camera (+Y).
		Title->SetActorLocationAndRotation(Local(0, 1.56, -.735), FRotator(0, 90, 0));
		KissProps.Add(Title);
	}
	if (ATextRenderActor* Sub = GetWorld()->SpawnActor<ATextRenderActor>(Params))
	{
		UTextRenderComponent* T = Sub->GetTextRender();
		T->SetText(FText::FromString(TEXT("EDGEWORK  ·  CHAMPIONSHIP")));
		T->SetWorldSize(12.f);
		T->SetHorizontalAlignment(EHTA_Center);
		T->SetVerticalAlignment(EVRTA_TextCenter);
		T->SetTextRenderColor(FColor(0xd9, 0xbc, 0x84));
		Sub->SetActorLocationAndRotation(Local(0, 1.32, -.735), FRotator(0, 90, 0));
		KissProps.Add(Sub);
	}

	// 4. Left acrylic plinth: championship floral bouquet & skater's tissue box.
	const double BX = -1.32, BZ = -.10;
	SpawnProp(Cyl, FVector(.40, .56, .40), Local(BX, .28, BZ), Slate, SlateCol);
	SpawnProp(Cyl, FVector(.43, .03, .43), Local(BX, .565, BZ), Brass, BrassCol);
	SpawnProp(Cyl, FVector(.43, .03, .43), Local(BX, .015, BZ), Brass, BrassCol);
	SpawnProp(Cyl, FVector(.17, .18, .17), Local(BX - .04, .67, BZ - .02), Brass, BrassCol);
	const FLinearColor BloomCols[] = {
		FLinearColor::FromSRGBColor(FColor(0xe6, 0x56, 0x78)),
		FLinearColor::FromSRGBColor(FColor(0xf5, 0xe9, 0xdc)),
		FLinearColor::FromSRGBColor(FColor(0xe8, 0xb9, 0x54)),
		FLinearColor::FromSRGBColor(FColor(0xd9, 0x4c, 0x6c)),
		FLinearColor::FromSRGBColor(FColor(0xff, 0xf4, 0xea)),
	};
	for (int32 B = 0; B < 9; ++B)
	{
		const double Ang = UE_DOUBLE_TWO_PI * double(B) / 9.0;
		const double ROff = B > 0 ? .095 : 0.0;
		const double YOff = .80 + (B == 0 ? .045 : double(B % 3) * .02);
		const FLinearColor& BC = BloomCols[B % UE_ARRAY_COUNT(BloomCols)];
		SpawnProp(Sph, FVector(.088), Local(BX - .04 + FMath::Cos(Ang) * ROff, YOff, BZ - .02 + FMath::Sin(Ang) * ROff), Mat(BC, .55f, 0.f), BC);
		if (B > 0)
		{
			SpawnProp(Sph, FVector(.076), Local(BX - .04 + FMath::Cos(Ang + .35) * (ROff * 1.15), .74, BZ - .02 + FMath::Sin(Ang + .35) * (ROff * 1.15)), Foliage, FoliageCol);
		}
	}
	SpawnProp(Cube, FVector(.14, .08, .11), Local(BX + .09, .62, BZ + .07), Velvet, VelvetCol);
	SpawnProp(Cube, FVector(.145, .015, .115), Local(BX + .09, .665, BZ + .07), Brass, BrassCol);

	// 5. Right angled live-scores broadcast monitor stand.
	const double MX = 1.32, MZ = .02;
	const FRotator MonYaw(0, 26.0, 0);
	SpawnProp(Cyl, FVector(.36, .04, .36), Local(MX, .02, MZ), Brass, BrassCol);
	SpawnProp(Cyl, FVector(.06, .72, .06), Local(MX, .38, MZ), Slate, SlateCol);
	SpawnProp(Cube, FVector(.54, .34, .035), Local(MX, .78, MZ + .02), Slate, SlateCol, MonYaw);
	SpawnProp(Cube, FVector(.56, .02, .04), Local(MX, .955, MZ + .02), Brass, BrassCol, MonYaw);
	SpawnProp(Cube, FVector(.48, .28, .008), Local(MX - .008, .78, MZ + .038), ScreenGlow, ScreenGlowCol, MonYaw);
	if (ATextRenderActor* Live = GetWorld()->SpawnActor<ATextRenderActor>(Params))
	{
		UTextRenderComponent* T = Live->GetTextRender();
		T->SetText(FText::FromString(TEXT("LIVE SCORES")));
		T->SetWorldSize(6.5f);
		T->SetHorizontalAlignment(EHTA_Center);
		T->SetVerticalAlignment(EVRTA_TextCenter);
		T->SetTextRenderColor(FColor(0x0a, 0x18, 0x24));
		Live->SetActorLocationAndRotation(Local(MX - .015, .78, MZ + .048), FRotator(0, 116.0, 0));
		KissProps.Add(Live);
	}

	// 6. Warm three-point broadcast lighting rig so skater & coach Mara sparkle on camera.
	auto AddBenchLight = [this, &Params](const FVector& At, const FLinearColor& Col, float Candelas, float RadiusCm)
	{
		if (APointLight* L = GetWorld()->SpawnActor<APointLight>(Params))
		{
			L->SetMobility(EComponentMobility::Movable);
			L->SetActorLocation(At);
			UPointLightComponent* LC = L->PointLightComponent;
			LC->SetIntensityUnits(ELightUnits::Candelas);
			LC->SetIntensity(Candelas);
			LC->SetLightColor(Col);
			LC->SetAttenuationRadius(RadiusCm);
			LC->SetCastShadows(false);
			KissProps.Add(L);
		}
	};
	AddBenchLight(Local(-1.55, 2.45, 1.65), FLinearColor::FromSRGBColor(FColor(0xff, 0xf3, 0xe0)), 1100.f, 650.f);
	AddBenchLight(Local(1.55, 2.45, 1.65), FLinearColor::FromSRGBColor(FColor(0xee, 0xf6, 0xff)), 820.f, 650.f);
	AddBenchLight(Local(0.0, 1.75, -.58), FLinearColor::FromSRGBColor(FColor(0xa6, 0xdc, 0xff)), 560.f, 420.f);

	// You, in your own model and costume, and Mara beside you, each in the bridge's settled state.
	AIceSkater* You = SpawnFieldSkater(TEXT("You"), true);
	const FString CoachPath = SkaterAsset(TEXT("coach-mara"));
	AIceSkater* Mara = nullptr;
	if (!CoachPath.IsEmpty())
	{
		Mara = GetWorld()->SpawnActor<AIceSkater>(Params);
		if (Mara)
		{
			Mara->LoadModel(CoachPath);
			TSharedRef<FJsonObject> Hair = MakeShared<FJsonObject>();
			Hair->SetStringField(TEXT("hair"), KissCoachHair);
			Mara->ApplyCostume(Hair);
		}
	}
	// Without Mara's model you sit in the middle, as kiss_cry.gd does.
	if (You)
	{
		You->SetEffects(false);
		You->ApplyFrame(Mara ? Seated(Bench, KissSkaterX, KissSkaterTurn) : Seated(Bench, 0.0, 0.0), true);
	}
	if (Mara)
	{
		Mara->SetEffects(false);
		Mara->ApplyFrame(Seated(Bench, KissCoachX, KissCoachTurn), true);
	}
	KissCrew = {You, Mara};

	// Every clip either of them will need, baked once by the bridge.
	TArray<FString> Asked;
	for (int32 Who = 0; Who < 2; ++Who)
	{
		if (!KissCrew[Who]) continue;
		for (const TPair<FString, double>& Step : KissSequence[Who])
		{
			if (Asked.Contains(Step.Key)) continue;
			Asked.Add(Step.Key);
			TSharedRef<FJsonObject> Options = MakeShared<FJsonObject>();
			Options->SetStringField(TEXT("id"), Step.Key);
			TSharedRef<FJsonObject> Payload = MakeShared<FJsonObject>();
			Payload->SetObjectField(TEXT("options"), Options);
			SendOp(TEXT("motionTrack"), Payload);
		}
	}
	bKissRunning = true;
	if (Skater) Skater->SetActorHiddenInGame(true);
	UE_LOG(LogIceRun, Log, TEXT("Kiss & Cry: %d clips for you%s."), KissSequence[0].Num(), Mara ? TEXT(", Mara beside you") : TEXT(", no coach model"));
}

double AIceRunGameMode::KissCryMarksAt() const
{
	double Wait = 0.0;
	for (const TPair<FString, double>& Step : KissSequence[0])
	{
		if (Step.Key != TEXT("kc.wait")) break;
		Wait += FMath::Max(0.0, Step.Value);
	}
	return Wait;
}

FString AIceRunGameMode::AthleteDisplayName() const
{
	const TSharedPtr<FJsonObject>* Result = nullptr;
	const TArray<TSharedPtr<FJsonValue>>* Standings = nullptr;
	if (Latest.Raw.IsValid() && Latest.Raw->TryGetObjectField(TEXT("result"), Result) && Result->IsValid() && (*Result)->TryGetArrayField(TEXT("standings"), Standings))
	{
		for (const TSharedPtr<FJsonValue>& V : *Standings)
		{
			const TSharedPtr<FJsonObject> Row = V.IsValid() ? V->AsObject() : nullptr;
			bool bYou = false;
			FString Name;
			if (Row.IsValid() && Row->TryGetBoolField(TEXT("you"), bYou) && bYou && Row->TryGetStringField(TEXT("name"), Name) && !Name.IsEmpty())
			{
				return Name;
			}
		}
	}
	const TSharedPtr<FJsonObject>* Career = nullptr;
	const TSharedPtr<FJsonObject>* Created = nullptr;
	FString CreatedName;
	if (Latest.Raw.IsValid() && Latest.Raw->TryGetObjectField(TEXT("career"), Career) && Career->IsValid()
		&& (*Career)->TryGetObjectField(TEXT("created"), Created) && Created->IsValid()
		&& (*Created)->TryGetStringField(TEXT("name"), CreatedName) && !CreatedName.IsEmpty())
	{
		return CreatedName;
	}
	return TEXT("Athlete");
}

void AIceRunGameMode::FinishResultReveal()
{
	if (!bKissRunning && !bResultReveal) return;
	bResultReveal = false;
	ClearKissCry();
	bKissDone = true;
	BuildPodium();
	OpenMenu(TEXT("result"));
}

void AIceRunGameMode::StepKissCry(float Dt)
{
	if (!bKissRunning) return;
	// scripts/kiss_cry.gd: start poses and marks together once baked clips arrive, with a 2 s grace limit.
	if (KissClock == 0.0 && KissTrackWait < 2.0)
	{
		bool bTracksReady = true;
		for (int32 Who = 0; Who < 2 && bTracksReady; ++Who)
		{
			if (!KissCrew.IsValidIndex(Who) || !KissCrew[Who]) continue;
			for (const TPair<FString, double>& Step : KissSequence[Who])
			{
				if (!KissTracks.Contains(Step.Key))
				{
					bTracksReady = false;
					break;
				}
			}
		}
		if (!bTracksReady)
		{
			KissTrackWait += FMath::Max(0.0, double(Dt));
			return;
		}
	}
	KissClock += Dt;
	bool bActive = false;
	for (int32 Who = 0; Who < 2; ++Who)
	{
		double At = 0.0;
		for (int32 I = 0; I < KissSequence[Who].Num(); ++I)
		{
			At += KissSequence[Who][I].Value;
			if (KissClock >= At) continue;
			// Your sequence sets the length; Mara's shares its timings (game/kisscry.ts).
			if (Who == 0) bActive = true;
			const TSharedPtr<FJsonObject>* Track = KissTracks.Find(KissSequence[Who][I].Key);
			if (I != KissPlaying[Who] && Track && KissCrew.IsValidIndex(Who) && KissCrew[Who])
			{
				KissPlaying[Who] = I;
				KissCrew[Who]->PlayTrack(*Track);
			}
			break;
		}
	}
	if (bActive) return;
	const bool bOpenResultsAfter = bResultReveal;
	bResultReveal = false;
	// Off the bench, onto the podium.
	ClearKissCry();
	bKissDone = true;
	BuildPodium();
	if (bOpenResultsAfter)
	{
		OpenMenu(TEXT("result"));
	}
}

void AIceRunGameMode::ClearKissCry()
{
	for (AIceSkater* S : KissCrew) if (S) S->Destroy();
	for (AActor* A : KissProps) if (A) A->Destroy();
	KissCrew.Empty();
	KissProps.Empty();
	KissSequence[0].Empty();
	KissSequence[1].Empty();
	KissPlaying[0] = KissPlaying[1] = -1;
	KissTracks.Empty();
	KissClock = 0.0;
	KissTotal = 0.0;
	KissTrackWait = 0.0;
	if (bKissRunning && Skater) Skater->SetActorHiddenInGame(false);
	bKissRunning = false;
}

namespace
{
	/** The podium's and the bench's actors, which step aside while a replay has the ice. */
	template <typename T>
	void HideAll(const TArray<TObjectPtr<T>>& Actors, bool bHide)
	{
		for (T* A : Actors)
		{
			if (A) A->SetActorHiddenInGame(bHide);
		}
	}
}

bool AIceRunGameMode::StartReplay()
{
	if (Replay.Active())
	{
		return true;
	}
	if (!Skater || !Replay.Start())
	{
		NoticeText = TEXT("Skate a passage or stick a jump first to unlock slow-mo instant replay.");
		return false;
	}
	// The skater skates the highlight where it happened; a result's podium or bench steps aside.
	bReplaySkaterHidden = Skater->IsHidden();
	Skater->SetActorHiddenInGame(false);
	HideAll(PodiumSkaters, true);
	HideAll(PodiumBlocks, true);
	HideAll(KissCrew, true);
	HideAll(KissProps, true);
	if (CompanionSkater) CompanionSkater->SetActorHiddenInGame(true);
	bReplayRepose = true;
	UE_LOG(LogIceRun, Display, TEXT("Instant replay: %s / %s."), *Replay.Title(), *Replay.Detail());
	return true;
}

void AIceRunGameMode::StopReplay()
{
	if (!Replay.Active())
	{
		return;
	}
	Replay.Stop();
	HideAll(PodiumSkaters, false);
	HideAll(PodiumBlocks, false);
	HideAll(KissCrew, false);
	HideAll(KissProps, false);
	if (Skater)
	{
		Skater->SetActorHiddenInGame(bReplaySkaterHidden);
		if (Latest.bValid)
		{
			Skater->ApplyFrame(Latest, true);
		}
	}
	bReplayRepose = false;
}

void AIceRunGameMode::StepReplay(float Dt)
{
	if (!Replay.Active())
	{
		Replay.TickBanner(Dt);
		return;
	}
	bool bChanged = false, bFirst = false;
	const FIceInstantReplay::FSnap* Snap = Replay.Step(Dt, bChanged, bFirst);
	if (Snap && Skater && (bChanged || bReplayRepose))
	{
		// instant_replay.gd: the pose snaps at the clip's start, as it loops.
		Skater->ApplyFrame(Snap->Frame, bFirst && bChanged);
	}
	bReplayRepose = false;
}

// main.gd's photo mode: the sim holds while the player orbits a free camera and saves stills, the same
// clean frames the presentation captures make. Nothing here touches the sim.
namespace IcePhoto
{
	// main.gd step_photo: radians per second of orbit and tilt, metres per second of zoom, and their limits.
	constexpr double OrbitRate = 1.6;
	constexpr double TiltRate = 1.1;
	constexpr double ZoomRate = 4.0;
	constexpr double MinDist = 2.0;
	constexpr double MaxDist = 14.0;
	constexpr double MinPitch = .05;
	constexpr double MaxPitch = 1.2;
	/** The orbit's centre over the skater's feet, metres. */
	constexpr double TargetHeight = 1.0;
	const TCHAR* const Controls = TEXT("PHOTO  ·  sticks / arrows orbit  ·  LT RT / - + zoom  ·  A or F12 save  ·  B or Menu back");
}

void AIceRunGameMode::EnterPhotoMode()
{
	FVector Podium;
	if (bPhotoMode || !bPaused || !RunLive() || Replay.Active() || PodiumFocus(Podium) || !Skater || !ShotCamera)
	{
		return;
	}
	bPhotoMode = true;
	if (AIceRunPlayerController* PC = Player())
	{
		PC->SetDisableHaptics(true);
		PC->ClearPending();
	}
	// The orbit starts where the camera already is.
	const FVector Off = (ShotCamera->GetActorLocation() - Skater->GetActorLocation()) / 100.0;
	const double Len = FMath::Max(Off.Size(), .001);
	PhotoDist = FMath::Clamp(Len, IcePhoto::MinDist, IcePhoto::MaxDist);
	PhotoPitch = FMath::Clamp(FMath::Asin(FMath::Clamp(Off.Z / Len, -1.0, 1.0)), IcePhoto::MinPitch, IcePhoto::MaxPitch);
	PhotoYaw = FMath::Atan2(Off.X, Off.Y);
	PhotoToastText = IcePhoto::Controls;
	PhotoToastTime = 6.0;
	PhotoPending.Reset();
}

void AIceRunGameMode::ExitPhotoMode()
{
	if (!bPhotoMode)
	{
		return;
	}
	bPhotoMode = false;
	PhotoToastTime = 0.0;
	PhotoPending.Reset();
	if (AIceRunPlayerController* PC = Player())
	{
		PC->SetDisableHaptics(false);
		PC->ClearPending();
	}
	// The pause menu was under it all along (photo mode never unpauses), and owns the HUD from here.
}

void AIceRunGameMode::SavePhoto()
{
	if (!bPhotoMode || !PhotoPending.IsEmpty())
	{
		return;
	}
	const FString Dir = FPaths::ConvertRelativePathToFull(FPaths::Combine(FPaths::ProjectSavedDir(), TEXT("Photos")));
	IFileManager::Get().MakeDirectory(*Dir, true);
	PhotoPending = FPaths::Combine(Dir, FString::Printf(TEXT("photo-%d-%d.png"), Latest.State.Tick, PhotoSaved));
	PhotoSaved++;
	PhotoWaited = 0.0;
	// The frame being drawn has no toast (PhotoToast is empty while a save is pending); the readback is
	// the player's explicit action, never per frame.
	FScreenshotRequest::RequestScreenshot(PhotoPending, true, false);
}

bool AIceRunGameMode::PhotoShot(FVector& At, FVector& Look) const
{
	if (!bPhotoMode || !Skater)
	{
		return false;
	}
	// Godot's (x, z) is Unreal's (X, Y), so main.gd's orbit carries over term for term.
	Look = Skater->GetActorLocation() + FVector(0, 0, IcePhoto::TargetHeight * 100.0);
	const double C = FMath::Cos(PhotoPitch);
	At = Look + FVector(FMath::Sin(PhotoYaw) * C, FMath::Cos(PhotoYaw) * C, FMath::Sin(PhotoPitch)) * PhotoDist * 100.0;
	return true;
}

void AIceRunGameMode::StepPhoto(float Dt)
{
	if (!bPhotoMode)
	{
		return;
	}
	if (!RunLive() || Replay.Active())
	{
		ExitPhotoMode();
		return;
	}
	if (const AIceRunPlayerController* PC = Player())
	{
		const FVector Stick = PC->PhotoSticks();
		PhotoYaw += Stick.X * Dt * IcePhoto::OrbitRate;
		PhotoPitch = FMath::Clamp(PhotoPitch - Stick.Y * Dt * IcePhoto::TiltRate, IcePhoto::MinPitch, IcePhoto::MaxPitch);
		PhotoDist = FMath::Clamp(PhotoDist + Stick.Z * Dt * IcePhoto::ZoomRate, IcePhoto::MinDist, IcePhoto::MaxDist);
	}
	if (!PhotoPending.IsEmpty())
	{
		// The capture happens after this frame draws; the file follows it to disk.
		PhotoWaited += Dt;
		const bool bWritten = !FScreenshotRequest::IsScreenshotRequested() && IFileManager::Get().FileExists(*PhotoPending);
		if (bWritten || PhotoWaited > 3.0)
		{
			PhotoToastText = bWritten ? FString::Printf(TEXT("Saved %s"), *FPaths::GetCleanFilename(PhotoPending)) : FString(TEXT("Could not save the photo"));
			UE_LOG(LogIceRun, Display, TEXT("Photo mode: %s (%s)."), *PhotoToastText, *PhotoPending);
			PhotoToastTime = 2.5;
			PhotoPending.Reset();
		}
		return;
	}
	PhotoToastTime = FMath::Max(0.0, PhotoToastTime - Dt);
}
