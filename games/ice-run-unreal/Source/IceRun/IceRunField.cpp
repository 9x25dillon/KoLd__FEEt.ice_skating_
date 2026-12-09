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
#include "Components/TextRenderComponent.h"
#include "Components/StaticMeshComponent.h"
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
	UMaterialInterface* Plain = LoadObject<UMaterialInterface>(nullptr, TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"));
	FActorSpawnParameters Params;
	Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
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
		// The block: white, with a band of the place's colour round its top (scripts/podium.gd).
		for (int32 Part = 0; Part < 2 && Cube; ++Part)
		{
			AStaticMeshActor* Block = GetWorld()->SpawnActor<AStaticMeshActor>(Params);
			if (!Block) continue;
			Block->SetMobility(EComponentMobility::Movable);
			UStaticMeshComponent* C = Block->GetStaticMeshComponent();
			C->SetStaticMesh(Cube);
			const double Tall = Part == 0 ? Height : .05;
			// The engine's cube is a metre a side: 0.9 m along the sheet, 0.7 m deep; the band a little proud.
			Block->SetActorScale3D(Part == 0 ? FVector(.9, .7, Tall) : FVector(.92, .72, Tall));
			Block->SetActorLocation(Foot + FVector(0, 0, (Part == 0 ? Height * .5 : Height - .03) * IceSimSpace::CmPerM));
			if (Plain)
			{
				UMaterialInstanceDynamic* M = UMaterialInstanceDynamic::Create(Plain, Block);
				M->SetVectorParameterValue(TEXT("Color"), Part == 0 ? FLinearColor(FColor(0xf2, 0xf4, 0xf6)) : PlaceColours[FMath::Clamp(Place - 1, 0, 2)]);
				C->SetMaterial(0, M);
			}
			PodiumBlocks.Add(Block);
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
	KissCentre = IceSimSpace::Point(Bench.State.Pos.X, Bench.State.Pos.Y);
	const auto Local = [this](double X, double Y, double Z) { return KissCentre + FVector(X, Z, Y) * IceSimSpace::CmPerM; };

	// The bench, padded and dark, under their pelvises; the board behind it with its name.
	FActorSpawnParameters Params;
	Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
	UStaticMesh* Cube = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cube.Cube"));
	UMaterialInterface* Plain = LoadObject<UMaterialInterface>(nullptr, TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"));
	const struct { FVector Size, At; FColor Colour; } Boxes[] = {
		{FVector(1.7, .5, .42), Local(0, .21, -.14), FColor(0x1f, 0x2a, 0x3a)},
		{FVector(2.8, .06, 1.6), Local(0, .8, -.75), FColor(0x2b, 0x3d, 0x5c)},
	};
	for (const auto& B : Boxes)
	{
		AStaticMeshActor* Prop = Cube ? GetWorld()->SpawnActor<AStaticMeshActor>(Params) : nullptr;
		if (!Prop) continue;
		Prop->SetMobility(EComponentMobility::Movable);
		Prop->GetStaticMeshComponent()->SetStaticMesh(Cube);
		// The engine's cube is a metre a side.
		Prop->SetActorScale3D(B.Size);
		Prop->SetActorLocation(B.At);
		if (Plain)
		{
			UMaterialInstanceDynamic* M = UMaterialInstanceDynamic::Create(Plain, Prop);
			M->SetVectorParameterValue(TEXT("Color"), FLinearColor(B.Colour));
			Prop->GetStaticMeshComponent()->SetMaterial(0, M);
		}
		KissProps.Add(Prop);
	}
	if (ATextRenderActor* Title = GetWorld()->SpawnActor<ATextRenderActor>(Params))
	{
		UTextRenderComponent* T = Title->GetTextRender();
		T->SetText(FText::FromString(TEXT("KISS & CRY")));
		T->SetWorldSize(31.f);
		T->SetHorizontalAlignment(EHTA_Center);
		T->SetVerticalAlignment(EVRTA_TextCenter);
		T->SetTextRenderColor(FColor(0xe9, 0xee, 0xf6));
		// A text render reads along its +X; yaw 90 turns it to the camera (+Y).
		Title->SetActorLocationAndRotation(Local(0, 1.35, -.715), FRotator(0, 90, 0));
		KissProps.Add(Title);
	}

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

void AIceRunGameMode::StepKissCry(float Dt)
{
	if (!bKissRunning) return;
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
	// Off the bench, onto the podium.
	ClearKissCry();
	bKissDone = true;
	BuildPodium();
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
