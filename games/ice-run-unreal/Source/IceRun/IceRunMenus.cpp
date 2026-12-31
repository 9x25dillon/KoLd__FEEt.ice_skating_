// The menus: every page of scripts/main.gd's overlay, as data the HUD draws.
// A page is rebuilt from the latest bridge snapshot whenever it changes; every
// action is a bridge op or a run start, so the career, training, wardrobe and
// plans live where they always have: in game/career.ts and game/atelier.ts,
// saved by host.mjs. The story is game/story.ts's, sent in the catalog.

#include "IceRunGameMode.h"
#include "IceRink.h"
#include "IceRun.h"
#include "IceSkater.h"
#include "IceShotCamera.h"
#include "IceRunPlayerController.h"
#include "Engine/Engine.h"
#include "GameFramework/GameUserSettings.h"
#include "Kismet/KismetSystemLibrary.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "Policies/PrettyJsonPrintPolicy.h"
#include "Components/AudioComponent.h"

using FMenuItem = AIceRunGameMode::FMenuItem;
using FMenuRow = AIceRunGameMode::FMenuRow;
using FMenuPage = AIceRunGameMode::FMenuPage;

namespace
{
	const TArray<TSharedPtr<FJsonValue>> NoValues;

	FString Str(const TSharedPtr<FJsonObject>& O, const TCHAR* Key)
	{
		FString V;
		return O.IsValid() && O->TryGetStringField(Key, V) ? V : FString();
	}

	double Num(const TSharedPtr<FJsonObject>& O, const TCHAR* Key, double Fallback = 0.0)
	{
		double V = Fallback;
		return O.IsValid() && O->TryGetNumberField(Key, V) ? V : Fallback;
	}

	TSharedPtr<FJsonObject> Obj(const TSharedPtr<FJsonObject>& O, const TCHAR* Key)
	{
		const TSharedPtr<FJsonObject>* Found = nullptr;
		return O.IsValid() && O->TryGetObjectField(Key, Found) ? *Found : nullptr;
	}

	const TArray<TSharedPtr<FJsonValue>>& Arr(const TSharedPtr<FJsonObject>& O, const TCHAR* Key)
	{
		const TArray<TSharedPtr<FJsonValue>>* Found = nullptr;
		return O.IsValid() && O->TryGetArrayField(Key, Found) ? *Found : NoValues;
	}

	TSharedPtr<FJsonObject> At(const TArray<TSharedPtr<FJsonValue>>& List, int32 I)
	{
		return List.IsValidIndex(I) && List[I].IsValid() && List[I]->Type == EJson::Object ? List[I]->AsObject() : nullptr;
	}

	/** A JSON object's keys, in the order they arrived (the catalog's elements are an object). */
	TArray<FString> Keys(const TSharedPtr<FJsonObject>& O)
	{
		TArray<FString> Out;
		if (O.IsValid())
		{
			// The key is an FString or a shared string, by engine build; both read through *.
			for (const auto& Pair : O->Values)
			{
				Out.Add(FString(*Pair.Key));
			}
		}
		return Out;
	}

	FLinearColor Swatch(const FString& Hex)
	{
		return FLinearColor::FromSRGBColor(FColor::FromHex(Hex));
	}

	FMenuItem Header(const FString& Label)
	{
		FMenuItem I;
		I.Label = Label;
		I.bHeader = true;
		I.bEnabled = false;
		return I;
	}

	FMenuItem Line(const FString& Label, const FString& Value, const FString& Detail, TFunction<void()> Accept, TFunction<void(int32)> Adjust = nullptr, bool bEnabled = true)
	{
		FMenuItem I;
		I.Label = Label;
		I.Value = Value;
		I.Detail = Detail;
		I.Accept = MoveTemp(Accept);
		I.Adjust = MoveTemp(Adjust);
		I.bEnabled = bEnabled;
		return I;
	}

	int32 Wrap(int32 V, int32 N) { return N <= 0 ? 0 : ((V % N) + N) % N; }

	/** Each mode's colour (IceRunModes.cpp has the same): career champagne, arcade coral, exhibition spotlight violet, creation teal. */
	FLinearColor ModeAccent(const FString& Mode)
	{
		if (Mode == TEXT("arcade")) return FLinearColor::FromSRGBColor(FColor(0xf0, 0x74, 0x62));
		if (Mode == TEXT("exhibition")) return FLinearColor::FromSRGBColor(FColor(0xae, 0x96, 0xf0));
		if (Mode == TEXT("creation")) return FLinearColor::FromSRGBColor(FColor(0x66, 0xd0, 0xc4));
		if (Mode == TEXT("circuit")) return FLinearColor::FromSRGBColor(FColor(0x3e, 0xf2, 0xff));
		if (Mode == TEXT("aurora")) return FLinearColor::FromSRGBColor(FColor(0x5b, 0xf2, 0xc8));
		return FLinearColor::FromSRGBColor(FColor(0xdb, 0xc2, 0x94));
	}

	/** The skater models tools/build_content.py imports, in main.gd's CHARACTERS order. */
	struct FCharacter { const TCHAR* Key; const TCHAR* Name; };
	const FCharacter Characters[] = {
		{TEXT("Athlete"), TEXT("Athlete")},
		{TEXT("Competition"), TEXT("Competition athlete")},
		{TEXT("Berserker"), TEXT("Black Berserker")},
		{TEXT("Violet"), TEXT("Original Violet")},
	};

	const TCHAR* const StatOrder[] = {TEXT("edgeControl"), TEXT("balance"), TEXT("spring"), TEXT("strength"), TEXT("stamina")};
}

// ── the stack ────────────────────────────────────────────────────────────────

void AIceRunGameMode::OpenMenu(const FString& PageId)
{
	bPaused = true;
	PageNotice.Reset();
	TickDebt = 0.0;
	PageStack = {TEXT("home")};
	FocusStack.Reset();
	MenuAt = 0;
	if (PageId != TEXT("home"))
	{
		PushPage(PageId);
		return;
	}
	RebuildPage();
	MoveFocus(0);
}

void AIceRunGameMode::CloseMenu()
{
	bPaused = false;
	TickDebt = 0.0;
	if (AIceRunPlayerController* PC = Player())
	{
		PC->ClearPending();
	}
}

void AIceRunGameMode::PushPage(const FString& PageId)
{
	PageNotice.Reset();
	FocusStack.Add(MenuAt);
	PageStack.Add(PageId);
	MenuAt = 0;
	RebuildPage();
	MoveFocus(0);
}

void AIceRunGameMode::PopPage()
{
	const FString Leaving = PageStack.Num() > 0 ? PageStack.Last() : FString();
	PageNotice.Reset();
	if (Leaving == TEXT("design"))
	{
		// Leaving the atelier without keeping: back into what you were wearing.
		WearCostume();
	}
	if (Leaving == TEXT("music"))
	{
		TSharedRef<FJsonObject> Close = MakeShared<FJsonObject>();
		Close->SetStringField(TEXT("action"), TEXT("close"));
		TimelineOp(Close);
		PreviewLeft = 0.0;
		if (Preview) Preview->Stop();
	}
	if (PageStack.Num() > 1)
	{
		PageStack.Pop();
		MenuAt = FocusStack.Num() > 0 ? FocusStack.Pop() : 0;
		RebuildPage();
		return;
	}
	if (RunLive())
	{
		CloseMenu();
	}
}

void AIceRunGameMode::RebuildPage()
{
	if (PageStack.Num() == 0)
	{
		PageStack = {TEXT("home")};
	}
	FMenuPage Next;
	BuildPage(PageStack.Last(), Next);
	MenuPage = MoveTemp(Next);
	MenuAt = FMath::Clamp(MenuAt, 0, FMath::Max(0, MenuPage.Items.Num() - 1));
	if (MenuPage.Items.IsValidIndex(MenuAt) && MenuPage.Items[MenuAt].bHeader)
	{
		MoveFocus(1);
	}
}

void AIceRunGameMode::MoveFocus(int32 By)
{
	const int32 N = MenuPage.Items.Num();
	if (N == 0)
	{
		return;
	}
	const int32 Step = By == 0 ? 1 : FMath::Sign(By);
	int32 I = By == 0 ? MenuAt : MenuAt + Step;
	for (int32 Tries = 0; Tries < N; ++Tries, I += Step)
	{
		const int32 W = Wrap(I, N);
		if (!MenuPage.Items[W].bHeader)
		{
			MenuAt = W;
			return;
		}
	}
}

void AIceRunGameMode::BuildPage(const FString& Id, FMenuPage& P)
{
	P.Id = Id;
	if (Id == TEXT("season")) BuildSeason(P);
	else if (Id == TEXT("event")) BuildEvent(P);
	else if (Id == TEXT("training")) BuildTraining(P);
	else if (Id == TEXT("style")) BuildStyle(P);
	else if (Id == TEXT("composer")) BuildComposer(P);
	else if (Id == TEXT("wardrobe")) BuildWardrobe(P);
	else if (Id == TEXT("design")) BuildDesign(P);
	else if (Id == TEXT("skates")) BuildSkates(P);
	else if (Id == TEXT("lessons")) BuildLessons(P);
	else if (Id == TEXT("settings")) BuildSettings(P);
	else if (Id == TEXT("result")) BuildResult(P);
	else if (Id == TEXT("music")) BuildMusic(P);
	else if (Id == TEXT("controller")) BuildController(P);
	else if (Id == TEXT("gallery")) BuildGallery(P);
	else if (Id == TEXT("arcade")) BuildArcade(P);
	else if (Id == TEXT("exhibition")) BuildExhibition(P);
	else if (Id == TEXT("creation")) BuildCreation(P);
	else if (Id == TEXT("create")) BuildCreate(P);
	else if (Id == TEXT("cast")) BuildCast(P);
	else if (Id == TEXT("showcase")) BuildShowcase(P);
	else if (Id == TEXT("dance")) BuildDance(P);
	else if (Id == TEXT("newcareer")) BuildNewCareer(P);
	else if (Id == TEXT("careerstyle")) BuildCareerStyle(P);
	else BuildHome(P);
	if (!PageNotice.IsEmpty())
	{
		P.Notes.Insert(TEXT("✕  ") + PageNotice, 0);
	}
}

void AIceRunGameMode::SendOp(const FString& Op, const TSharedRef<FJsonObject>& Payload)
{
	Bridge.Send(Op, Payload);
}

// ── data ─────────────────────────────────────────────────────────────────────

const TArray<TSharedPtr<FJsonValue>>& AIceRunGameMode::CatalogList(const TCHAR* Key) const
{
	return Arr(Catalog, Key);
}

TSharedPtr<FJsonObject> AIceRunGameMode::CareerObject() const
{
	return Latest.Raw.IsValid() ? Obj(Latest.Raw, TEXT("career")) : nullptr;
}

FString AIceRunGameMode::ElementTitle(const FString& Id) const
{
	const TSharedPtr<FJsonObject> E = Obj(Obj(Catalog, TEXT("elements")), *Id);
	return E.IsValid() ? Str(E, TEXT("title")) : Id;
}

TArray<TSharedPtr<FJsonObject>> AIceRunGameMode::Costumes() const
{
	TArray<TSharedPtr<FJsonObject>> Out;
	for (const TSharedPtr<FJsonValue>& V : CatalogList(TEXT("skins")))
	{
		Out.Add(V->AsObject());
	}
	for (const TSharedPtr<FJsonValue>& V : Arr(Obj(Latest.Raw, TEXT("wardrobe")), TEXT("skins")))
	{
		if (V.IsValid() && V->Type == EJson::Object)
		{
			Out.Add(V->AsObject());
		}
	}
	return Out;
}

void AIceRunGameMode::WearCostume()
{
	const TArray<TSharedPtr<FJsonObject>> List = Costumes();
	if (List.Num() == 0 || !Skater)
	{
		return;
	}
	CostumeIndex = Wrap(CostumeIndex, List.Num());
	Skater->ApplyCostume(List[CostumeIndex]);
	Skater->ApplySkates(SkatesLook);
}

// ── skates (game/skates.ts, through the bridge) ──────────────────────────────

void AIceRunGameMode::WearSkates()
{
	if (Skater)
	{
		Skater->ApplySkates(SkatesLook);
	}
}

void AIceRunGameMode::PickSkates(const TSharedPtr<FJsonObject>& Choice)
{
	SkatesChoice = Choice;
	TSharedRef<FJsonObject> Payload = MakeShared<FJsonObject>();
	Payload->SetObjectField(TEXT("choice"), Choice);
	SendOp(TEXT("skates"), Payload);
	SavePreferences();
}

void AIceRunGameMode::BuildSkates(FMenuPage& P)
{
	const TSharedPtr<FJsonObject> Cat = Obj(Catalog, TEXT("skates"));
	TSharedPtr<FJsonObject> Now = SkatesChoice.IsValid() ? MakeShared<FJsonObject>(*SkatesChoice) : MakeShared<FJsonObject>(*Obj(Cat, TEXT("default")));
	P.Title = TEXT("Skates");
	P.Subtitle = SkatesLook.IsValid() ? Str(SkatesLook, TEXT("name")) : FString(TEXT("Competition white"));
	P.Story = TEXT("Boots, blade and laces from a list. They change how the skates look and nothing else: the physics, the scores and the replays are the same in any pair. The first skater model draws no laces of its own, and the Black Berserker keeps his own boots.");
	const TArray<TSharedPtr<FJsonValue>>& Presets = Arr(Cat, TEXT("presets"));
	P.Items.Add(Line(TEXT("Named skates   ◀  ▶"), TEXT(""), SkatesLook.IsValid() ? Str(SkatesLook, TEXT("description")) : FString(),
		[this, Presets] { SkatesPreset++; if (Presets.Num() > 0) PickSkates(MakeShared<FJsonObject>(*Obj(At(Presets, Wrap(SkatesPreset, Presets.Num())), TEXT("choice")))); RebuildPage(); },
		[this, Presets](int32 By) { SkatesPreset += By; if (Presets.Num() > 0) PickSkates(MakeShared<FJsonObject>(*Obj(At(Presets, Wrap(SkatesPreset, Presets.Num())), TEXT("choice")))); RebuildPage(); }));
	static const TCHAR* PartKeys[5][2] = {{TEXT("boot"), TEXT("boots")}, {TEXT("finish"), TEXT("finishes")}, {TEXT("blade"), TEXT("blades")}, {TEXT("laces"), TEXT("laces")}, {TEXT("heel"), TEXT("heels")}};
	for (int32 K = 0; K < 5; ++K)
	{
		const FString Part = PartKeys[K][0];
		const TArray<TSharedPtr<FJsonValue>>& List = Arr(Cat, PartKeys[K][1]);
		int32 At0 = 0;
		for (int32 I = 0; I < List.Num(); ++I)
		{
			if (Str(List[I]->AsObject(), TEXT("id")) == Str(Now, *Part)) At0 = I;
		}
		const TSharedPtr<FJsonObject> Here = At(List, At0);
		FString Title;
		for (const TSharedPtr<FJsonValue>& V : Arr(Cat, TEXT("parts"))) if (Str(V->AsObject(), TEXT("id")) == Part) Title = Str(V->AsObject(), TEXT("title"));
		auto Step = [this, Now, Part, List](int32 By)
		{
			if (List.Num() == 0) return;
			int32 From = 0;
			for (int32 I = 0; I < List.Num(); ++I) if (Str(List[I]->AsObject(), TEXT("id")) == Str(Now, *Part)) From = I;
			TSharedRef<FJsonObject> Next = MakeShared<FJsonObject>(*Now);
			Next->SetStringField(Part, Str(List[Wrap(From + By, List.Num())]->AsObject(), TEXT("id")));
			PickSkates(Next);
			RebuildPage();
		};
		P.Items.Add(Line(FString::Printf(TEXT("%s   ◀  %s  ▶"), *Title, *Str(Here, TEXT("name"))), TEXT(""),
			Str(Here, TEXT("description")), [Step] { Step(1); }, Step));
	}
}

void AIceRunGameMode::LoadSkaterModel()
{
	CharacterIndex = Wrap(CharacterIndex, UE_ARRAY_COUNT(Characters));
	FString Path;
	FString Manifest;
	TSharedPtr<FJsonObject> Skaters;
	const FString ManifestPath = FPaths::Combine(FPaths::ProjectContentDir(), TEXT("Generated/skaters.json"));
	if (FFileHelper::LoadFileToString(Manifest, *ManifestPath) && FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Manifest), Skaters) && Skaters.IsValid())
	{
		Skaters->TryGetStringField(Characters[CharacterIndex].Key, Path);
	}
	if (!Path.IsEmpty() && Skater && Skater->LoadModel(Path))
	{
		ModelPath = Path;
		WearCostume();
	}
}

FString AIceRunGameMode::PreferencesPath() const
{
	return FPaths::ConvertRelativePathToFull(FPaths::Combine(FPaths::ProjectSavedDir(), TEXT("IceRun/preferences.json")));
}

void AIceRunGameMode::LoadPreferences()
{
	FString Text;
	TSharedPtr<FJsonObject> P;
	if (!FFileHelper::LoadFileToString(Text, *PreferencesPath()) || !FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Text), P) || !P.IsValid())
	{
		return;
	}
	bPrefsLoaded = true;
	FString Setup;
	if (P->TryGetStringField(TEXT("setup"), Setup))
	{
		SetupId = Setup == TEXT("none") ? FString() : Setup;
	}
	P->TryGetStringField(TEXT("steady"), SteadyChoice);
	FString Tier;
	if (P->TryGetStringField(TEXT("tier"), Tier) && (Tier.IsEmpty() || Tier == TEXT("club") || Tier == TEXT("novice") || Tier == TEXT("senior"))) TierChoice = Tier;
	bool bSavedEasy = false;
	if (P->TryGetBoolField(TEXT("easy"), bSavedEasy)) bEasy = bEasy || bSavedEasy;
	P->TryGetStringField(TEXT("danceStyle"), DanceStyle);
	double V = 0;
	if (P->TryGetNumberField(TEXT("assistance"), V)) Assistance = FMath::Clamp(V, .5, 1.0);
	if (P->TryGetNumberField(TEXT("floatingBest"), V) && V > 0.0 && V < 3600.0) FloatingBest = V;
	bool bSavedBestEasy = false;
	bFloatingBestEasy = FloatingBest > 0.0 && P->TryGetBoolField(TEXT("floatingBestEasy"), bSavedBestEasy) && bSavedBestEasy;
	if (P->TryGetNumberField(TEXT("profile"), V)) ProfileIndex = FMath::Clamp(int32(V), 0, 3);
	if (P->TryGetNumberField(TEXT("character"), V)) CharacterIndex = Wrap(int32(V), UE_ARRAY_COUNT(Characters));
	if (P->TryGetNumberField(TEXT("costume"), V)) CostumeIndex = FMath::Max(0, int32(V));
	// Optional: a save from before skates has none, and the bridge reads anything off the lists as today's look.
	const TSharedPtr<FJsonObject>* Skates = nullptr;
	if (P->TryGetObjectField(TEXT("skates"), Skates)) SkatesChoice = *Skates;
	if (P->TryGetNumberField(TEXT("track"), V)) TrackIndex = FMath::Max(0, int32(V));
	P->TryGetBoolField(TEXT("music"), bMusicOn);
	P->TryGetBoolField(TEXT("rumble"), bRumbleOn);
	FString Style;
	if (P->TryGetStringField(TEXT("style"), Style) && !Style.IsEmpty())
	{
		StyleId = Style;
	}
	P->TryGetBoolField(TEXT("flashes"), bFlashesEnabled);
	const TSharedPtr<FJsonObject>* Profile = nullptr;
	if (P->TryGetObjectField(TEXT("controllerProfile"), Profile))
	{
		ControllerProfile = *Profile;
	}
	double Paddles = 0.0;
	P->TryGetNumberField(TEXT("paddles"), Paddles);
	PaddleLayout = FMath::Clamp(int32(Paddles), 0, AIceRunPlayerController::PaddleLayer);
	TArray<FString> Ids;
	if (P->TryGetStringArrayField(TEXT("sequence"), Ids) && Ids.Num() <= 16)
	{
		Sequence = Ids;
	}
}

void AIceRunGameMode::SavePreferences() const
{
	if (bSmoke || bMenuTest || ShotTimes.Num() > 0)
	{
		return;
	}
	TSharedRef<FJsonObject> P = MakeShared<FJsonObject>();
	P->SetStringField(TEXT("setup"), SetupId.IsEmpty() ? TEXT("none") : SetupId);
	P->SetStringField(TEXT("steady"), SteadyChoice);
	P->SetStringField(TEXT("tier"), TierChoice);
	P->SetBoolField(TEXT("easy"), bEasy);
	P->SetStringField(TEXT("danceStyle"), DanceStyle);
	P->SetNumberField(TEXT("assistance"), Assistance);
	P->SetNumberField(TEXT("floatingBest"), FloatingBest);
	P->SetBoolField(TEXT("floatingBestEasy"), bFloatingBestEasy);
	P->SetNumberField(TEXT("profile"), ProfileIndex);
	P->SetNumberField(TEXT("character"), CharacterIndex);
	P->SetNumberField(TEXT("costume"), CostumeIndex);
	if (SkatesChoice.IsValid()) P->SetObjectField(TEXT("skates"), SkatesChoice);
	P->SetNumberField(TEXT("track"), TrackIndex);
	P->SetBoolField(TEXT("music"), bMusicOn);
	P->SetBoolField(TEXT("rumble"), bRumbleOn);
	P->SetStringField(TEXT("style"), StyleId);
	P->SetBoolField(TEXT("flashes"), bFlashesEnabled);
	if (ControllerProfile.IsValid())
	{
		P->SetObjectField(TEXT("controllerProfile"), ControllerProfile);
	}
	P->SetNumberField(TEXT("paddles"), PaddleLayout);
	TArray<TSharedPtr<FJsonValue>> Ids;
	for (const FString& Id : Sequence)
	{
		Ids.Add(MakeShared<FJsonValueString>(Id));
	}
	P->SetArrayField(TEXT("sequence"), Ids);
	FString Text;
	FJsonSerializer::Serialize(P, TJsonWriterFactory<TCHAR, TPrettyJsonPrintPolicy<TCHAR>>::Create(&Text));
	FFileHelper::SaveStringToFile(Text, *PreferencesPath());
}

// ── pages ────────────────────────────────────────────────────────────────────

void AIceRunGameMode::BuildHome(FMenuPage& P)
{
	P.Title = TEXT("EDGEWORK  ·  Ice Run");
	const TSharedPtr<FJsonObject> Steady = Obj(Latest.Raw, TEXT("steady"));
	P.Subtitle = FString::Printf(TEXT("%s   ·   steadying hand %s%s"), *SetupName(SetupId), *Str(Steady, TEXT("name")).ToLower(), bEasy ? TEXT("   ·   EASY") : TEXT(""));
	P.Story = TEXT("Your time on the ice. One rink, every edge, and a season to make your own.");
	if (RunLive() && Latest.Mode != TEXT("free"))
	{
		P.Items.Add(Line(TEXT("Continue"), Latest.Mode, TEXT("Back onto the ice, where you left it."), [this] { CloseMenu(); }));
		if (Replay.HasClip())
		{
			P.Items.Add(Line(TEXT("Instant replay"), TEXT("F9"), TEXT("The last highlight in slow motion, from the broadcast's cameras."), [this] { StartReplay(); }));
		}
		if (Obj(Latest.Raw, TEXT("tutorial")).IsValid())
		{
			P.Items.Add(Line(TEXT("Skip this step"), TEXT(""), TEXT("Earns no XP; the next step starts at once."), [this] { SendOp(TEXT("skipStep"), MakeShared<FJsonObject>()); CloseMenu(); }));
		}
		const TSharedPtr<FJsonObject>* Warm = nullptr;
		if (Latest.Raw.IsValid() && Latest.Raw->TryGetObjectField(TEXT("warmup"), Warm))
		{
			P.Items.Add(Line(TEXT("Skip the warm-up"), TEXT(""), TEXT("The group leaves the ice and your program starts."), [this] { SendOp(TEXT("endWarmup"), MakeShared<FJsonObject>()); CloseMenu(); }));
		}
		P.Items.Add(Line(TEXT("Photo mode"), TEXT("F12 saves"), TEXT("Hold the ice still and frame your own shot."), [this] { EnterPhotoMode(); }));
		P.Items.Add(Line(TEXT("Start it again"), TEXT(""), TEXT("From the first push."), [this] { StartRun(); CloseMenu(); }));
	}
	const TSharedPtr<FJsonObject> Career = CareerObject();
	const int32 Unlocked = int32(Num(Career, TEXT("unlocked")));
	const TSharedPtr<FJsonObject> Next = At(CatalogList(TEXT("events")), Unlocked);
	// game/modes.ts MODES: the career first, as the main game; each mode in its own colour.
	// Easy mode just above it (after Continue, which a paused run's cursor must land on).
	AddEasyLine(P);
	P.Items.Add(Header(TEXT("Play")));
	FMenuItem Season = Line(TEXT("The Season   ·   Career"), Str(Next, TEXT("title")), Num(Career, TEXT("seasonNumber")) >= 3 ? TEXT("The main game. The World season: two Grand Prix events, the Final, Continentals and Worlds.") : Num(Career, TEXT("seasonNumber")) >= 2 ? TEXT("The main game. The Nationals season: sectionals, two internationals, Nationals at the Coliseum and its gala.") : TEXT("The main game. Your first season: five events, a coach, and the skaters you'll be measured against. Train between them."), [this] { PushPage(TEXT("season")); });
	Season.Chip = ModeAccent(TEXT("career"));
	P.Items.Add(Season);
	for (const TSharedPtr<FJsonValue>& V : CatalogList(TEXT("modes")))
	{
		const TSharedPtr<FJsonObject> M = V->AsObject();
		const FString Id = Str(M, TEXT("id"));
		if (Id == TEXT("career")) continue;
		FMenuItem Item = Line(Str(M, TEXT("title")), Str(M, TEXT("tagline")), Str(M, TEXT("blurb")), [this, Id] { PushPage(Id); });
		Item.Chip = ModeAccent(Id);
		P.Items.Add(Item);
	}
	P.Items.Add(Line(TEXT("The skaters"), TEXT("their stories"), TEXT("Where everyone in the field comes from, and what it made of them."), [this] { PushPage(TEXT("cast")); }));
	P.Items.Add(Header(TEXT("More ice")));
	P.Items.Add(Line(TEXT("Lessons"), TEXT(""), TEXT("Trust the ice, the tutorial: balance, edges, getting where you mean to go, stops, the air. And a course for each setup's pad."), [this] { PushPage(TEXT("lessons")); }));
	P.Items.Add(Line(TEXT("The Composer"), FString::Printf(TEXT("%d phrases"), Sequence.Num()), TEXT("Build your own program, phrase by phrase, and skate it. Keep it in Creation to watch the computer skate it."), [this] { PushPage(TEXT("composer")); }));
	if (RunLive() && Latest.Mode == TEXT("free"))
	{
		P.Items.Add(Line(TEXT("Skate freely"), TEXT(""), TEXT("Quiet ice. No judges, no clock; the practice list follows along."), [this] { CloseMenu(); }));
		P.Items.Add(Line(TEXT("Photo mode"), TEXT("F12 saves"), TEXT("Hold the ice still and frame your own shot."), [this] { EnterPhotoMode(); }));
	}
	P.Items.Add(Line(TEXT("Pairs"), TEXT("with a partner"), TEXT("Skate with a partner the sim skates too: matching edges, hand in hand, a side-by-side spin, a supported lift, a final line together."),
		[this] { bPairsChallenge = false; StartMode(TEXT("pairs")); }));
	P.Items.Add(Line(TEXT("Pairs challenge"), TEXT("90 s"), TEXT("The pairs phrases against the clock."), [this] { bPairsChallenge = true; StartMode(TEXT("pairs")); }));
	P.Items.Add(Line(TEXT("Rookie gates"), TEXT(""), TEXT("A curved lane of eight gates and two foam bars to jump."), [this] { StartMode(TEXT("rookie")); }));
	P.Items.Add(Line(TEXT("Light course"), TEXT("90 s"), TEXT("Carve from light to light against the clock."), [this] { StartMode(TEXT("timed")); }));
	P.Items.Add(Line(TEXT("Floating rink"), FloatingBest > 0.0 ? FString::Printf(TEXT("best %.1f s%s"), FloatingBest, bFloatingBestEasy ? TEXT(" (Easy)") : TEXT("")) : FString(TEXT("8 beacons")), TEXT("The sheet tilts and turns under you, a few degrees, like a slow top: read the slope and reach the eight beacons in order."), [this] { StartMode(TEXT("floating")); }));
	P.Items.Add(Line(TEXT("Carving feel"), TEXT("figure eight · 30 s"), TEXT("Trace two 6 m circles on outside edges, left then right. Finished, clean figures tell the game which assist tier suits you."), [this] { StartMode(TEXT("carvefeel")); }));
	FMenuItem BusItem = Line(TEXT("The Silicon Bus"), TEXT("circuit board"), TEXT("Skate as an electrical charge across a live emerald-and-gold motherboard: collect bus charge across capacitors and copper pads into Voltage Overload."), [this] { StartMode(TEXT("circuit")); });
	BusItem.Chip = ModeAccent(TEXT("circuit"));
	P.Items.Add(BusItem);
	FMenuItem AuroraItem = Line(TEXT("Alaskan Aurora Night Lake"), TEXT("Northern Lights"), TEXT("Midnight black-glass ice beneath shimmering 3D ribbons of the Aurora Borealis: carve through eight star gates beside your hologram partner."), [this] { StartMode(TEXT("aurora")); });
	AuroraItem.Chip = ModeAccent(TEXT("aurora"));
	P.Items.Add(AuroraItem);
	P.Items.Add(Line(TEXT("The Glacier Fjord"), TEXT("Arctic sea-ice"), TEXT("Free skate before a towering calving blue-ice glacier wall, flanked by sheer granite fjord cliffs and three sculpted blue icebergs."), [this] { StartFreeVenue(TEXT("glacier-fjord")); }));
	P.Items.Add(Line(TEXT("The Obsidian Caldera"), TEXT("volcanic ice"), TEXT("Free skate on mirror-black volcanic crater ice ringed by hexagonal basalt cliffs, distant glowing magma fissures, and three basalt spires."), [this] { StartFreeVenue(TEXT("obsidian-caldera")); }));
	P.Items.Add(Line(TEXT("The Big Top Circus"), TEXT("three-ring show"), TEXT("Free skate beneath a crimson-and-cream striped Big Top canopy with carnival bunting lights, golden three-ring show ice, and three gilded circus pedestals."), [this] { StartFreeVenue(TEXT("big-top-circus")); }));
	P.Items.Add(Line(TEXT("AI on Ice Special"), TEXT("TV spectacular"), TEXT("Prime-time 'AI on Ice' broadcast special: neural token-grid mirror ice, overhead attention lattice, obsidian server monoliths, and three glowing tensor beacons."), [this] { StartFreeVenue(TEXT("ai-on-ice")); }));
	P.Items.Add(Line(TEXT("Water Treatment Works"), TEXT("dusk basin"), TEXT("Free skate in a frozen settling basin at dusk: concrete walls, overhead catwalk piers, mixer pylon, frozen aerator, and sodium floodlights."), [this] { StartFreeVenue(TEXT("water-treatment")); }));
	P.Items.Add(Line(TEXT("The Glacial Tarn"), TEXT("golden hour"), TEXT("Free skate on alpine black glass over deep glacial water, with three granite erratics and mountain ridges."), [this] { StartFreeVenue(TEXT("alpine-tarn")); }));
	const TArray<TSharedPtr<FJsonObject>> Worn = Costumes();
	P.Items.Add(Header(TEXT("You")));
	P.Items.Add(Line(TEXT("Wardrobe"), Worn.IsValidIndex(CostumeIndex) ? Str(Worn[CostumeIndex], TEXT("name")) : FString(), TEXT("Your skater, your costume, and an atelier for three of your own."), [this] { PushPage(TEXT("wardrobe")); }));
	P.Items.Add(Line(TEXT("Settings"), TEXT(""), TEXT("Setup, steadying hand, assistance, skater level, camera, display."), [this] { PushPage(TEXT("settings")); }));
	P.Items.Add(Line(TEXT("Quit"), TEXT(""), TEXT("The career saves as you skate."), [this]
	{
		if (AIceRunPlayerController* PC = Player())
		{
			UKismetSystemLibrary::QuitGame(this, PC, EQuitPreference::Quit, false);
		}
	}));
}

void AIceRunGameMode::BuildSeason(FMenuPage& P)
{
	const TSharedPtr<FJsonObject> Career = CareerObject();
	const TSharedPtr<FJsonObject> Story = Obj(Catalog, TEXT("story"));
	const TArray<TSharedPtr<FJsonValue>>& Events = CatalogList(TEXT("events"));
	const TArray<TSharedPtr<FJsonValue>>& Medals = CatalogList(TEXT("medals"));
	const TArray<TSharedPtr<FJsonValue>>& Chapters = Arr(Story, TEXT("chapters"));
	const int32 Unlocked = int32(Num(Career, TEXT("unlocked")));
	const int32 Weeks = int32(Num(Career, TEXT("weeks")));
	P.Title = TEXT("The Season");
	P.Subtitle = FString::Printf(TEXT("%d XP   ·   %d training weeks   ·   overall %.1f"), int32(Num(Career, TEXT("xp"))), Weeks, Num(Career, TEXT("overall")));
	const TArray<TSharedPtr<FJsonValue>>& Won = Arr(Career, TEXT("medals"));
	// game/story.ts: each season's opening until a medal is won in it (game/career.ts SEASONS).
	const int32 SeasonNow = FMath::Max(1, int32(Num(Career, TEXT("seasonNumber"))));
	auto SeasonOf = [&Events](int32 I) { const TSharedPtr<FJsonObject> E = At(Events, I); return E.IsValid() && E->HasField(TEXT("season")) ? int32(Num(E, TEXT("season"))) : 1; };
	bool bAny = false;
	for (int32 I = 0; I < Won.Num(); ++I) bAny |= SeasonOf(I) == SeasonNow && Won[I]->AsNumber() > 0;
	const TArray<TSharedPtr<FJsonValue>>& Seasons = Arr(Story, TEXT("seasons"));
	const TSharedPtr<FJsonObject> Season = Seasons.IsValidIndex(SeasonNow - 1) ? Seasons[SeasonNow - 1]->AsObject() : Obj(Story, TEXT("season"));
	P.Story = !bAny ? Str(Season, TEXT("opening")) : Str(At(Chapters, FMath::Min(Unlocked, Chapters.Num() - 1)), TEXT("before"));
	const TSharedPtr<FJsonObject> Coach = Obj(Story, TEXT("coach"));
	if (Coach.IsValid())
	{
		P.Notes.Add(FString::Printf(TEXT("%s, %s:"), *Str(Coach, TEXT("name")), *Str(Coach, TEXT("role"))));
	}
	for (const TSharedPtr<FJsonValue>& A : Arr(Career, TEXT("advice")))
	{
		P.Notes.Add(A->AsString());
	}
	auto SeasonTitle = [&Seasons](int32 N)
	{
		const FString Title = Seasons.IsValidIndex(N - 1) ? Str(Seasons[N - 1]->AsObject(), TEXT("title")) : FString();
		return Title.IsEmpty() ? FString::Printf(TEXT("Season %d"), N) : FString::Printf(TEXT("Season %d   ·   %s"), N, *Title);
	};
	const TArray<TSharedPtr<FJsonValue>>& Plans = Arr(Career, TEXT("plans"));
	const TArray<TSharedPtr<FJsonValue>>& Locks = Arr(Career, TEXT("locks"));
	for (int32 I = 0; I < Events.Num(); ++I)
	{
		const TSharedPtr<FJsonObject> E = At(Events, I);
		if (I == 0 || SeasonOf(I) != SeasonOf(I - 1)) P.Items.Add(Header(SeasonTitle(SeasonOf(I))));
		const int32 Medal = Won.IsValidIndex(I) ? int32(Won[I]->AsNumber()) : 0;
		const FString Lock = Locks.IsValidIndex(I) ? Locks[I]->AsString() : FString();
		TArray<FString> Program;
		const TArray<TSharedPtr<FJsonValue>>* Plan = nullptr;
		if (Plans.IsValidIndex(I) && Plans[I]->Type == EJson::Array)
		{
			Plan = &Plans[I]->AsArray();
		}
		for (const TSharedPtr<FJsonValue>& Id : Plan ? *Plan : Arr(E, TEXT("routine")))
		{
			Program.Add(ElementTitle(Id->AsString()));
		}
		const FString Detail = FString::Printf(TEXT("%s   ·   %d s\n%s%s"), *Str(E, TEXT("venue")), int32(Num(E, TEXT("seconds"))), *FString::Join(Program, TEXT(" → ")), Lock.IsEmpty() ? TEXT("") : *(TEXT("\n\n") + Lock));
		const FString Value = I > Unlocked ? FString(TEXT("locked")) : Medal > 0 && Medals.IsValidIndex(Medal) ? Medals[Medal]->AsString() : FString(TEXT("to skate"));
		P.Items.Add(Line(FString::Printf(TEXT("%02d   %s"), I + 1, *Str(E, TEXT("title"))), Value, Detail, [this, I] { FocusEvent = I; PushPage(TEXT("event")); }));
	}
	P.Items.Add(Header(TEXT("Between events")));
	P.Items.Add(Line(TEXT("Training"), FString::Printf(TEXT("%d weeks"), Weeks), TEXT("Raise your stats with XP, drill the jumps that have gone rusty, rest what the falls have worn. Each costs a week; a better medal buys two."), [this] { PushPage(TEXT("training")); }));
	const TSharedPtr<FJsonObject> Focus = At(CatalogList(TEXT("armFocus")), int32(Num(Career, TEXT("armFocus"))));
	P.Items.Add(Line(TEXT("Arm focus"), Str(Focus, TEXT("title")), TEXT("What your arms do most in competition: Function, Shared or Expression. Drills shrink the trade-off for the style you drill."), [this] { PushPage(TEXT("style")); }));
	{
		const int32 StyleNow = int32(Num(Career, TEXT("style"), -1));
		const TSharedPtr<FJsonObject> St = At(CatalogList(TEXT("styles")), StyleNow);
		P.Items.Add(Line(TEXT("Skating style"), St.IsValid() ? Str(St, TEXT("title")) : TEXT("none"), TEXT("Power, Finesse, Technician or Endurance (game/styles.ts): each gives and costs. A week of drills brings more of its benefit."), [this] { PushPage(TEXT("careerstyle")); }));
	}
	P.Items.Add(Line(TEXT("Create a skater for a new career →"), TEXT(""), TEXT("An origin, a body, a style, a costume. Your current career is kept in a dated file, never lost."), [this]
	{
		SheetSlot = -1;
		TSharedRef<FJsonObject> O = MakeShared<FJsonObject>();
		O->SetStringField(TEXT("action"), TEXT("drop"));
		SheetOp(O);
		PushPage(TEXT("create"));
	}));
	P.Items.Add(Line(TEXT("Lessons"), FString::Printf(TEXT("+%d XP a step"), int32(Num(Catalog, TEXT("lessonXp")))), TEXT("Each new lesson step you pass pays XP toward training."), [this] { PushPage(TEXT("lessons")); }));
	P.RowsTitle = FString::Printf(TEXT("Season %d standings"), SeasonNow);
	for (const TSharedPtr<FJsonValue>& V : Arr(Career, TEXT("season")))
	{
		const TSharedPtr<FJsonObject> R = V->AsObject();
		bool bYou = false;
		R->TryGetBoolField(TEXT("you"), bYou);
		P.Rows.Add({FString::FromInt(int32(Num(R, TEXT("place")))), Str(R, TEXT("name")), FString::FromInt(int32(Num(R, TEXT("points")))), bYou});
	}
}

void AIceRunGameMode::BuildEvent(FMenuPage& P)
{
	const TSharedPtr<FJsonObject> Career = CareerObject();
	const TSharedPtr<FJsonObject> E = At(CatalogList(TEXT("events")), FocusEvent);
	const TSharedPtr<FJsonObject> Chapter = At(Arr(Obj(Catalog, TEXT("story")), TEXT("chapters")), FocusEvent);
	const int32 Extra = int32(Num(Catalog, TEXT("planExtra"), 2));
	P.Title = Str(E, TEXT("title"));
	P.Subtitle = FString::Printf(TEXT("%s   ·   %d s"), *Str(E, TEXT("venue")), int32(Num(E, TEXT("seconds"))));
	P.Story = Str(Chapter, TEXT("before"));
	const TArray<TSharedPtr<FJsonValue>>& Locks = Arr(Career, TEXT("locks"));
	const FString Lock = Locks.IsValidIndex(FocusEvent) ? Locks[FocusEvent]->AsString() : FString();
	if (!Lock.IsEmpty())
	{
		P.Notes.Add(Lock);
	}
	P.Notes.Add(FString::Printf(TEXT("Your program must hold everything this event asks for, in any order, and up to %d more of your own. More to skate is more to score, and more to fall on."), Extra));
	TArray<FString> Required, Plan;
	for (const TSharedPtr<FJsonValue>& V : Arr(E, TEXT("routine"))) Required.Add(V->AsString());
	const TArray<TSharedPtr<FJsonValue>>& Plans = Arr(Career, TEXT("plans"));
	const bool bSaved = Plans.IsValidIndex(FocusEvent) && Plans[FocusEvent]->Type == EJson::Array;
	if (bSaved) for (const TSharedPtr<FJsonValue>& V : Plans[FocusEvent]->AsArray()) Plan.Add(V->AsString());
	else Plan = Required;
	auto Send = [this](const TArray<FString>& Next)
	{
		TSharedRef<FJsonObject> Payload = MakeShared<FJsonObject>();
		Payload->SetNumberField(TEXT("event"), FocusEvent);
		TArray<TSharedPtr<FJsonValue>> Ids;
		for (const FString& Id : Next) Ids.Add(MakeShared<FJsonValueString>(Id));
		Payload->SetArrayField(TEXT("plan"), Ids);
		SendOp(TEXT("plan"), Payload);
	};
	P.Items.Add(Header(TEXT("Your program")));
	TArray<FString> Left = Required;
	for (int32 I = 0; I < Plan.Num(); ++I)
	{
		const bool bRequired = Left.RemoveSingle(Plan[I]) > 0;
		const FString Hint = Str(Obj(Obj(Catalog, TEXT("elements")), *Plan[I]), TEXT("hint"));
		P.Items.Add(Line(FString::Printf(TEXT("%02d   %s%s"), I + 1, *ElementTitle(Plan[I]), bRequired ? TEXT("") : TEXT("   (yours)")), TEXT("◀ ▶ moves"),
			Hint + (bRequired ? TEXT("\n\nThe event asks for this one.") : TEXT("\n\nYour own: A takes it out.")),
			[Plan, I, bRequired, Send] { if (!bRequired) { TArray<FString> Next = Plan; Next.RemoveAt(I); Send(Next); } },
			[Plan, I, Send](int32 By) { const int32 J = I + By; if (Plan.IsValidIndex(J)) { TArray<FString> Next = Plan; Next.Swap(I, J); Send(Next); } }));
	}
	const TArray<FString> Ids = Keys(Obj(Catalog, TEXT("elements")));
	if (Plan.Num() < Required.Num() + Extra && Ids.Num() > 0)
	{
		const FString Pick = Ids[Wrap(AddPick, Ids.Num())];
		P.Items.Add(Line(FString::Printf(TEXT("+ Add   ◀  %s  ▶"), *ElementTitle(Pick)), TEXT(""), TEXT("Added before the closing pose, which ends the program (game/programplan.ts)."),
			[Plan, Pick, Send]
			{
				TArray<FString> Next = Plan;
				Next.Insert(Pick, Next.Num() > 0 && Next.Last() == TEXT("pose") ? Next.Num() - 1 : Next.Num());
				Send(Next);
			},
			[this](int32 By) { AddPick += By; RebuildPage(); }));
	}
	if (bSaved)
	{
		P.Items.Add(Line(TEXT("Use the event's own program"), TEXT(""), TEXT("Back to what the event asks for, nothing more."), [this]
		{
			TSharedRef<FJsonObject> Payload = MakeShared<FJsonObject>();
			Payload->SetNumberField(TEXT("event"), FocusEvent);
			Payload->SetField(TEXT("plan"), MakeShared<FJsonValueNull>());
			SendOp(TEXT("plan"), Payload);
		}));
	}
	const TArray<TSharedPtr<FJsonValue>>& Laid = Arr(Career, TEXT("timelines"));
	const bool bLaid = Laid.IsValidIndex(FocusEvent) && Laid[FocusEvent]->Type == EJson::Object;
	if (bLaid)
	{
		const TSharedPtr<FJsonObject> T = At(CatalogList(TEXT("tracks")), int32(Num(Laid[FocusEvent]->AsObject(), TEXT("track"))));
		P.Notes.Add(FString::Printf(TEXT("On its music: %s. It runs the full %d s, and each element has its bar. Changing the order above takes it off the music."), *Str(T, TEXT("title")), int32(Num(E, TEXT("seconds")))));
	}
	P.Items.Add(Line(bLaid ? TEXT("♪  Edit it on the music →") : TEXT("♪  Lay it on the music →"), TEXT(""), TEXT("Anchor each element to a bar of your music. Hitting your bar is shown, not scored."), [this]
	{
		TSharedRef<FJsonObject> Open = MakeShared<FJsonObject>();
		Open->SetStringField(TEXT("action"), TEXT("open"));
		TimelineOp(Open);
		PushPage(TEXT("music"));
	}));
	// CareerState.dances: this event's dance style, cycled best fit for its music first. Presentation only.
	{
		const TArray<TSharedPtr<FJsonValue>>& Dances = Arr(Career, TEXT("dances"));
		const TArray<TSharedPtr<FJsonValue>>& EventTracks = Arr(Career, TEXT("eventTracks"));
		const TArray<TSharedPtr<FJsonValue>>& Fits = CatalogList(TEXT("danceFits"));
		const int32 TrackAt = EventTracks.IsValidIndex(FocusEvent) ? int32(EventTracks[FocusEvent]->AsNumber()) : -1;
		if (Dances.IsValidIndex(FocusEvent) && Fits.IsValidIndex(TrackAt))
		{
			const TArray<TSharedPtr<FJsonValue>> Ranked = Fits[TrackAt]->AsArray();
			const TArray<TSharedPtr<FJsonValue>>& Styles = Arr(Obj(Catalog, TEXT("motion")), TEXT("styles"));
			auto StyleName = [&Styles](const FString& Id) -> FString
			{
				for (const TSharedPtr<FJsonValue>& S : Styles) if (Str(S->AsObject(), TEXT("id")) == Id) return Str(S->AsObject(), TEXT("name"));
				return TEXT("None");
			};
			const FString Own = Dances[FocusEvent]->Type == EJson::String ? Dances[FocusEvent]->AsString() : FString();
			const FString Worn = Own.IsEmpty() ? DanceStyle : Own;
			int32 Now = 0;
			FString Fit;
			TArray<FString> Best;
			for (int32 I = 0; I < Ranked.Num(); ++I)
			{
				const FString Id = Str(Ranked[I]->AsObject(), TEXT("id"));
				const int32 Pct = FMath::RoundToInt(Num(Ranked[I]->AsObject(), TEXT("fit")) * 100);
				if (Id == Own) Now = I + 1;
				if (Id == Worn) Fit = FString::Printf(TEXT("   ·   suits %d%%"), Pct);
				if (I < 3) Best.Add(FString::Printf(TEXT("%s %d%%"), *StyleName(Id), Pct));
			}
			const FString Shown = Own.IsEmpty() ? FString::Printf(TEXT("Settings (%s)"), *StyleName(DanceStyle)) : StyleName(Own);
			const FString TrackTitle = Str(At(CatalogList(TEXT("tracks")), TrackAt), TEXT("title"));
			auto StepDance = [this, Ranked, Now](int32 By)
			{
				const int32 Next = Wrap(Now + By, Ranked.Num() + 1);
				TSharedRef<FJsonObject> Payload = MakeShared<FJsonObject>();
				Payload->SetNumberField(TEXT("event"), FocusEvent);
				if (Next == 0) Payload->SetField(TEXT("style"), MakeShared<FJsonValueNull>());
				else Payload->SetStringField(TEXT("style"), Str(Ranked[Next - 1]->AsObject(), TEXT("id")));
				SendOp(TEXT("careerDance"), Payload);
			};
			P.Items.Add(Line(FString::Printf(TEXT("Dance   ◀  %s%s  ▶"), *Shown, *Fit), TEXT(""),
				FString::Printf(TEXT("The arms between elements; never in the air or a spin. Shown, not scored. Best for %s: %s."), *TrackTitle, *FString::Join(Best, TEXT(", "))),
				[StepDance] { StepDance(1); }, [StepDance](int32 By) { StepDance(By); }));
		}
	}
	P.Items.Add(Line(TEXT("Skate this program →"), TEXT(""), Lock.IsEmpty() ? TEXT("Every career program runs its full time. Gold: no falls. Silver: at most two. Bronze: finish.") : Lock,
		[this] { StartMode(TEXT("career"), FocusEvent); }, nullptr, Lock.IsEmpty()));
	P.RowsTitle = TEXT("The field  ·  they don't decide your medal");
	const TArray<TSharedPtr<FJsonValue>>& Field = Arr(Career, TEXT("field"));
	if (Field.IsValidIndex(FocusEvent))
	{
		for (const TSharedPtr<FJsonValue>& V : Field[FocusEvent]->AsArray())
		{
			const TSharedPtr<FJsonObject> R = V->AsObject();
			bool bYou = false;
			R->TryGetBoolField(TEXT("you"), bYou);
			P.Rows.Add({FString::FromInt(int32(Num(R, TEXT("place")))), Str(R, TEXT("name")), FString::Printf(TEXT("%.2f"), Num(R, TEXT("score"))), bYou});
		}
	}
}

void AIceRunGameMode::BuildTraining(FMenuPage& P)
{
	const TSharedPtr<FJsonObject> Career = CareerObject();
	const TSharedPtr<FJsonObject> Titles = Obj(Obj(Catalog, TEXT("story")), TEXT("statTitles"));
	const int32 Xp = int32(Num(Career, TEXT("xp")));
	const int32 Weeks = int32(Num(Career, TEXT("weeks")));
	P.Title = TEXT("Training");
	P.Subtitle = FString::Printf(TEXT("%d XP   ·   %d weeks left   ·   overall %.1f"), Xp, Weeks, Num(Career, TEXT("overall")));
	P.Story = TEXT("Each costs a week. A jump family you don't drill between events goes rusty, and a rusty jump is harder to land. Every fall costs your body something; enough of it becomes an injury, and a week's rest wins it back.");
	for (const TSharedPtr<FJsonValue>& A : Arr(Career, TEXT("advice"))) P.Notes.Add(A->AsString());
	P.Items.Add(Header(TEXT("Stats   ·   XP and a week each")));
	const TSharedPtr<FJsonObject> Stats = Obj(Career, TEXT("stats"));
	const TSharedPtr<FJsonObject> Costs = Obj(Career, TEXT("costs"));
	for (const TCHAR* Stat : StatOrder)
	{
		const int32 Value = int32(Num(Stats, Stat));
		const int32 Cost = int32(Num(Costs, Stat));
		const FString Title = Str(Titles, Stat).IsEmpty() ? FString(Stat) : Str(Titles, Stat);
		const bool bCan = Xp >= Cost && Value < 100 && Weeks >= 1;
		const FString Why = Value >= 100 ? TEXT("At its peak.") : Weeks < 1 ? TEXT("No weeks left: a better medal buys two.") : Xp < Cost ? FString::Printf(TEXT("Needs %d XP; you have %d."), Cost, Xp) : FString::Printf(TEXT("Raise it to %d for %d XP and a week."), Value + 1, Cost);
		P.Items.Add(Line(Title, FString::Printf(TEXT("%d → %d   ·   %d XP"), Value, Value + 1, Cost), Why, [this, Stat]
		{
			TSharedRef<FJsonObject> Payload = MakeShared<FJsonObject>();
			Payload->SetStringField(TEXT("stat"), Stat);
			SendOp(TEXT("train"), Payload);
		}, nullptr, bCan));
	}
	P.Items.Add(Header(TEXT("Jump families   ·   rust")));
	const TSharedPtr<FJsonObject> Rust = Obj(Career, TEXT("rust"));
	for (const TSharedPtr<FJsonValue>& V : CatalogList(TEXT("families")))
	{
		const TSharedPtr<FJsonObject> F = V->AsObject();
		const FString Id = Str(F, TEXT("id"));
		P.Items.Add(Line(Str(F, TEXT("title")), FString::Printf(TEXT("rust %d%%   ·   drill 1 week"), FMath::RoundToInt32(Num(Rust, *Id) * 100.0)), Str(F, TEXT("blurb")), [this, Id]
		{
			TSharedRef<FJsonObject> Payload = MakeShared<FJsonObject>();
			Payload->SetStringField(TEXT("family"), Id);
			SendOp(TEXT("drill"), Payload);
		}, nullptr, Weeks >= 1));
	}
	P.Items.Add(Header(TEXT("Your body   ·   wear")));
	const TSharedPtr<FJsonObject> Wear = Obj(Career, TEXT("wear"));
	const TSharedPtr<FJsonObject> Injured = Obj(Career, TEXT("injured"));
	for (const TSharedPtr<FJsonValue>& V : CatalogList(TEXT("bodyRegions")))
	{
		const TSharedPtr<FJsonObject> R = V->AsObject();
		const FString Id = Str(R, TEXT("id"));
		bool bHurt = false;
		if (Injured.IsValid()) Injured->TryGetBoolField(Id, bHurt);
		const double Worn = Num(Wear, *Id);
		P.Items.Add(Line(bHurt ? Str(R, TEXT("injury")) : Str(R, TEXT("title")), bHurt ? FString(TEXT("injured   ·   rest 1 week")) : FString::Printf(TEXT("wear %d%%   ·   rest 1 week"), FMath::RoundToInt32(Worn * 100.0)), Str(R, TEXT("blurb")), [this, Id]
		{
			TSharedRef<FJsonObject> Payload = MakeShared<FJsonObject>();
			Payload->SetStringField(TEXT("region"), Id);
			SendOp(TEXT("rest"), Payload);
		}, nullptr, Weeks >= 1 && Worn > 0.0));
	}
}

void AIceRunGameMode::BuildStyle(FMenuPage& P)
{
	const TSharedPtr<FJsonObject> Career = CareerObject();
	const int32 Focus = int32(Num(Career, TEXT("armFocus")));
	const TArray<TSharedPtr<FJsonValue>>& Best = Arr(Career, TEXT("armBest"));
	// game/easy.ts: a drill best set on Easy mode is marked (the owner, 2026-12-18).
	const TArray<TSharedPtr<FJsonValue>>& BestEasy = Arr(Career, TEXT("armBestEasy"));
	const TArray<TSharedPtr<FJsonValue>>& Tiers = CatalogList(TEXT("armFocus"));
	P.Title = TEXT("Skating style");
	P.Subtitle = TEXT("What your arms do most in competition");
	P.Story = TEXT("Function keeps the arms working for balance; Expression lets them carry the program, and the panel sees it in Presentation, with less to catch an edge with. Shared is half and half. Drills shrink the trade-off for the style you drill; free skate and every other mode have both.");
	for (int32 I = 0; I < Tiers.Num(); ++I)
	{
		const TSharedPtr<FJsonObject> T = Tiers[I]->AsObject();
		P.Items.Add(Line(FString::Printf(TEXT("%s%s"), I == Focus ? TEXT("● ") : TEXT(""), *Str(T, TEXT("title"))), Best.IsValidIndex(I) ? FString::Printf(TEXT("drill best %d%s"), int32(Best[I]->AsNumber()), BestEasy.IsValidIndex(I) && BestEasy[I]->AsBool() ? TEXT(" (Easy)") : TEXT("")) : FString(), Str(T, TEXT("blurb")), [this, I]
		{
			TSharedRef<FJsonObject> Payload = MakeShared<FJsonObject>();
			Payload->SetNumberField(TEXT("focus"), I);
			SendOp(TEXT("armFocus"), Payload);
		}));
	}
	const TSharedPtr<FJsonObject> Chosen = At(Tiers, Focus);
	P.Items.Add(Line(FString::Printf(TEXT("Drill %s"), *Str(Chosen, TEXT("title"))), TEXT("45 s"), TEXT("The drill calls a line and scores how your arms hold it. A new best gives up less of the trade-off."), [this] { StartMode(TEXT("armdrill")); }));
}

void AIceRunGameMode::BuildComposer(FMenuPage& P)
{
	P.Title = TEXT("The Composer");
	P.Subtitle = FString::Printf(TEXT("%d of 16 phrases"), Sequence.Num());
	P.Story = TEXT("Author an ordered program: add phrases, move them, take them out, then skate it on the ice. A rehearsal lasts up to three minutes, and it earns no career XP.");
	P.Items.Add(Header(TEXT("Your program")));
	for (int32 I = 0; I < Sequence.Num(); ++I)
	{
		P.Items.Add(Line(FString::Printf(TEXT("%02d   %s"), I + 1, *ElementTitle(Sequence[I])), TEXT("◀ ▶ moves"), Str(Obj(Obj(Catalog, TEXT("elements")), *Sequence[I]), TEXT("hint")) + TEXT("\n\nA takes it out."),
			[this, I] { Sequence.RemoveAt(I); SavePreferences(); RebuildPage(); },
			[this, I](int32 By) { const int32 J = I + By; if (Sequence.IsValidIndex(J)) { Sequence.Swap(I, J); MenuAt += By; SavePreferences(); RebuildPage(); } }));
	}
	const TArray<FString> Ids = Keys(Obj(Catalog, TEXT("elements")));
	if (Sequence.Num() < 16 && Ids.Num() > 0)
	{
		const FString Pick = Ids[Wrap(AddPick, Ids.Num())];
		P.Items.Add(Line(FString::Printf(TEXT("+ Add   ◀  %s  ▶"), *ElementTitle(Pick)), TEXT(""), Str(Obj(Obj(Catalog, TEXT("elements")), *Pick), TEXT("hint")),
			[this, Pick] { Sequence.Add(Pick); SavePreferences(); RebuildPage(); },
			[this](int32 By) { AddPick += By; RebuildPage(); }));
	}
	P.Items.Add(Line(TEXT("Skate this program →"), TEXT(""), TEXT("On the ice, in this order."), [this] { StartMode(TEXT("composer")); }, nullptr, Sequence.Num() > 0));
	if (Sequence.Num() > 0)
	{
		P.Items.Add(Line(TEXT("Clear it"), TEXT(""), TEXT("Start an empty program."), [this] { Sequence.Reset(); SavePreferences(); RebuildPage(); }));
	}
}

void AIceRunGameMode::BuildWardrobe(FMenuPage& P)
{
	const TArray<TSharedPtr<FJsonObject>> List = Costumes();
	const TSharedPtr<FJsonObject> Atelier = Obj(Catalog, TEXT("atelier"));
	const TSharedPtr<FJsonObject> Wardrobe = Obj(Latest.Raw, TEXT("wardrobe"));
	const int32 Presets = CatalogList(TEXT("skins")).Num();
	CostumeIndex = Wrap(CostumeIndex, FMath::Max(1, List.Num()));
	P.Title = TEXT("Wardrobe");
	P.Subtitle = FString::Printf(TEXT("%s   ·   %s"), Characters[Wrap(CharacterIndex, UE_ARRAY_COUNT(Characters))].Name, List.IsValidIndex(CostumeIndex) ? *Str(List[CostumeIndex], TEXT("name")) : TEXT(""));
	P.Story = TEXT("The skater in front of you wears every change as you make it. Costumes recolour the athletes; the Black Berserker keeps its own look.");
	P.Items.Add(Line(FString::Printf(TEXT("Skater   ◀  %s  ▶"), Characters[Wrap(CharacterIndex, UE_ARRAY_COUNT(Characters))].Name), TEXT(""), TEXT("Four models, one skeleton: every one is posed from the same physics."),
		[this] { CharacterIndex++; LoadSkaterModel(); SavePreferences(); RebuildPage(); },
		[this](int32 By) { CharacterIndex += By; LoadSkaterModel(); SavePreferences(); RebuildPage(); }));
	{
		// game/choreo.ts: how she moves, in every mode: the arms' vocabulary, the exits' flourishes, the bow.
		const TArray<TSharedPtr<FJsonValue>>& Styles = CatalogList(TEXT("choreoStyles"));
		int32 Picked = 0;
		for (int32 I = 0; I < Styles.Num(); ++I) if (Str(At(Styles, I), TEXT("id")) == StyleId) Picked = I;
		const TSharedPtr<FJsonObject> Now = At(Styles, Picked);
		auto Move = [this, Picked, Count = Styles.Num()](int32 By)
		{
			const TSharedPtr<FJsonObject> Next = At(CatalogList(TEXT("choreoStyles")), Wrap(Picked + By, FMath::Max(1, Count)));
			if (!Next.IsValid()) return;
			StyleId = Str(Next, TEXT("id"));
			SavePreferences();
			Configure();
			// A taste of it at once: the style's first phrase on the showcase skater.
			TSharedRef<FJsonObject> O = MakeShared<FJsonObject>();
			O->SetStringField(TEXT("what"), TEXT("phrase"));
			PreviewChoreo(O);
			RebuildPage();
		};
		P.Items.Add(Line(FString::Printf(TEXT("Style of movement   ◀  %s  ▶"), *Str(Now, TEXT("title"))), TEXT(""), Str(Now, TEXT("blurb")),
			[Move] { Move(1); }, [Move](int32 By) { Move(By); }));
		P.Items.Add(Line(TEXT("Movement gallery →"), TEXT(""), TEXT("Every arm phrase, landing, fall, rise and bow she has, danced on demand."), [this] { PushPage(TEXT("gallery")); }));
	}
	// Presets are grouped by game/appearance.ts COLLECTIONS (a "collection" field); kept designs are "Yours".
	auto GroupOf = [](const TSharedPtr<FJsonObject>& Skin)
	{
		FString Group;
		return Skin.IsValid() && Skin->TryGetStringField(TEXT("collection"), Group) ? Group : FString(TEXT("Yours"));
	};
	const FString NowGroup = List.IsValidIndex(CostumeIndex) ? GroupOf(List[CostumeIndex]) : FString();
	// Moves to the next costume inside the current collection, wrapping.
	auto StepIn = [this, GroupOf](int32 By)
	{
		const TArray<TSharedPtr<FJsonObject>> All = Costumes();
		if (All.Num() == 0) return;
		const FString Group = GroupOf(All[Wrap(CostumeIndex, All.Num())]);
		TArray<int32> Members;
		for (int32 I = 0; I < All.Num(); ++I) if (GroupOf(All[I]) == Group) Members.Add(I);
		const int32 At = Members.IndexOfByKey(Wrap(CostumeIndex, All.Num()));
		CostumeIndex = Members[Wrap(At + By, Members.Num())];
		WearCostume(); SavePreferences(); RebuildPage();
	};
	// Jumps to the first costume of the next collection, in the order the catalogue lists them.
	auto StepGroup = [this, GroupOf](int32 By)
	{
		const TArray<TSharedPtr<FJsonObject>> All = Costumes();
		if (All.Num() == 0) return;
		TArray<FString> Groups;
		for (const TSharedPtr<FJsonObject>& S : All) Groups.AddUnique(GroupOf(S));
		const int32 At = Groups.IndexOfByKey(GroupOf(All[Wrap(CostumeIndex, All.Num())]));
		const FString Next = Groups[Wrap(At + By, Groups.Num())];
		for (int32 I = 0; I < All.Num(); ++I) if (GroupOf(All[I]) == Next) { CostumeIndex = I; break; }
		WearCostume(); SavePreferences(); RebuildPage();
	};
	P.Items.Add(Line(FString::Printf(TEXT("Collection   ◀  %s  ▶"), *NowGroup), TEXT(""), TEXT("Costumes come in collections; the kept designs of your own are under Yours."),
		[StepGroup] { StepGroup(1); }, [StepGroup](int32 By) { StepGroup(By); }));
	P.Items.Add(Line(FString::Printf(TEXT("Costume   ◀  %s  ▶"), List.IsValidIndex(CostumeIndex) ? *Str(List[CostumeIndex], TEXT("name")) : TEXT("")), TEXT(""),
		List.IsValidIndex(CostumeIndex) ? Str(List[CostumeIndex], TEXT("description")) : FString(),
		[StepIn] { StepIn(1); }, [StepIn](int32 By) { StepIn(By); }));
	P.Items.Add(Line(TEXT("Skates   →"), SkatesLook.IsValid() ? Str(SkatesLook, TEXT("name")) : FString(), TEXT("Boot colour and finish, blade, laces and heel, from a list. Looks only."), [this] { PushPage(TEXT("skates")); }));
	P.Items.Add(Header(TEXT("Atelier   ·   costumes of your own")));
	const TArray<TSharedPtr<FJsonValue>>& Skins = Arr(Wardrobe, TEXT("skins"));
	const TArray<TSharedPtr<FJsonValue>>& Designs = Arr(Wardrobe, TEXT("designs"));
	const TArray<TSharedPtr<FJsonValue>>& Starts = Arr(Atelier, TEXT("starts"));
	const int32 Slots = int32(Num(Atelier, TEXT("maxDesigns"), 3));
	int32 Made = 0;
	for (int32 Slot = 0; Slot < Slots; ++Slot)
	{
		const TSharedPtr<FJsonObject> Skin = At(Skins, Slot);
		if (!Skin.IsValid())
		{
			const TSharedPtr<FJsonObject> From = At(Starts, Wrap(DesignStart, Starts.Num()));
			P.Items.Add(Line(FString::Printf(TEXT("Slot %d   ·   empty"), Slot + 1), FString::Printf(TEXT("start from ◀ %s ▶"), *Str(From, TEXT("name"))), TEXT("Make a costume of your own from the atelier's swatches, starting from a preset."),
				[this, Slot, From]
				{
					DesignSlot = Slot;
					Design = MakeShared<FJsonObject>(*From);
					PushPage(TEXT("design"));
					TSharedRef<FJsonObject> Payload = MakeShared<FJsonObject>();
					Payload->SetObjectField(TEXT("design"), Design);
					SendOp(TEXT("dress"), Payload);
				},
				[this](int32 By) { DesignStart += By; RebuildPage(); }));
			continue;
		}
		const bool bWearing = CostumeIndex == Presets + Made;
		const TSharedPtr<FJsonObject> Saved = At(Designs, Slot);
		P.Items.Add(Line(FString::Printf(TEXT("Slot %d   ·   %s"), Slot + 1, *Str(Skin, TEXT("name"))), bWearing ? TEXT("wearing") : TEXT(""), Str(Skin, TEXT("description")) + TEXT("\n\nA to change it."),
			[this, Slot, Saved]
			{
				if (!Saved.IsValid()) return;
				DesignSlot = Slot;
				Design = MakeShared<FJsonObject>(*Saved);
				PushPage(TEXT("design"));
				TSharedRef<FJsonObject> Payload = MakeShared<FJsonObject>();
				Payload->SetObjectField(TEXT("design"), Design);
				SendOp(TEXT("dress"), Payload);
			}));
		++Made;
	}
}

void AIceRunGameMode::BuildDesign(FMenuPage& P)
{
	const TSharedPtr<FJsonObject> Atelier = Obj(Catalog, TEXT("atelier"));
	P.Title = FString::Printf(TEXT("Atelier   ·   slot %d"), DesignSlot + 1);
	P.Subtitle = Str(Design, TEXT("name"));
	P.Story = TEXT("Every choice is a swatch from the list, and the skater wears it as you choose. B leaves without keeping it.");
	if (!Design.IsValid())
	{
		return;
	}
	auto Dress = [this]
	{
		TSharedRef<FJsonObject> Payload = MakeShared<FJsonObject>();
		Payload->SetObjectField(TEXT("design"), Design);
		SendOp(TEXT("dress"), Payload);
		RebuildPage();
	};
	auto Cycle = [this, Dress](const FString& Key, const TArray<TSharedPtr<FJsonValue>>& List, int32 By)
	{
		int32 Now = 0;
		for (int32 I = 0; I < List.Num(); ++I) if (Str(List[I]->AsObject(), TEXT("id")) == Str(Design, *Key)) Now = I;
		Design->SetStringField(Key, Str(At(List, Wrap(Now + By, List.Num())), TEXT("id")));
		Dress();
	};
	for (const TSharedPtr<FJsonValue>& V : Arr(Atelier, TEXT("parts")))
	{
		const TSharedPtr<FJsonObject> Part = V->AsObject();
		const FString Id = Str(Part, TEXT("id"));
		const TArray<TSharedPtr<FJsonValue>> Swatches = Arr(Part, TEXT("swatches"));
		TSharedPtr<FJsonObject> Now;
		for (const TSharedPtr<FJsonValue>& S : Swatches) if (Str(S->AsObject(), TEXT("id")) == Str(Design, *Id)) Now = S->AsObject();
		FMenuItem Item = Line(Str(Part, TEXT("title")), FString::Printf(TEXT("◀  %s  ▶"), *Str(Now, TEXT("name"))), TEXT("◀ ▶ through the swatches."),
			[Cycle, Id, Swatches] { Cycle(Id, Swatches, 1); },
			[Cycle, Id, Swatches](int32 By) { Cycle(Id, Swatches, By); });
		if (Now.IsValid()) Item.Chip = Swatch(Str(Now, TEXT("hex")));
		P.Items.Add(Item);
	}
	for (const TCHAR* Key : {TEXT("fabric"), TEXT("crystals")})
	{
		const TArray<TSharedPtr<FJsonValue>> List = Arr(Atelier, FString(Key) == TEXT("fabric") ? TEXT("fabrics") : TEXT("crystals"));
		TSharedPtr<FJsonObject> Now;
		for (const TSharedPtr<FJsonValue>& S : List) if (Str(S->AsObject(), TEXT("id")) == Str(Design, Key)) Now = S->AsObject();
		const FString K = Key;
		P.Items.Add(Line(K == TEXT("fabric") ? TEXT("Fabric") : TEXT("Crystals"), FString::Printf(TEXT("◀  %s  ▶"), *Str(Now, TEXT("name"))), Str(Now, TEXT("description")),
			[Cycle, K, List] { Cycle(K, List, 1); },
			[Cycle, K, List](int32 By) { Cycle(K, List, By); }));
	}
	P.Items.Add(Line(TEXT("Keep it"), TEXT(""), TEXT("Saved to this slot, and worn now."), [this]
	{
		TSharedRef<FJsonObject> Payload = MakeShared<FJsonObject>();
		Payload->SetNumberField(TEXT("slot"), DesignSlot);
		Payload->SetObjectField(TEXT("design"), Design);
		SendOp(TEXT("design"), Payload);
		// Worn once the wardrobe comes back with it (OnReply "design").
		PendingWearSlot = DesignSlot;
		PageStack.Pop();
		MenuAt = FocusStack.Num() > 0 ? FocusStack.Pop() : 0;
		RebuildPage();
	}));
	P.Items.Add(Line(TEXT("Leave without keeping"), TEXT(""), TEXT("Back to the wardrobe, in what you were wearing."), [this] { PopPage(); }));
}

void AIceRunGameMode::BuildLessons(FMenuPage& P)
{
	P.Title = TEXT("Lessons");
	P.Subtitle = SetupName(SetupId);
	P.Story = TEXT("Trust the ice is skating itself, in your setup's words: stand still on something that moves, then edges, getting where you mean to go, stops, and only then the air. Each setup's own course teaches that pad.");
	P.Items.Add(Line(TEXT("Trust the ice"), FString::Printf(TEXT("%d steps"), int32(Num(Catalog, TEXT("trustSteps")))), TEXT("Balance, edges, travel, stops and the air, on any setup."), [this] { StartLesson(TEXT("trust"), FString()); }));
	P.Items.Add(Header(TEXT("Natural ice & compulsory school figures")));
	for (const TSharedPtr<FJsonValue>& V : CatalogList(TEXT("courses")))
	{
		const TSharedPtr<FJsonObject> C = V->AsObject();
		const FString Id = Str(C, TEXT("id"));
		if (Id != TEXT("glacial-tarn") && Id != TEXT("school-figures"))
		{
			continue;
		}
		TArray<FString> Fits;
		C->TryGetStringArrayField(TEXT("setups"), Fits);
		const bool bMine = Fits.Contains(SetupId);
		const FString Needed = bMine || Fits.Num() == 0 ? FString() : Fits[0];
		P.Items.Add(Line(FString::Printf(TEXT("%s%s"), bMine ? TEXT("● ") : TEXT(""), *Str(C, TEXT("title"))), Needed.IsEmpty() ? FString() : FString::Printf(TEXT("on %s"), *SetupName(Needed)),
			Str(C, TEXT("blurb")) + (Needed.IsEmpty() ? FString() : FString::Printf(TEXT("\n\nStarting it makes %s your setup."), *SetupName(Needed))),
			[this, Id, Needed] { StartLesson(Id, Needed); }));
	}
	P.Items.Add(Header(TEXT("A course for each pad")));
	for (const TSharedPtr<FJsonValue>& V : CatalogList(TEXT("courses")))
	{
		const TSharedPtr<FJsonObject> C = V->AsObject();
		const FString Id = Str(C, TEXT("id"));
		if (Id == TEXT("paddles") || Id == TEXT("glacial-tarn") || Id == TEXT("school-figures"))
		{
			continue;
		}
		TArray<FString> Fits;
		C->TryGetStringArrayField(TEXT("setups"), Fits);
		const bool bMine = Fits.Contains(SetupId);
		const FString Needed = bMine || Fits.Num() == 0 ? FString() : Fits[0];
		P.Items.Add(Line(FString::Printf(TEXT("%s%s"), bMine ? TEXT("● ") : TEXT(""), *Str(C, TEXT("title"))), Needed.IsEmpty() ? FString() : FString::Printf(TEXT("on %s"), *SetupName(Needed)),
			Str(C, TEXT("blurb")) + (Needed.IsEmpty() ? FString() : FString::Printf(TEXT("\n\nStarting it makes %s your setup."), *SetupName(Needed))),
			[this, Id, Needed] { StartLesson(Id, Needed); }));
	}
	// main.gd: the paddles' own course, on your setup when it has one, else Experimental; it sets the paddles to the game's layer.
	for (const TSharedPtr<FJsonValue>& V : CatalogList(TEXT("courses")))
	{
		const TSharedPtr<FJsonObject> C = V->AsObject();
		if (Str(C, TEXT("id")) != TEXT("paddles"))
		{
			continue;
		}
		TArray<FString> Fits;
		C->TryGetStringArrayField(TEXT("setups"), Fits);
		const FString Target = Fits.Contains(SetupId) ? SetupId : FString(TEXT("experimental"));
		P.Items.Add(Header(TEXT("Elite paddles")));
		P.Items.Add(Line(FString::Printf(TEXT("%s"), *Str(C, TEXT("title"))), FString::Printf(TEXT("on %s"), *SetupName(Target)),
			Str(C, TEXT("blurb")) + TEXT(" Starting it sets Elite paddles to the game's layer."),
			[this, Target]
			{
				PaddleLayout = AIceRunPlayerController::PaddleLayer;
				if (AIceRunPlayerController* Pc = Player()) Pc->PaddleLayout = PaddleLayout;
				SavePreferences();
				StartLesson(TEXT("paddles"), Target);
			}));
	}
}

void AIceRunGameMode::AddEasyLine(FMenuPage& P)
{
	// game/easy.ts EASY_DESCRIPTION, plus when it takes effect.
	P.Items.Add(Line(FString::Printf(TEXT("Easy mode   ◀  %s  ▶"), bEasy ? TEXT("On") : TEXT("Off")), bEasy ? TEXT("on") : TEXT(""),
		TEXT("Full balance and jump assist, the firm steadying hand, the boards ease you off, and the blades never skid out. Falls and landings are more forgiving. Scoring is unchanged. A free skate restarts with it; any other run takes it from the next."),
		[this] { ToggleEasy(); SavePreferences(); RebuildPage(); }, [this](int32) { ToggleEasy(); SavePreferences(); RebuildPage(); }));
}

void AIceRunGameMode::BuildSettings(FMenuPage& P)
{
	P.Title = TEXT("Settings");
	P.Subtitle = TEXT("Changes apply as you make them; a new setup starts a new run.");
	AddEasyLine(P);
	FString SetupDetail = TEXT("The original schemes with the coach: Cruise pushes for you, and a landing assist checks your rotation.");
	for (const TSharedPtr<FJsonValue>& V : CatalogList(TEXT("setups")))
	{
		if (Str(V->AsObject(), TEXT("id")) == SetupId) SetupDetail = Str(V->AsObject(), TEXT("description"));
	}
	P.Items.Add(Line(FString::Printf(TEXT("Setup   ◀  %s  ▶"), *SetupName(SetupId)), TEXT(""), SetupDetail, [this] { ChangeSetup(1); SavePreferences(); RebuildPage(); }, [this](int32 By) { ChangeSetup(By); SavePreferences(); RebuildPage(); }));
	// game/tiers.ts: Club / Novice / Senior as an assist choice. Picking one moves the balance assist to the
	// tier's and lets the hand follow it; minimal-assist setups keep hand and boards off (assistsFor).
	{
		const TArray<TSharedPtr<FJsonValue>>& Tiers = CatalogList(TEXT("tiers"));
		FString TierName = TEXT("Not chosen (plays as Novice)");
		for (const TSharedPtr<FJsonValue>& V : Tiers)
		{
			if (Str(V->AsObject(), TEXT("id")) == TierChoice) TierName = Str(V->AsObject(), TEXT("name"));
		}
		auto StepTier = [this, Tiers](int32 By)
		{
			int32 Now = 0;
			for (int32 I = 0; I < Tiers.Num(); ++I)
			{
				if (Str(Tiers[I]->AsObject(), TEXT("id")) == TierChoice) Now = I + 1;
			}
			const int32 Next = Wrap(Now + By, Tiers.Num() + 1);
			TierChoice = Next == 0 ? FString() : Str(Tiers[Next - 1]->AsObject(), TEXT("id"));
			if (Next > 0)
			{
				Assistance = FMath::Clamp(Num(Tiers[Next - 1]->AsObject(), TEXT("balanceAssist"), .75), .5, 1.0);
				SteadyChoice.Reset();
			}
			Configure();
			SavePreferences();
			RebuildPage();
		};
		if (Tiers.Num() > 0)
		{
			P.Items.Add(Line(FString::Printf(TEXT("Assist tier   ◀  %s  ▶"), *TierName), TEXT(""),
				TEXT("Club, Novice or Senior: how much the game helps you balance, and whether the steadying hand and the boards assist are there. Picking one sets the balance assist; the hand follows it until you set the hand yourself. Simulation, Experimental and Dig Gate keep the hand and boards off whatever the tier. The carving drill can suggest one."),
				[StepTier] { StepTier(1); }, [StepTier](int32 By) { StepTier(By); }));
		}
	}
	const TSharedPtr<FJsonObject> Steady = Obj(Latest.Raw, TEXT("steady"));
	const FString Name = Str(Steady, TEXT("name"));
	auto Step = [this](int32 By)
	{
		static const TCHAR* const Choices[] = {TEXT(""), TEXT("off"), TEXT("light"), TEXT("firm")};
		int32 Now = 0;
		while (Now < 4 && SteadyChoice != Choices[Now]) ++Now;
		SteadyChoice = Choices[Wrap(Now + By, 4)];
		Configure();
		SavePreferences();
	};
	P.Items.Add(Line(FString::Printf(TEXT("Steadying hand   ◀  %s  ▶"), SteadyChoice.IsEmpty() ? *(TierChoice.IsEmpty() ? FString::Printf(TEXT("%s (setup default)"), *Name) : FString::Printf(TEXT("%s (tier default)"), *Name)) : *Name), TEXT(""),
		TEXT("A hand on your stick, never the physics: it keeps the lean you ask for to what your speed can carry. Off by default where a setup promises minimal assistance; Light elsewhere; Firm holds you to the safe lean."),
		[Step] { Step(1); }, [Step](int32 By) { Step(By); }));
	// game/motion/dance.ts: the 18 styles from the catalog, and none.
	{
		const TArray<TSharedPtr<FJsonValue>>& Styles = Arr(Obj(Catalog, TEXT("motion")), TEXT("styles"));
		FString StyleName = TEXT("None"), StyleDetail = TEXT("Choose a dance style and its arms and carriage dress your skating on the music, while your arms are free: never in the air, a spin or a jump's load, where they are physics.");
		int32 Now = 0;
		for (int32 I = 0; I < Styles.Num(); ++I)
		{
			if (Str(Styles[I]->AsObject(), TEXT("id")) == DanceStyle) { Now = I + 1; StyleName = Str(Styles[I]->AsObject(), TEXT("name")); StyleDetail = Str(Styles[I]->AsObject(), TEXT("blurb")) + TEXT("   ") + Str(Styles[I]->AsObject(), TEXT("music")); }
		}
		auto StepStyle = [this, Styles, Now](int32 By)
		{
			const int32 Next = Wrap(Now + By, Styles.Num() + 1);
			DanceStyle = Next == 0 ? FString() : Str(Styles[Next - 1]->AsObject(), TEXT("id"));
			Configure();
			SavePreferences();
			RebuildPage();
		};
		P.Items.Add(Line(FString::Printf(TEXT("Dance style   ◀  %s  ▶"), *StyleName), TEXT(""), StyleDetail, [StepStyle] { StepStyle(1); }, [StepStyle](int32 By) { StepStyle(By); }));
	}
	if (SetupId == TEXT("explorer"))
	{
		auto Assist = [this](int32 By) { Assistance = FMath::Clamp(Assistance + By * .05, .5, 1.0); Configure(); SavePreferences(); RebuildPage(); };
		P.Items.Add(Line(FString::Printf(TEXT("Explorer assistance   ◀  %d%%  ▶"), FMath::RoundToInt32(Assistance * 100.0)), TEXT(""), TEXT("Blade Explorer's own balance and lean support, 50 to 100%. Applies from your next run."), [Assist] { Assist(1); }, [Assist](int32 By) { Assist(By); }));
	}
	const TArray<TSharedPtr<FJsonValue>>& Profiles = CatalogList(TEXT("profiles"));
	if (Profiles.Num() > 0)
	{
		auto Level = [this, Count = Profiles.Num()](int32 By) { ProfileIndex = Wrap(ProfileIndex + By, Count); Configure(); SavePreferences(); RebuildPage(); };
		P.Items.Add(Line(FString::Printf(TEXT("Skater level   ◀  %s  ▶"), *Profiles[Wrap(ProfileIndex, Profiles.Num())]->AsString()), TEXT("free skate"),
			TEXT("Who skates outside the career, from a club novice to a worlds medallist: their stats, mass and blades. The career skates the skater you train."),
			[Level] { Level(1); }, [Level](int32 By) { Level(By); }));
	}
	const TArray<TSharedPtr<FJsonValue>>& Tracks = CatalogList(TEXT("tracks"));
	if (Tracks.Num() > 0)
	{
		const TSharedPtr<FJsonObject> T = At(Tracks, Wrap(TrackIndex, Tracks.Num()));
		auto Pick = [this, Count = Tracks.Num()](int32 By)
		{
			TrackIndex = Wrap(TrackIndex + By, Count);
			Configure();
			SavePreferences();
			// The beat grid is the run's from its start: a free skate starts again on the new music.
			if (RunMode == TEXT("free")) StartRun();
			RebuildPage();
		};
		P.Items.Add(Line(FString::Printf(TEXT("Music   ◀  %s  ▶"), *Str(T, TEXT("title"))), FString::Printf(TEXT("%.0f bpm"), Num(T, TEXT("bpm"))),
			TEXT("Free skate's music, and its beat: a crossover push on the beat is a full one. A career program skates to the music you laid it on."), [Pick] { Pick(1); }, [Pick](int32 By) { Pick(By); }));
		auto Toggle = [this]
		{
			bMusicOn = !bMusicOn;
			SavePreferences();
			if (bMusicOn) StartMusic(); else if (Music) Music->Stop();
			RebuildPage();
		};
		P.Items.Add(Line(FString::Printf(TEXT("Music playing   ◀  %s  ▶"), bMusicOn ? TEXT("On") : TEXT("Off")), TEXT(""), TEXT("The beat still counts when it is off."), [Toggle] { Toggle(); }, [Toggle](int32) { Toggle(); }));
	}
	auto Rumble = [this]
	{
		bRumbleOn = !bRumbleOn;
		SavePreferences();
		RebuildPage();
	};
	P.Items.Add(Line(FString::Printf(TEXT("Controller vibration   ◀  %s  ▶"), bRumbleOn ? TEXT("On") : TEXT("Off")), TEXT(""), TEXT("The pad shakes on a landing: briefly for a clean one, harder for a fall."), [Rumble] { Rumble(); }, [Rumble](int32) { Rumble(); }));
	auto Flashes = [this]
	{
		bFlashesEnabled = !bFlashesEnabled;
		if (Rink) Rink->SetFlashPolicy(bFlashesEnabled ? 1.0 : 0.0);
		SavePreferences();
		RebuildPage();
	};
	P.Items.Add(Line(FString::Printf(TEXT("Flashes & flashbulbs   ◀  %s  ▶"), bFlashesEnabled ? TEXT("On") : TEXT("Off")), TEXT(""), TEXT("Off removes the stadium camera flashbulbs and the landing/celebration rim flashes for photosensitivity. Speed lines, vignette and vibration are unchanged."), [Flashes] { Flashes(); }, [Flashes](int32) { Flashes(); }));
	{
		// main.gd's Elite paddles: its four layouts, its words.
		static const TCHAR* const Layouts[] = {TEXT("Controller's own profile"), TEXT("Footwork · LB / RB / A / R3"), TEXT("Moves · X / B / A / Y"), TEXT("Game layer · feet, free leg or weight")};
		const AIceRunPlayerController* PC = Player();
		const FString Pad = PC && PC->Paddles().Found() ? FString::Printf(TEXT("Elite 2 at %s: paddles ready."), *PC->Paddles().Where()) : FString(TEXT("No wired Elite 2 found: plug it in by USB."));
		auto Paddle = [this](int32 By)
		{
			PaddleLayout = Wrap(PaddleLayout + By, UE_ARRAY_COUNT(Layouts));
			if (AIceRunPlayerController* Pc = Player()) Pc->PaddleLayout = PaddleLayout;
			SavePreferences();
			RebuildPage();
		};
		P.Items.Add(Line(FString::Printf(TEXT("Elite paddles   ◀  %s  ▶"), Layouts[Wrap(PaddleLayout, UE_ARRAY_COUNT(Layouts))]), TEXT(""),
			Pad + TEXT(" Presets and the game layer need the Elite on its default profile, profile LEDs off: a stored profile sends the paddles as ordinary buttons, which Controller's own profile uses as they are."),
			[Paddle] { Paddle(1); }, [Paddle](int32 By) { Paddle(By); }));
	}
	P.Items.Add(Line(TEXT("Controller tuning →"), TEXT(""), TEXT("Stick deadzone and curve, lean and trigger sensitivity, where the feet live, and the bindings."), [this] { PushPage(TEXT("controller")); }));
	P.Items.Add(Line(FString::Printf(TEXT("Camera   ◀  %s  ▶"), *CameraName()), TEXT(""), TEXT("View / V changes it while skating, except in the air."),
		[this] { if (Latest.bValid) ShotCamera->Cycle(Latest.State); RebuildPage(); },
		[this](int32) { if (Latest.bValid) ShotCamera->Cycle(Latest.State); RebuildPage(); }));
	const bool bFull = GEngine && GEngine->GetGameUserSettings() && GEngine->GetGameUserSettings()->GetFullscreenMode() != EWindowMode::Windowed;
	auto Display = [this]
	{
		if (GEngine && GEngine->GetGameUserSettings())
		{
			UGameUserSettings* S = GEngine->GetGameUserSettings();
			S->SetFullscreenMode(S->GetFullscreenMode() == EWindowMode::Windowed ? EWindowMode::WindowedFullscreen : EWindowMode::Windowed);
			S->ApplyResolutionSettings(false);
		}
		RebuildPage();
	};
	P.Items.Add(Line(FString::Printf(TEXT("Display   ◀  %s  ▶"), bFull ? TEXT("Fullscreen") : TEXT("Windowed")), TEXT("F11"), TEXT("Fullscreen or a window."), [Display] { Display(); }, [Display](int32) { Display(); }));
	auto ToggleGhost = [this]
	{
		bGhostEnabled = !bGhostEnabled;
		TSharedRef<FJsonObject> Payload = MakeShared<FJsonObject>();
		Payload->SetBoolField(TEXT("enabled"), bGhostEnabled);
		SendOp(TEXT("ghost"), Payload);
	};
	const TSharedPtr<FJsonObject> GhostStatus = Obj(Latest.Raw, TEXT("ghostStatus"));
	if (GhostStatus.IsValid()) GhostStatus->TryGetBoolField(TEXT("enabled"), bGhostEnabled);
	const FString GhostReason = GhostStatus.IsValid() ? Str(GhostStatus, TEXT("reason")) : FString();
	P.Items.Add(Line(FString::Printf(TEXT("AI Ghost skater   ◀  %s  ▶"), bGhostEnabled ? TEXT("On") : TEXT("Off")), TEXT(""),
		TEXT("A translucent 3D demonstration skater beside you in Lessons and Free Skate (game/ghost.ts).") + (GhostReason.IsEmpty() ? FString() : TEXT(" ") + GhostReason),
		[ToggleGhost] { ToggleGhost(); }, [ToggleGhost](int32) { ToggleGhost(); }));

	if (Latest.Raw.IsValid()) Latest.Raw->TryGetBoolField(TEXT("commentaryEnabled"), bCommentaryEnabled);
	auto ToggleBooth = [this]
	{
		bCommentaryEnabled = !bCommentaryEnabled;
		TSharedRef<FJsonObject> Payload = MakeShared<FJsonObject>();
		Payload->SetBoolField(TEXT("enabled"), bCommentaryEnabled);
		SendOp(TEXT("commentary"), Payload);
	};
	P.Items.Add(Line(FString::Printf(TEXT("Broadcast commentary   ◀  %s  ▶"), bCommentaryEnabled ? TEXT("On") : TEXT("Off")), TEXT(""),
		TEXT("Two-person broadcast commentary lower-third during Career, Arcade, Exhibition, and Showcase programs."),
		[ToggleBooth] { ToggleBooth(); }, [ToggleBooth](int32) { ToggleBooth(); }));

	// main.gd's settings page: F9 is the instant replay now, so the replay file is saved from here.
	P.Items.Add(Line(TEXT("Save this skate's replay"), TEXT(""), TEXT("The run's inputs to a replay file, to watch again or share."), [this] { SendOp(TEXT("export"), MakeShared<FJsonObject>()); }));
	P.Items.Add(Line(TEXT("Save \"The Line\" poster (.svg)"), TEXT(""), TEXT("Export a 1200x1600 stylised SVG poster of your blade tracings, deep edges, and venue obstacles."), [this] { SendOp(TEXT("poster"), MakeShared<FJsonObject>()); }));
}

void AIceRunGameMode::BuildResult(FMenuPage& P)
{
	const TSharedPtr<FJsonObject> R = Obj(Latest.Raw, TEXT("result"));
	P.Title = Str(R, TEXT("title"));
	P.Subtitle = Str(R, TEXT("detail"));
	const FString Finale = Str(R, TEXT("finale"));
	P.Story = Str(R, TEXT("story")) + (Finale.IsEmpty() ? FString() : TEXT("\n\n") + Finale);
	// game/easy.ts: an Easy run counts the same, and says so (the owner, 2026-12-18).
	bool bResultEasy = false;
	if (R.IsValid() && R->TryGetBoolField(TEXT("easy"), bResultEasy) && bResultEasy) P.Notes.Add(TEXT("Skated on Easy mode"));
	const TSharedPtr<FJsonObject> Protocol = Obj(R, TEXT("protocol"));
	if (Protocol.IsValid())
	{
		double Pcs = 0;
		const bool bPcs = Protocol->TryGetNumberField(TEXT("pcs"), Pcs);
		P.Notes.Add(FString::Printf(TEXT("TES %.2f   ·   PCS %s   ·   deductions %.2f   ·   total %.2f"), Num(Protocol, TEXT("tes")), bPcs ? *FString::Printf(TEXT("%.2f"), Pcs) : TEXT("—"), Num(Protocol, TEXT("deductions")), Num(Protocol, TEXT("total"))));
	}
	const int32 Xp = int32(Num(R, TEXT("xp")));
	if (Xp > 0) P.Notes.Add(FString::Printf(TEXT("+%d XP"), Xp));
	const TSharedPtr<FJsonObject> Stopped = Obj(R, TEXT("stopped"));
	if (Stopped.IsValid()) P.Notes.Add(FString::Printf(TEXT("It stopped at %s. %s"), *Str(Stopped, TEXT("element")), *Str(Stopped, TEXT("how"))));
	const TSharedPtr<FJsonObject> LineStats = Obj(Latest.Raw, TEXT("lineStats"));
	if (LineStats.IsValid())
	{
		P.Notes.Add(FString::Printf(TEXT("Ice coverage %.0f%%   ·   deep edges %.0f%%   ·   %.0f m skated   ·   peak %.1f km/h"),
			Num(LineStats, TEXT("coverage")) * 100.0,
			Num(LineStats, TEXT("deepEdgeShare")) * 100.0,
			Num(LineStats, TEXT("totalDistanceM")),
			Num(LineStats, TEXT("peakSpeedKmh"))));
	}
	if (!Str(R, TEXT("body")).IsEmpty()) P.Notes.Add(Str(R, TEXT("body")));
	const FString Mode = Latest.Mode;
	if (Mode == TEXT("career"))
	{
		P.Items.Add(Line(TEXT("Back to the Season →"), TEXT(""), TEXT("Train, plan the next program, see where you stand."), [this] { OpenMenu(TEXT("season")); }));
	}
	else if (Mode == TEXT("composer"))
	{
		P.Items.Add(Line(TEXT("Back to the Composer →"), TEXT(""), TEXT("Change the program and skate it again."), [this] { OpenMenu(TEXT("composer")); }));
	}
	else if (Mode == TEXT("lesson"))
	{
		P.Items.Add(Line(TEXT("More lessons →"), TEXT(""), TEXT("Another course, or the tutorial again."), [this] { OpenMenu(TEXT("lessons")); }));
	}
	else if (Mode == TEXT("arcade"))
	{
		// game/modes.ts: the next round, or this one again while lives last; the board when it's over.
		P.Kicker = TEXT("ARCADE");
		P.Accent = ModeAccent(TEXT("arcade"));
		const TSharedPtr<FJsonObject> A = Obj(Latest.Raw, TEXT("arcade"));
		bool bOver = true;
		if (A.IsValid()) A->TryGetBoolField(TEXT("over"), bOver);
		if (!bOver)
		{
			const TSharedPtr<FJsonObject> R2 = At(Arr(A, TEXT("rounds")), int32(Num(A, TEXT("round"))));
			P.Items.Add(Line(FString::Printf(TEXT("Round %d   ·   %s →"), int32(Num(A, TEXT("round"))) + 1, *Str(R2, TEXT("rival"))), FString::Printf(TEXT("beat %.2f"), Num(R2, TEXT("target"))), Str(R2, TEXT("title")), [this] { RunMode = TEXT("arcade"); RunExtra.Reset(); StartRun(); CloseMenu(); }));
		}
		P.Items.Add(Line(TEXT("The arcade"), TEXT(""), TEXT("The ladder and the high scores."), [this] { OpenMenu(TEXT("arcade")); }));
		P.Items.Add(Line(TEXT("Home"), TEXT(""), TEXT(""), [this] { OpenMenu(TEXT("home")); }));
		return;
	}
	else if (Mode == TEXT("exhibition") || Mode == TEXT("showcase"))
	{
		const bool bShow = Mode == TEXT("showcase");
		P.Kicker = bShow ? TEXT("CREATION  ·  SHOWCASE") : TEXT("EXHIBITION");
		P.Accent = ModeAccent(bShow ? TEXT("creation") : TEXT("exhibition"));
		P.Items.Add(Line(bShow ? TEXT("Back to Creation →") : TEXT("Back to Exhibition →"), TEXT(""), TEXT("Pick another skater, program or dance."), [this, bShow] { OpenMenu(bShow ? TEXT("creation") : TEXT("exhibition")); }));
	}
	// game/tieroffer.ts after the figure eight: the router's reading, then every tier to pick from, recommended first.
	const TSharedPtr<FJsonObject> Offer = Obj(R, TEXT("tierOffer"));
	if (Offer.IsValid())
	{
		P.Notes.Add(Str(Offer, TEXT("text")));
		if (Str(Offer, TEXT("kind")) == TEXT("offer"))
		{
			for (const TSharedPtr<FJsonValue>& V : Arr(Offer, TEXT("choices")))
			{
				const TSharedPtr<FJsonObject> C = V->AsObject();
				const FString Id = Str(C, TEXT("id")), TierLabel = Str(C, TEXT("name"));
				bool bRecommended = false;
				if (C.IsValid()) C->TryGetBoolField(TEXT("recommended"), bRecommended);
				P.Items.Add(Line(bRecommended ? FString::Printf(TEXT("Skate as %s (recommended)"), *TierLabel) : TierLabel, TEXT(""), TEXT("Your answer is kept, and the settings follow it. Change it any time in Settings."), [this, Id]
				{
					TSharedRef<FJsonObject> Options = MakeShared<FJsonObject>();
					Options->SetStringField(TEXT("chosen"), Id);
					TSharedRef<FJsonObject> Payload = MakeShared<FJsonObject>();
					Payload->SetObjectField(TEXT("options"), Options);
					SendOp(TEXT("tierDecision"), Payload);
					TierChoice = Id;
					for (const TSharedPtr<FJsonValue>& T : CatalogList(TEXT("tiers")))
					{
						if (Str(T->AsObject(), TEXT("id")) == Id) Assistance = FMath::Clamp(Num(T->AsObject(), TEXT("balanceAssist"), .75), .5, 1.0);
					}
					SteadyChoice.Reset();
					SavePreferences();
				}));
			}
		}
	}
	if (Replay.HasClip())
	{
		P.Items.Add(Line(TEXT("Watch slow-mo highlight replay →"), TEXT(""), TEXT("The last highlight again at a third of the speed, from the broadcast's cameras."), [this] { StartReplay(); }));
	}
	P.Items.Add(Line(TEXT("Skate it again"), TEXT(""), TEXT("From the first push."), [this] { StartRun(); CloseMenu(); }));
	P.Items.Add(Line(TEXT("Watch the replay"), TEXT(""), TEXT("The run again, played back from its own inputs through the same solver."), [this]
	{
		SendOp(TEXT("export"), MakeShared<FJsonObject>());
		SendOp(TEXT("replay"), MakeShared<FJsonObject>());
	}));
	P.Items.Add(Line(TEXT("Save \"The Line\" poster (.svg)"), TEXT("SVG"), TEXT("Export your blade-tracing poster in this venue's print palette."), [this] { SendOp(TEXT("poster"), MakeShared<FJsonObject>()); }));
	P.Items.Add(Line(TEXT("Home"), TEXT(""), TEXT(""), [this] { OpenMenu(TEXT("home")); }));
	const TArray<TSharedPtr<FJsonValue>>& Standings = Arr(R, TEXT("standings"));
	if (Standings.Num() > 0)
	{
		P.RowsTitle = TEXT("The field");
		for (const TSharedPtr<FJsonValue>& V : Standings)
		{
			const TSharedPtr<FJsonObject> Row = V->AsObject();
			bool bYou = false;
			Row->TryGetBoolField(TEXT("you"), bYou);
			P.Rows.Add({FString::FromInt(int32(Num(Row, TEXT("place")))), Str(Row, TEXT("name")), FString::Printf(TEXT("%.2f"), Num(Row, TEXT("score"))), bYou});
		}
	}
	else if (Protocol.IsValid())
	{
		P.RowsTitle = TEXT("Protocol");
		int32 N = 0;
		for (const TSharedPtr<FJsonValue>& V : Arr(Protocol, TEXT("lines")))
		{
			P.Rows.Add({FString::FromInt(++N), V->Type == EJson::String ? V->AsString() : FString(), FString(), false});
		}
	}
}

void AIceRunGameMode::TimelineOp(const TSharedRef<FJsonObject>& Options)
{
	Options->SetNumberField(TEXT("event"), FocusEvent);
	TSharedRef<FJsonObject> Payload = MakeShared<FJsonObject>();
	Payload->SetObjectField(TEXT("options"), Options);
	SendOp(TEXT("timeline"), Payload);
}

void AIceRunGameMode::BuildMusic(FMenuPage& P)
{
	const TSharedPtr<FJsonObject> D = Obj(Latest.Raw, TEXT("draft"));
	const TSharedPtr<FJsonObject> E = At(CatalogList(TEXT("events")), FocusEvent);
	P.Title = FString::Printf(TEXT("%s   ·   on the music"), *Str(E, TEXT("title")));
	P.Story = FString::Printf(TEXT("Anchor each element to a bar of your music. The program then runs the full %d s, and the cue tells you when each bar comes round. Hitting your bar is shown, not scored. Gold bars are your own elements; the line marks half time."), int32(Num(E, TEXT("seconds"))));
	if (!D.IsValid())
	{
		P.Subtitle = TEXT("Opening the program on its music…");
		return;
	}
	const TArray<TSharedPtr<FJsonValue>>& Tracks = CatalogList(TEXT("tracks"));
	const int32 Track = int32(Num(D, TEXT("track")));
	const TSharedPtr<FJsonObject> T = At(Tracks, Track);
	P.Subtitle = FString::Printf(TEXT("%s   ·   %.0f bpm   ·   %d bars of %.1f s"), *Str(T, TEXT("title")), Num(T, TEXT("bpm")), int32(Num(D, TEXT("bars"))), Num(D, TEXT("barSeconds")));
	auto Op = [this](const TCHAR* Action, TFunction<void(FJsonObject&)> Fill = nullptr)
	{
		TSharedRef<FJsonObject> O = MakeShared<FJsonObject>();
		O->SetStringField(TEXT("action"), Action);
		if (Fill) Fill(*O);
		TimelineOp(O);
	};
	P.Items.Add(Line(FString::Printf(TEXT("Track   ◀  %s  ▶"), *Str(T, TEXT("title"))), FString::Printf(TEXT("%.0f bpm"), Num(T, TEXT("bpm"))), TEXT("The program keeps its order; the bars move to the new music."),
		[Op, Track, Count = Tracks.Num()] { Op(TEXT("track"), [Track, Count](FJsonObject& O) { O.SetNumberField(TEXT("track"), Wrap(Track + 1, Count)); }); },
		[Op, Track, Count = Tracks.Num()](int32 By) { Op(TEXT("track"), [Track, Count, By](FJsonObject& O) { O.SetNumberField(TEXT("track"), Wrap(Track + By, Count)); }); }));
	P.Items.Add(Header(TEXT("Your elements   ·   ◀ ▶ a bar earlier or later   ·   A to hear it")));
	const TArray<TSharedPtr<FJsonValue>>& Cues = Arr(D, TEXT("cues"));
	FMenuStrip& S = P.Strip;
	S.Seconds = Num(D, TEXT("seconds"));
	S.Offset = Num(D, TEXT("offset"));
	S.BarSeconds = Num(D, TEXT("barSeconds"));
	S.Bars = int32(Num(D, TEXT("bars")));
	S.BarsPerPhrase = FMath::Max(1, int32(Num(D, TEXT("barsPerPhrase"), 8)));
	S.FirstCueItem = P.Items.Num();
	for (const TSharedPtr<FJsonValue>& V : Cues)
	{
		const TSharedPtr<FJsonObject> C = V->AsObject();
		FMenuStrip::FCue Cue;
		Cue.At = Num(C, TEXT("at"));
		Cue.Title = Str(C, TEXT("title"));
		C->TryGetBoolField(TEXT("required"), Cue.bRequired);
		S.Cues.Add(Cue);
	}
	TArray<int32> Yours;
	for (int32 I = 0; I < Cues.Num(); ++I)
	{
		const TSharedPtr<FJsonObject> C = Cues[I]->AsObject();
		bool bRequired = true;
		C->TryGetBoolField(TEXT("required"), bRequired);
		if (!bRequired) Yours.Add(I);
		const double AtSeconds = Num(C, TEXT("at"));
		const int32 Clock = FMath::FloorToInt32(AtSeconds);
		P.Items.Add(Line(FString::Printf(TEXT("Bar %02d   %d:%02d   %s%s"), int32(Num(C, TEXT("bar"))) + 1, Clock / 60, Clock % 60, *Str(C, TEXT("title")), bRequired ? TEXT("") : TEXT("   (yours)")), TEXT("◀ ▶"),
			TEXT("A plays the music from this bar for a few seconds."),
			[this, Track, AtSeconds] { PreviewMusic(Track, AtSeconds); },
			[Op, I](int32 By) { Op(TEXT("nudge"), [I, By](FJsonObject& O) { O.SetNumberField(TEXT("index"), I); O.SetNumberField(TEXT("by"), By); }); }));
	}
	const int32 Extra = int32(Num(Catalog, TEXT("planExtra"), 2));
	const TArray<FString> Ids = Keys(Obj(Catalog, TEXT("elements")));
	if (Cues.Num() < Arr(E, TEXT("routine")).Num() + Extra && Ids.Num() > 0)
	{
		const FString Pick = Ids[Wrap(AddPick, Ids.Num())];
		P.Items.Add(Line(FString::Printf(TEXT("+ Add after the last   ◀  %s  ▶"), *ElementTitle(Pick)), TEXT(""), TEXT("One of your own, after the last element, where the music has room."),
			[Op, Pick] { Op(TEXT("add"), [Pick](FJsonObject& O) { O.SetStringField(TEXT("id"), Pick); }); },
			[this](int32 By) { AddPick += By; RebuildPage(); }));
	}
	if (Yours.Num() > 0)
	{
		const int32 Which = Yours[Wrap(RemovePick, Yours.Num())];
		P.Items.Add(Line(FString::Printf(TEXT("Take one of yours out   ◀  %s  ▶"), *Str(Cues[Which]->AsObject(), TEXT("title"))), TEXT(""), TEXT("The event's own elements stay."),
			[Op, Which] { Op(TEXT("remove"), [Which](FJsonObject& O) { O.SetNumberField(TEXT("index"), Which); }); },
			[this](int32 By) { RemovePick += By; RebuildPage(); }));
	}
	P.Items.Add(Line(TEXT("Spread them evenly over the music"), TEXT(""), TEXT("Every element on its own bar, the gaps even."), [Op] { Op(TEXT("spread")); }));
	const TSharedPtr<FJsonObject> Check = Obj(D, TEXT("check"));
	bool bOk = false, bSaved = false;
	if (Check.IsValid()) Check->TryGetBoolField(TEXT("ok"), bOk);
	S.bOk = bOk;
	D->TryGetBoolField(TEXT("saved"), bSaved);
	for (const TSharedPtr<FJsonValue>& V : Arr(Check, TEXT("problems"))) P.Notes.Add(TEXT("✕  ") + V->AsString());
	for (const TSharedPtr<FJsonValue>& V : Arr(Check, TEXT("notes"))) P.Notes.Add(TEXT("·  ") + V->AsString());
	P.Items.Add(Line(bSaved ? TEXT("Saved ✓") : TEXT("Save this program on its music"), TEXT(""), bOk ? TEXT("The career program then skates to this music, every element on its bar.") : TEXT("Fix what is marked first."),
		[Op] { Op(TEXT("save")); }, nullptr, !bSaved && bOk));
	const TArray<TSharedPtr<FJsonValue>>& Laid = Arr(CareerObject(), TEXT("timelines"));
	if (Laid.IsValidIndex(FocusEvent) && Laid[FocusEvent]->Type == EJson::Object)
	{
		P.Items.Add(Line(TEXT("Take it off the music"), TEXT("the order stays"), TEXT("The program goes back to running as it is skated."), [this, Op] { Op(TEXT("clear")); PopPage(); }));
	}
	P.RowsTitle = TEXT("Where the elements fall");
	for (const TSharedPtr<FJsonValue>& V : Cues)
	{
		const TSharedPtr<FJsonObject> C = V->AsObject();
		bool bRequired = true;
		C->TryGetBoolField(TEXT("required"), bRequired);
		const int32 Clock = FMath::FloorToInt32(Num(C, TEXT("at")));
		P.Rows.Add({FString::Printf(TEXT("%02d"), int32(Num(C, TEXT("bar"))) + 1), Str(C, TEXT("title")), FString::Printf(TEXT("%d:%02d"), Clock / 60, Clock % 60), !bRequired});
	}
}

void AIceRunGameMode::SendControllerProfile(const TSharedPtr<FJsonObject>& Profile)
{
	if (!Profile.IsValid())
	{
		return;
	}
	TSharedRef<FJsonObject> Payload = MakeShared<FJsonObject>();
	Payload->SetObjectField(TEXT("profile"), Profile);
	SendOp(TEXT("controller"), Payload);
}

void AIceRunGameMode::BuildController(FMenuPage& P)
{
	P.Title = TEXT("Controller tuning");
	P.Subtitle = TEXT("Sensitivity applies to all three setups. Move shortcuts apply to Full Repertoire; Simulation and Explorer use manual turn gestures.");
	P.Story = TEXT("Left stick leans; RT loads/releases a jump; LT brakes. LB/RB retain a foot; both share weight. Right stick opens the arms and selects camel in a spin. RT selects sit. Turns need speed and an edge.");
	const TSharedPtr<FJsonObject> Pad = Obj(Catalog, TEXT("controller"));
	// The profile the engine last returned (a paused menu gets no new snapshot), else the snapshot's, else the default.
	TSharedPtr<FJsonObject> Now = ControllerProfile.IsValid() ? ControllerProfile : Obj(Latest.Raw, TEXT("controllerProfile"));
	if (!Now.IsValid()) Now = Obj(Pad, TEXT("profile"));
	if (!Now.IsValid())
	{
		P.Notes.Add(TEXT("Waiting for the skating engine."));
		return;
	}
	// Every change is a copy of the profile with one value moved, sent to the engine at once.
	auto Copy = [Now]
	{
		TSharedPtr<FJsonObject> Out;
		FString Text;
		TSharedRef<TJsonWriter<>> Writer = TJsonWriterFactory<>::Create(&Text);
		FJsonSerializer::Serialize(Now.ToSharedRef(), Writer);
		FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Text), Out);
		return Out;
	};
	for (const TSharedPtr<FJsonValue>& V : Arr(Pad, TEXT("tuning")))
	{
		const TSharedPtr<FJsonObject> T = V->AsObject();
		const FString Key = Str(T, TEXT("key"));
		const double Min = Num(T, TEXT("min")), Max = Num(T, TEXT("max")), Step = FMath::Max(.001, Num(T, TEXT("step"), .01));
		const double Value = Num(Now, *Key);
		P.Items.Add(Line(FString::Printf(TEXT("%s   ◀  %.2f  ▶"), *Str(T, TEXT("label")), Value), FString::Printf(TEXT("%.2f to %.2f"), Min, Max), TEXT("◀ ▶ by one step; the engine takes it at once."),
			nullptr,
			[this, Copy, Key, Min, Max, Step, Value](int32 By)
			{
				TSharedPtr<FJsonObject> Next = Copy();
				Next->SetNumberField(Key, FMath::Clamp(FMath::RoundToDouble((Value + By * Step) / Step) * Step, Min, Max));
				SendControllerProfile(Next);
			}));
	}
	// main.gd: where the feet live in Simulation, Experimental and Dig Gate.
	static const TCHAR* const Feet[] = {TEXT("dpad"), TEXT("stickY"), TEXT("modifier")};
	static const TCHAR* const FeetNames[] = {TEXT("D-pad"), TEXT("Sticks up and down"), TEXT("Modifier + left stick")};
	FString FeetNow = Str(Now, TEXT("feet"));
	int32 FeetAt = 0;
	for (int32 I = 0; I < 3; ++I) if (FeetNow == Feet[I]) FeetAt = I;
	auto MoveFeet = [this, Copy, FeetAt](int32 By)
	{
		TSharedPtr<FJsonObject> Next = Copy();
		Next->SetStringField(TEXT("feet"), Feet[Wrap(FeetAt + By, 3)]);
		SendControllerProfile(Next);
	};
	P.Items.Add(Line(FString::Printf(TEXT("Feet layout   ◀  %s  ▶"), FeetNames[FeetAt]), TEXT(""),
		TEXT("Where the feet live in Simulation, Experimental and Dig Gate. Sticks up and down leaves the paddles nothing to turn. The lessons' words follow this."),
		[MoveFeet] { MoveFeet(1); }, [MoveFeet](int32 By) { MoveFeet(By); }));
	P.Items.Add(Line(TEXT("Restore controller defaults"), TEXT(""), TEXT("The engine's own profile: game/controller.ts."),
		[this, Pad] { SendControllerProfile(Obj(Pad, TEXT("profile"))); }));
	P.Items.Add(Line(TEXT("Use Full repertoire with it"), TEXT(""), TEXT("Full repertoire is the setup the move shortcuts below belong to. Starts a new run on it."), [this]
	{
		SetupId = TEXT("repertoire");
		SavePreferences();
		Configure();
		StartRun();
		RebuildPage();
	}));
	// The bindings, as main.gd lists them: the modifier first where an action needs it.
	const TArray<TSharedPtr<FJsonValue>>& Buttons = Arr(Pad, TEXT("buttons"));
	auto ButtonName = [&Buttons](int32 I) { return Buttons.IsValidIndex(I) ? Buttons[I]->AsString() : FString::FromInt(I); };
	const TSharedPtr<FJsonObject> Bindings = Obj(Now, TEXT("bindings"));
	P.RowsTitle = TEXT("Full repertoire's move shortcuts");
	for (const TSharedPtr<FJsonValue>& V : Arr(Pad, TEXT("actions")))
	{
		const TSharedPtr<FJsonObject> A = V->AsObject();
		const TSharedPtr<FJsonObject> B = Obj(Bindings, *Str(A, TEXT("id")));
		if (!B.IsValid()) continue;
		bool bModified = false;
		B->TryGetBoolField(TEXT("modified"), bModified);
		const FString Press = (bModified ? ButtonName(int32(Num(Now, TEXT("modifier")))) + TEXT(" + ") : FString()) + ButtonName(int32(Num(B, TEXT("button"))));
		P.Rows.Add({FString(), Str(A, TEXT("name")), Press, false});
	}
}

void AIceRunGameMode::PreviewChoreo(const TSharedRef<FJsonObject>& Options)
{
	Options->SetStringField(TEXT("style"), StyleId);
	TSharedRef<FJsonObject> Payload = MakeShared<FJsonObject>();
	Payload->SetObjectField(TEXT("options"), Options);
	SendOp(TEXT("choreo"), Payload);
}

void AIceRunGameMode::BuildGallery(FMenuPage& P)
{
	const TArray<TSharedPtr<FJsonValue>>& Styles = CatalogList(TEXT("choreoStyles"));
	FString StyleTitle = StyleId;
	for (const TSharedPtr<FJsonValue>& V : Styles) if (Str(V->AsObject(), TEXT("id")) == StyleId) StyleTitle = Str(V->AsObject(), TEXT("title"));
	P.Title = TEXT("Movement gallery");
	P.Subtitle = FString::Printf(TEXT("%s   ·   A plays it on the skater"), *StyleTitle);
	P.Story = TEXT("Every animation is chosen on the ice by what the physics did: the landing's quality and calls, the jump and its combination, the way she fell and how fast, how fresh her legs are. Here each one plays on demand. Falls always take her down onto the hip, never her front.");
	auto Play = [this](TFunction<void(FJsonObject&)> Fill)
	{
		return [this, Fill]
		{
			TSharedRef<FJsonObject> O = MakeShared<FJsonObject>();
			Fill(*O);
			PreviewChoreo(O);
		};
	};
	P.Items.Add(Header(TEXT("Port de bras · while she glides")));
	for (int32 I = 0; I < 3; ++I)
	{
		P.Items.Add(Line(FString::Printf(TEXT("Phrase %d"), I + 1), StyleTitle, TEXT("On the music's beat, a position every bar or two; it gives way whenever her arms are needed for balance."),
			Play([I](FJsonObject& O) { O.SetStringField(TEXT("what"), TEXT("phrase")); O.SetNumberField(TEXT("index"), I); })));
	}
	static const TCHAR* const Jumps[] = {TEXT("Toe loop"), TEXT("Salchow"), TEXT("Loop"), TEXT("Flip"), TEXT("Lutz"), TEXT("Axel")};
	static const TCHAR* const Exits[] = {TEXT("the classic check"), TEXT("the sweep"), TEXT("the crossed release"), TEXT("the lifted line"), TEXT("the counter check"), TEXT("the forward carry")};
	P.Items.Add(Header(TEXT("Held lines · spins and spirals")));
	struct FLine { const TCHAR* Move; const TCHAR* Title; const TCHAR* Why; };
	static const FLine Lines[] = {
		{TEXT("spin"), TEXT("Upright spin"), TEXT("The style's open arms; on the ice they draw in as the spin speeds up, by the sim's own inertia.")},
		{TEXT("camel"), TEXT("Camel spin"), TEXT("The arms' line in a camel (the body's position is the spin's own).")},
		{TEXT("sit"), TEXT("Sit spin"), TEXT("The arms' line in a sit spin.")},
		{TEXT("spiral"), TEXT("Spiral"), TEXT("The arms' line and the free leg high behind.")},
		{TEXT("ina"), TEXT("Ina Bauer"), TEXT("Arms high and the back arched.")},
		{TEXT("air"), TEXT("In the air"), TEXT("On a double or more: the tuck, a Tano (one arm overhead) or a Rippon (both), by style. Overhead is as close to the axis as the tuck, so the spin is the same.")},
	};
	for (const FLine& L : Lines)
	{
		const FString Move = L.Move;
		P.Items.Add(Line(L.Title, StyleTitle, L.Why, Play([Move](FJsonObject& O) { O.SetStringField(TEXT("what"), TEXT("line")); O.SetStringField(TEXT("move"), Move); })));
	}
	P.Items.Add(Header(TEXT("Each jump's own exit · a clean triple")));
	for (int32 J = 0; J < 6; ++J)
	{
		P.Items.Add(Line(FString::Printf(TEXT("Triple %s"), Jumps[J]), Exits[J], TEXT("A flowing exit: the jump's own check, the free leg's line, the style's flourish."),
			Play([J](FJsonObject& O) { O.SetStringField(TEXT("what"), TEXT("landing")); O.SetNumberField(TEXT("jump"), J); O.SetStringField(TEXT("tier"), TEXT("flow")); })));
	}
	struct FTier { const TCHAR* Id; const TCHAR* Title; const TCHAR* Why; };
	static const FTier Tiers[] = {
		{TEXT("flow"), TEXT("Flowing exit"), TEXT("High landing quality and clean calls: held long, finished by the style.")},
		{TEXT("solid"), TEXT("Clean landing"), TEXT("Landed well: a shorter hold, no flourish.")},
		{TEXT("tight"), TEXT("Tight landing"), TEXT("Just held: the arms snap out for balance and the trunk folds over the knee.")},
		{TEXT("stepout"), TEXT("Step out"), TEXT("The free foot goes down; the arms fight for it. A steadier body flails less.")},
		{TEXT("twofoot"), TEXT("Two-footed"), TEXT("Both blades take it, arms forward low.")},
		{TEXT("under"), TEXT("Under-rotated"), TEXT("Short of rotation: the shoulders still turning as the blade meets the ice.")},
	};
	P.Items.Add(Header(TEXT("How well it was done · a triple Lutz")));
	for (const FTier& T : Tiers)
	{
		const FString Tier = T.Id;
		P.Items.Add(Line(T.Title, TEXT(""), T.Why, Play([Tier](FJsonObject& O) { O.SetStringField(TEXT("what"), TEXT("landing")); O.SetNumberField(TEXT("jump"), 4); O.SetStringField(TEXT("tier"), Tier); })));
	}
	P.Items.Add(Header(TEXT("Combinations")));
	P.Items.Add(Line(TEXT("Combination finale"), TEXT("3Lz+3T"), TEXT("The landing that ends a combination: held longer, and the style's flourish whatever the jump. The landings inside it gather for the next takeoff instead."),
		Play([](FJsonObject& O) { O.SetStringField(TEXT("what"), TEXT("landing")); O.SetNumberField(TEXT("jump"), 0); O.SetStringField(TEXT("tier"), TEXT("flow")); O.SetBoolField(TEXT("finale"), true); })));
	P.Items.Add(Line(TEXT("A quad's exit"), TEXT("4T"), TEXT("More revolutions hold longer."),
		Play([](FJsonObject& O) { O.SetStringField(TEXT("what"), TEXT("landing")); O.SetNumberField(TEXT("jump"), 0); O.SetNumberField(TEXT("revolutions"), 4); O.SetStringField(TEXT("tier"), TEXT("flow")); })));
	struct FFall { const TCHAR* Id; const TCHAR* Title; const TCHAR* When; };
	static const FFall Falls[] = {
		{TEXT("washout"), TEXT("Edge washes out"), TEXT("Leaning past what the edge can hold, at speed.")},
		{TEXT("sitdown"), TEXT("Sits down"), TEXT("Balance lost slowly, or pitched back onto the heel.")},
		{TEXT("spinout"), TEXT("Spins out"), TEXT("Going down out of a spin, or with the rotation still on.")},
		{TEXT("toepick"), TEXT("Toe pick"), TEXT("Caught by the toe pick, or pitched forward: she turns as she goes, onto the outer thigh.")},
		{TEXT("hard"), TEXT("Hard landing"), TEXT("A fall from a big jump: a harder bounce.")},
		{TEXT("under"), TEXT("Short of rotation"), TEXT("A landing too far short: the heel skids out from under.")},
		{TEXT("boards"), TEXT("Into the boards"), TEXT("Hitting the boards hard enough to fall.")},
		{TEXT("collapse"), TEXT("Both feet go"), TEXT("A two-footed landing that does not hold.")},
	};
	P.Items.Add(Header(TEXT("Falls · always onto the hip")));
	for (const FFall& F : Falls)
	{
		const FString Variant = F.Id;
		P.Items.Add(Line(F.Title, TEXT(""), F.When, Play([Variant](FJsonObject& O) { O.SetStringField(TEXT("what"), TEXT("fall")); O.SetStringField(TEXT("variant"), Variant); })));
	}
	P.Items.Add(Header(TEXT("Getting up")));
	P.Items.Add(Line(TEXT("Up by the knee"), TEXT(""), TEXT("Most skaters, most days."), Play([](FJsonObject& O) { O.SetStringField(TEXT("what"), TEXT("rise")); O.SetStringField(TEXT("variant"), TEXT("kneel")); })));
	P.Items.Add(Line(TEXT("Pops straight up"), TEXT(""), TEXT("A strong, springy, fresh body."), Play([](FJsonObject& O) { O.SetStringField(TEXT("what"), TEXT("rise")); O.SetStringField(TEXT("variant"), TEXT("pop")); })));
	P.Items.Add(Line(TEXT("Slowly back up"), TEXT(""), TEXT("Spent legs, late in a program."), Play([](FJsonObject& O) { O.SetStringField(TEXT("what"), TEXT("rise")); O.SetStringField(TEXT("variant"), TEXT("slow")); })));
	P.Items.Add(Header(TEXT("The end of a program")));
	P.Items.Add(Line(TEXT("The bow"), StyleTitle, TEXT("A curtsey, a bow from the waist, an arm across the heart or a wave: each style its own."),
		Play([](FJsonObject& O) { O.SetStringField(TEXT("what"), TEXT("bow")); })));
}
