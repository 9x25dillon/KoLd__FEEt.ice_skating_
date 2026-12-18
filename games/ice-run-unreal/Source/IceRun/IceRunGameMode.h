#pragma once

#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "IceBridge.h"
#include "IceFrame.h"
#include "IceInstantReplay.h"
#include "IceRunGameMode.generated.h"

class AIceSkater;
class AIceRink;
class AIceShotCamera;
class AIceRunPlayerController;
class USoundBase;
class UIceSound;

/**
 * One skating session against the Ice Lab engine: starts the bridge, builds
 * the rink from its catalog, and each frame sends the player's controls for
 * the 120 Hz ticks owed (at most 12, one request in flight) as main.gd's
 * _physics_process does. The renderer never writes physics.
 *
 * Command line: -IceSetup=simulation|explorer|experimental|diggate|repertoire
 * (or none for the original schemes), -IceMode=free|career|rookie|timed,
 * -IceEvent=N, -IceSteady=off|light|firm, -IceSkater=Athlete|Competition|Berserker|Violet (or -IceModel=/Game/...),
 * -IceSmoke (the headless check), -IceCamera=N, and for stills -IceShots=2,5.5,9 -IceShotDir=<dir>
 * (the game quits after the last one); -IceAuto carves left and right on a clock instead of the pad;
 * -IceMenuTest walks the menus headless (UNREAL_MENUS_PASS); -IceOpenMenu=<page> for a still of a page.
 */
UCLASS()
class AIceRunGameMode : public AGameModeBase
{
	GENERATED_BODY()

public:
	AIceRunGameMode();
	virtual void StartPlay() override;
	virtual void Tick(float DeltaSeconds) override;
	virtual void EndPlay(const EEndPlayReason::Type Reason) override;

	/** One line of a menu page: Accept on A / Enter, Adjust on left / right. */
	struct FMenuItem
	{
		FString Label;
		/** Right-aligned: a medal, a cost, a setting's value. */
		FString Value;
		/** The side panel's words while it has focus. */
		FString Detail;
		TFunction<void()> Accept;
		TFunction<void(int32)> Adjust;
		bool bEnabled = true;
		/** A section title: drawn, never focused. */
		bool bHeader = false;
		/** A colour swatch before the label, when it has any alpha. */
		FLinearColor Chip = FLinearColor(0, 0, 0, 0);
		/** A stat bar under the label, 0..1, when not negative (create-a-skater, the skaters' stories). */
		float Meter = -1.f;
	};
	/** A table line: standings, a protocol. */
	struct FMenuRow
	{
		FString Left;
		FString Middle;
		FString Right;
		bool bYou = false;
	};
	/** A program on its music, drawn as bars (main.gd timeline_strip): gold bars are your own elements. */
	struct FMenuStrip
	{
		struct FCue
		{
			double At = 0.0;
			FString Title;
			bool bRequired = true;
		};
		double Seconds = 0.0;
		double Offset = 0.0;
		double BarSeconds = 0.0;
		int32 Bars = 0;
		int32 BarsPerPhrase = 8;
		/** The check passes: the event's elements green, else red. */
		bool bOk = true;
		/** The list line of the first cue, so the focused cue is marked on the strip. */
		int32 FirstCueItem = -1;
		TArray<FCue> Cues;
	};
	/** A whole menu page, rebuilt from the latest snapshot whenever it changes. */
	struct FMenuPage
	{
		FString Id;
		FString Title;
		FString Subtitle;
		/** A paragraph for the side panel: the chapter, the season. */
		FString Story;
		/** Lines under it: the coach, a protocol's totals. */
		TArray<FString> Notes;
		TArray<FMenuItem> Items;
		FString RowsTitle;
		TArray<FMenuRow> Rows;
		FMenuStrip Strip;
		/** The mode this page belongs to, in small capitals over the title (game/modes.ts). */
		FString Kicker;
		/** The page's accent: its edge, focus and headings. None (zero alpha) is the champagne every page had. */
		FLinearColor Accent = FLinearColor(0, 0, 0, 0);
	};

	bool Paused() const { return bPaused; }
	const FMenuPage& Page() const { return MenuPage; }
	int32 MenuIndex() const { return MenuAt; }
	/** The camera turns slowly round the skater while a menu is up (main.gd's showcase). */
	/** Also through a program's bow and its scores: the slow orbit frames her, as a broadcast's close-up would. */
	bool Showcase() const { return (bPaused || (FinishedFor >= 0.0 && RevealsScores())) && !bShotsWithoutMenu; }

	const FIceFrame& Frame() const { return Latest; }
	/** scripts/instant_replay.gd: the slow-motion highlight, its camera and its HUD state. */
	const FIceInstantReplay& InstantReplay() const { return Replay; }
	/** main.gd photo mode: the sim holds while a free camera orbits the skater, the HUD hidden but for a toast. */
	bool PhotoMode() const { return bPhotoMode; }
	/** The photo camera's place and aim (cm), from the orbit about a point 1 m over the skater. */
	bool PhotoShot(FVector& At, FVector& Look) const;
	/**
	 * game/floating.ts: the sheet's tilt as a rotation about the rink's centre, true while a floating-rink
	 * run is tilted. main.gd tilts the deck under a level camera; here the camera takes the inverse instead
	 * (IceShotCamera), so the skater, her feet and the ice stay as the sim placed them.
	 */
	bool FloatingTilt(FQuat& Tilt) const;
	/** Best floating-rink time on this machine, s; 0 before the first. */
	double FloatingBestTime() const { return FloatingBest; }
	/** game/easy.ts: the floating best above was skated on Easy mode (the owner, 2026-12-18: Easy runs are tagged). */
	bool FloatingBestEasy() const { return bFloatingBestEasy; }
	/** The photo toast's line, or empty: off while a save is being captured, so it stays out of the picture. */
	FString PhotoToast() const { return bPhotoMode && PhotoToastTime > 0.0 && PhotoPending.IsEmpty() ? PhotoToastText : FString(); }
	/** game/podium.ts: true, with the gold block's foot (cm), while a result's podium stands on the ice. */
	bool PodiumFocus(FVector& Centre) const
	{
		// The kiss-and-cry is shot the way the podium is: from the ice in front, on the same spot (PODIUM_AT).
		if (bKissRunning) { Centre = KissCentre; return true; }
		Centre = PodiumCentre;
		return PodiumSkaters.Num() > 0;
	}
	/** scripts/kiss_cry.gd frame_camera: true while the Kiss & Cry bench runs, with its centre (cm) and 0..1 progress. */
	bool KissCryShot(FVector& Centre, double& Progress) const
	{
		Centre = KissCentre;
		Progress = KissTotal > .001 ? FMath::Clamp(KissClock / KissTotal, 0.0, 1.0) : 0.0;
		return bKissRunning;
	}
	/** scripts/result_reveal.gd: true while a live career result's Kiss & Cry score reveal owns the lower third. */
	bool ResultRevealActive() const { return bKissRunning && bResultReveal; }
	double KissCryClock() const { return KissClock; }
	double KissCryMarksAt() const;
	FString AthleteDisplayName() const;
	/** The catalog's rink (minX, maxX, minY, maxY, corner, in sim metres), for the HUD's map. */
	TSharedPtr<FJsonObject> RinkShape() const
	{
		const TSharedPtr<FJsonObject>* Found = nullptr;
		return Catalog.IsValid() && Catalog->TryGetObjectField(TEXT("rink"), Found) ? *Found : nullptr;
	}
	TSharedPtr<FJsonObject> CatalogObject() const { return Catalog; }
	/** The broadcast's announcement (main.gd broadcast.announce): a title, its detail, and the seconds it has left. */
	const FString& AnnouncementTitle() const { return AnnounceTitle; }
	/** The judges' GOE marks for the element just called, shown under it (empty otherwise). */
	const TArray<double>& AnnouncementPanel() const { return AnnouncePanel; }
	/** The animation just begun (game/choreo.ts's plan label: a landing's exit, a fall, a rise, the bow), and its seconds left. */
	const FString& Caption() const { return CaptionText; }
	/** A finished career or Composer program with its protocol: the hall rises and tributes come down. */
	bool RevealsScores() const;
	double CaptionLeft() const { return CaptionTime; }
	const FString& AnnouncementDetail() const { return AnnounceDetail; }
	double AnnouncementLeft() const { return AnnounceLeft; }
	/** Godot's photosensitivity policy: presentation flashes only; simulation and rumble are unchanged. */
	bool FlashesEnabled() const { return bFlashesEnabled; }
	const FString& Notice() const { return NoticeText; }
	const FString& Setup() const { return SetupId; }
	bool Operational() const { return bOperational; }
	bool Faulted() const { return bFaulted; }
	int32 CameraMode() const;
	FString CameraName() const;
	FString ElementTitle(const FString& Id) const;

private:
	void Configure();
	void StartRun();
	void OnReply(const FIceBridge::FReply& Reply);
	void Fail(const FString& Message);
	void Present(const FIceFrame& Frame, bool bSnap);
	/** game/warmup.ts: each rival of the group in their own model and costume, posed from their own sim state. */
	void PresentWarmup(bool bSnap);
	/** game/aurora.ts & game/ghost.ts: live 3D Aurora constellation hologram partner or lesson/free-skate AI Ghost. */
	void PresentCompanion(bool bSnap);
	void StartFreeVenue(const FString& VenueId);
	/** game/podium.ts: the result's top three on their blocks; cleared by the next run. */
	void BuildPodium();
	/** The podium from a list of rows (game/podium.ts PodiumPlace): a result's, or a preview's. */
	void BuildPodiumFrom(const TArray<TSharedPtr<FJsonValue>>& Rows);
	void ClearPodium();
	/**
	 * game/kisscry.ts, after scripts/kiss_cry.gd: you and coach Mara on the bench in front of its
	 * board, waiting for the marks, then your reaction, then a wave; then the podium. From a career
	 * result's kissAndCry (or a preview's). Each clip of its sequences plays for its seconds.
	 */
	void BuildKissCry(const TSharedPtr<FJsonObject>& KissCry);
	/** Advances the bench's clock; when the last clip has played, the bench goes and the podium comes. */
	void StepKissCry(float Dt);
	void ClearKissCry();
	/** scripts/main.gd finish_result_reveal: ends or skips the Kiss & Cry reveal onto the podium and full results. */
	void FinishResultReveal();
	/**
	 * main.gd toggle_instant_replay: the run waits (and any menu stays under it) while the
	 * highlight plays; the skater takes the live frame back after. A podium or bench on the
	 * ice steps aside for it. False, with a notice, when nothing has been skated yet.
	 */
	bool StartReplay();
	void StopReplay();
	/** Plays the replay's snapshot on the skater, from Tick. */
	void StepReplay(float Dt);
	/**
	 * main.gd enter_photo_mode: from the pause menu of a run that can resume, not during a replay,
	 * the podium or the kiss-and-cry. The sim stays held and the menu waits underneath; the camera
	 * starts where it was.
	 */
	void EnterPhotoMode();
	/** main.gd exit_photo_mode: back to the pause menu, which owns the HUD from there. */
	void ExitPhotoMode();
	/** main.gd save_photo: a PNG under Saved/Photos, named by tick and count; only on the player's press. */
	void SavePhoto();
	/** main.gd step_photo: orbit, tilt and zoom from the sticks; the toast's clock; the save's result. */
	void StepPhoto(float Dt);
	/** game/cast.ts via the catalog: a rival's look (model and costume), or null. */
	TSharedPtr<FJsonObject> RivalLook(const FString& Name) const;
	/** Content/Generated/skaters.json: a skeletal mesh path by folder, or empty. */
	FString SkaterAsset(const FString& Folder) const;
	/** The player's own skater model (Settings), for when a run's skater wears no body of their own. */
	FString OwnSkaterAsset() const;
	/** A skater for the warm-up or the podium, in a rival's model and costume (or yours). */
	AIceSkater* SpawnFieldSkater(const FString& Name, bool bYou);
	void HandleMenus();
	/** Opens the menu on a page (the bottom of its stack); the run waits underneath. */
	void OpenMenu(const FString& PageId = TEXT("home"));
	void CloseMenu();
	void PushPage(const FString& PageId);
	/** Back: the page before, or the ice when there is a run to go back to. */
	void PopPage();
	/** The current page again, from the latest snapshot, keeping the focus where it was. */
	void RebuildPage();
	void BuildPage(const FString& Id, FMenuPage& Out);
	void BuildHome(FMenuPage& P);
	void BuildSeason(FMenuPage& P);
	void BuildEvent(FMenuPage& P);
	void BuildTraining(FMenuPage& P);
	void BuildStyle(FMenuPage& P);
	void BuildComposer(FMenuPage& P);
	void BuildWardrobe(FMenuPage& P);
	void BuildDesign(FMenuPage& P);
	/** game/skates.ts: the Skates page, the choice sent to the bridge, and the look worn on the skater. Cosmetic only. */
	void BuildSkates(FMenuPage& P);
	void PickSkates(const TSharedPtr<FJsonObject>& Choice);
	void WearSkates();
	void BuildLessons(FMenuPage& P);
	void BuildSettings(FMenuPage& P);
	void BuildResult(FMenuPage& P);
	/** A career program laid on its music (game/composer.ts through the bridge's timeline op). */
	void BuildMusic(FMenuPage& P);
	/** Every animation game/choreo.ts has, played on demand on the showcase skater. */
	void BuildGallery(FMenuPage& P);
	/** main.gd's controller page: tuning, the feet layout, the bindings, defaults. */
	void BuildController(FMenuPage& P);
	// game/modes.ts, game/creator.ts, game/backstories.ts (2026-11-11): IceRunModes.cpp.
	void BuildArcade(FMenuPage& P);
	void BuildExhibition(FMenuPage& P);
	void BuildCreation(FMenuPage& P);
	void BuildCreate(FMenuPage& P);
	void BuildCast(FMenuPage& P);
	void BuildShowcase(FMenuPage& P);
	void BuildDance(FMenuPage& P);
	void BuildNewCareer(FMenuPage& P);
	void BuildCareerStyle(FMenuPage& P);
	/** The skater, program and dance pickers Exhibition and the showcase share. */
	void AddPickers(FMenuPage& P, const FString& DefaultProgram);
	/** A run with a skater, a program or a dance: the arcade's first round, an exhibition, a showcase. */
	void StartWith(const FString& Mode, const TSharedRef<FJsonObject>& Extra);
	void StartPicked(const FString& Mode);
	void SheetOp(const TSharedRef<FJsonObject>& Options);
	void StudioOp(const TSharedRef<FJsonObject>& Options);
	/** Dress the skater as whoever skates this run: a rival's model and costume, or a created skater's costume. */
	void WearWho();
	/** The first empty slot on a Creation shelf (skaters, programs, dances), or -1. */
	int32 FirstEmpty(const TCHAR* Shelf) const;
	void TimelineOp(const TSharedRef<FJsonObject>& Options);
	/** A few seconds of a track from a point in it, to hear where a bar falls. */
	void PreviewMusic(int32 Track, double At);
	void MoveFocus(int32 By);
	void SendOp(const FString& Op, const TSharedRef<FJsonObject>& Payload);
	/** The costume list: the catalog's presets, then your atelier designs that exist. */
	TArray<TSharedPtr<FJsonObject>> Costumes() const;
	void WearCostume();
	void LoadSkaterModel();
	void LoadPreferences();
	void SavePreferences() const;
	FString PreferencesPath() const;
	/** A catalog list by key, or empty. */
	const TArray<TSharedPtr<FJsonValue>>& CatalogList(const TCHAR* Key) const;
	TSharedPtr<FJsonObject> CareerObject() const;
	/** A lesson needs its setup in force first: the course and its words are that pad's (main.gd start_lesson). */
	void StartLesson(const FString& Course, const FString& NeededSetup);
	void StartMode(const FString& Mode, int32 Event = 0);
	/** Options a picked run adds to start (character, program, dance); kept for "Skate it again". */
	TSharedPtr<FJsonObject> RunExtra;
	FString PickCharacter = TEXT("career");
	int32 PickProgram = -1;
	int32 PickDance = -1;
	int32 SheetSlot = -1;
	FString SheetFrom = TEXT("stamina");
	int32 DanceSlot = -1;
	TSharedPtr<FJsonObject> DanceDraft;
	/** The last run dressed the skater as someone else (WearWho); the next run puts your own model back. */
	bool bWearingWho = false;
	void ChangeSetup(int32 By);
	/** game/easy.ts: turn Easy mode on or off; a free skate restarts with it, any other run takes it from the next. */
	void ToggleEasy();
	/** The Easy mode row, shared by Home and Settings. */
	void AddEasyLine(FMenuPage& P);
	bool RunLive() const { return Latest.bValid && !Latest.bFinished; }
	FString SetupName(const FString& Id) const;
	void SmokeStep(float Dt);
	void ShotStep(float Dt);
	AIceRunPlayerController* Player() const;

	FIceBridge Bridge;
	TSharedPtr<FJsonObject> Catalog;
	FIceFrame Latest;
	double TickDebt = 0.0;
	// The debt clamp, counted (main.gd count_debt): ticks owed past the 12-tick cap are discarded,
	// so the program clock falls behind the wall clock. Per run.
	double DebtDropped = 0.0;  // sim ticks the clamp discarded
	int32 DebtFrames = 0;      // frames on which it discarded any
	double DebtHigh = 0.0;     // the highest debt reached, in ticks
	double DebtEpisode = 0.0;  // ticks discarded by the saturation still going on
	void CountDebt(double Lost);
	void ResetDebt();
	bool bOperational = false;
	bool bFaulted = false;
	bool bPlaying = false;
	bool bSnapNext = true;
	FString NoticeText;

	FString SetupId = TEXT("explorer");
	double Assistance = .75;
	int32 Scheme = 3;
	bool bBeginner = false;
	bool bCruise = false;
	FString RunMode = TEXT("free");
	int32 EventIndex = 0;
	/** A lesson's course: "trust" (game/tutorial.ts) or a setup's own (game/padcourse.ts). */
	FString Course = TEXT("trust");
	/** Free skating's own ice (the bridge's options.venue, e.g. frozen-river): -IceVenue=. Empty is the mode's venue. */
	FString FreeVenue;
	/** The steadying hand (game/steady.ts): empty follows the setup's default, else off / light / firm. */
	FString SteadyChoice;
	/** game/tiers.ts: the router's tier as the player's own assist choice (main.gd's "Assist tier"): empty, club, novice or senior. */
	FString TierChoice;
	/** game/easy.ts: the player's Easy mode switch (the bridge's options.easy), saved with the preferences; -IceEasy turns it on. */
	bool bEasy = false;
	/** game/motion/dance.ts: the style whose arms dress a run, empty for none (presentation only). */
	FString DanceStyle;

	bool bPaused = false;
	FMenuPage MenuPage;
	TArray<FString> PageStack;
	TArray<int32> FocusStack;
	int32 MenuAt = 0;
	bool bShotsWithoutMenu = false;
	/** The career event the briefing page shows. */
	int32 FocusEvent = 0;
	/** The element the "+ Add" lines would add, by catalog order. */
	int32 AddPick = 0;
	/** The atelier: the slot being designed, and the design as it stands (game/atelier.ts). */
	int32 DesignSlot = 0;
	int32 DesignStart = 0;
	TSharedPtr<FJsonObject> Design;
	/** The Composer's program (main.gd's sequence), up to 16 phrases. */
	TArray<FString> Sequence = {TEXT("glide"), TEXT("edge"), TEXT("jump"), TEXT("spin"), TEXT("pose")};
	/** The wardrobe: which skater model, which costume (presets first, then your designs). */
	int32 CharacterIndex = 0;
	int32 CostumeIndex = 0;
	int32 SkatesPreset = 0;
	/** The skates chosen (catalog.skates ids, kept in preferences as an optional field) and the look the bridge resolved. */
	TSharedPtr<FJsonObject> SkatesChoice;
	TSharedPtr<FJsonObject> SkatesLook;
	/** Free skate's skater level (sim/profile.ts SAMPLE_PROFILES), sent as configure's profile. */
	int32 ProfileIndex = 0;
	/** Free skate's music (catalog tracks), sent as configure's track; the career plays its own. */
	int32 TrackIndex = 0;
	bool bMusicOn = true;
	bool bMusicPaused = false;
	/** game/motion/intro.ts: the music waits while she stands at her start spot before a program. */
	bool bMusicWaiting = false;
	/** Plays the run's own track from its start (the snapshot's track: a career program's laid music, else yours). */
	void StartMusic();
	USoundBase* TrackSound(int32 Track) const;
	/** Seconds the bar's preview has left to play (it fades then). */
	double PreviewLeft = 0.0;
	/** The engine's refusal of the last thing asked on this page (No room, The event asks for that one). */
	FString PageNotice;
	/** The cue being taken out on the music page, among your own. */
	int32 RemovePick = 0;
	void Announce(const FString& Title, const FString& Detail);
	/** Where a run is, for its first announcement: a career event's venue, else the mode. */
	FString RunPlace() const;
	/** After each frame: a landing's thud, the crowd's swell, the pad's rumble, and its announcement (main.gd). */
	void SenseLanding();
	/** After each frame in free skate: the bridge's practice note (game/practicenote.ts), announced once. */
	void SensePractice();
	FString AnnounceTitle;
	FString AnnounceDetail;
	double AnnounceLeft = 0.0;
	int32 LastLandingTick = -1;
	int32 LastPracticeTick = -1;
	FIceInstantReplay Replay;
	/** What the replay hid or showed, to put back: the skater's own hidden state, the podium and bench. */
	bool bReplaySkaterHidden = false;
	/** A frame still in flight when the replay began posed the skater live; the replay poses it again. */
	bool bReplayRepose = false;
	/** -IceInstantReplay=<seconds>: start the replay that far into the run, for stills. */
	double ReplayAtSeconds = -1.0;
	/** main.gd's photo mode: the orbit (yaw and pitch in radians, distance in metres), the toast, the saves. */
	bool bPhotoMode = false;
	double PhotoYaw = 0.0;
	double PhotoPitch = .35;
	double PhotoDist = 6.0;
	FString PhotoToastText;
	double PhotoToastTime = 0.0;
	int32 PhotoSaved = 0;
	/** A save asked for: the toast stays off the captured frame, then reports the file. */
	FString PhotoPending;
	double PhotoWaited = 0.0;
	/** -IcePhotoMode=<seconds>: pause and enter photo mode that far into the run, for stills. */
	double PhotoAtSeconds = -1.0;
	/** Then one save this many seconds later, as a press of A would (negative: none). */
	double PhotoSaveIn = -1.0;
	/** The pad shakes on a landing (main.gd rumble_enabled; Settings → Controller vibration). */
	bool bRumbleOn = true;
	/** Godot main.gd flashes_enabled: default on, affecting venue/celebration flashes only. */
	bool bFlashesEnabled = true;
	/** main.gd paddle_layout, kept here for the preferences and handed to the controller. */
	int32 PaddleLayout = 0;
	/** game/choreo.ts's style of movement: classical, contemporary, athletic, showman. Sent with configure. */
	FString StyleId = TEXT("classical");
	/** Asks the bridge for a preview plan (game/choreo.ts) and plays it on the showcase skater. */
	void PreviewChoreo(const TSharedRef<FJsonObject>& Options);
	FString CaptionText;
	double CaptionTime = 0.0;
	TArray<double> AnnouncePanel;
	/** The scores' moment (main's Kiss & Cry begins): the hall rises by the place, and tributes come down from the stands. */
	void OnReveal();
	/** OnReveal has run for this program (reset with each run). */
	bool bTributesThrown = false;
	int32 CaptionPlan = 0;
	/**
	 * The controller profile (game/controller.ts: stick deadzone and curve, lean and trigger
	 * sensitivity, the feet layout, the bindings): the bridge's, as its `controller` op last
	 * returned it, kept in the preferences and sent once the engine is up.
	 */
	TSharedPtr<FJsonObject> ControllerProfile;
	/** Sends a changed profile; the bridge's reply becomes ControllerProfile and is saved. */
	void SendControllerProfile(const TSharedPtr<FJsonObject>& Profile);
	/** An atelier slot just kept: worn once the wardrobe comes back with it. */
	int32 PendingWearSlot = -1;
	/** The title screen comes up once, over the first run. */
	bool bTitleShown = false;
	/** Seconds since the run finished, or -1: the menu opens once the result has been seen. */
	double FinishedFor = -1.0;
	/** Content/Generated/skaters.json's name for the model, or an object path with -IceModel=. */
	FString SkaterName = TEXT("Athlete");
	FString ModelPath;

	TArray<double> ShotTimes;
	FString ShotDir;
	double ShotClock = 0.0;
	bool bShotClockStarted = false;
	int32 ShotsTaken = 0;
	int32 StartCamera = 0;

	/** -IceMenuTest: the menus driven headless, a player's way through them; prints UNREAL_MENUS_PASS. */
	bool bMenuTest = false;
	int32 MenuTestStage = 0;
	double MenuTestClock = 0.0;
	double MenuTestValue = 0.0;
	/** The career run in the walk carried its music cues. */
	bool bMenuTestSawCues = false;
	void MenuTestStep(float Dt);
	const FMenuItem* FindItem(const FString& Prefix) const;
	bool AcceptItem(const FString& Prefix);
	bool AdjustItem(const FString& Prefix, int32 By);
	bool bPrefsLoaded = false;

	bool bAuto = false;
	/** -IceScript: the smoke test's pad script drives an ordinary run (stills of a program's end). */
	bool bScripted = false;
	bool bSmoke = false;
	double SmokeSeconds = 0.0;
	int32 SmokeStage = 0;

	UPROPERTY()
	TObjectPtr<AIceSkater> Skater;

	/** The pairs partner (main.gd's partner: the sim skates them too), shown only in pairs. */
	UPROPERTY()
	TObjectPtr<AIceSkater> Partner;
	/** game/warmup.ts: the group on the ice before a career program, by name. */
	UPROPERTY()
	TMap<FString, TObjectPtr<AIceSkater>> WarmupSkaters;
	/** game/podium.ts: the three skaters and their blocks. */
	UPROPERTY()
	TArray<TObjectPtr<AIceSkater>> PodiumSkaters;
	/** game/podium.ts: each podium skater's clip, by index; its baked track arrives by motionTrack. */
	TArray<FString> PodiumClips;
	UPROPERTY()
	TArray<TObjectPtr<AActor>> PodiumBlocks;
	FVector PodiumCentre = FVector::ZeroVector;
	bool bPodiumBuilt = false;
	/** game/kisscry.ts: you and Mara (KissCrew[0], [1]), the bench, its board and title. */
	UPROPERTY()
	TArray<TObjectPtr<AIceSkater>> KissCrew;
	UPROPERTY()
	TArray<TObjectPtr<AActor>> KissProps;
	/** Each one's sequence: the clip and its seconds, in order (kissAndCry.sequence, .coachSequence). */
	TArray<TPair<FString, double>> KissSequence[2];
	/** The clip each one is playing, by index into their sequence; -1 before the first. */
	int32 KissPlaying[2] = {-1, -1};
	/** Baked clips by id, as they arrive (motionTrack); a clip due before its track starts when it lands. */
	TMap<FString, TSharedPtr<FJsonObject>> KissTracks;
	double KissClock = 0.0;
	double KissTotal = 0.0;
	double KissTrackWait = 0.0;
	FVector KissCentre = FVector::ZeroVector;
	bool bKissRunning = false;
	bool bResultReveal = false;
	/** This result's bench has been sat through: the podium follows, and the bench is not built again. */
	bool bKissDone = false;
	/** The next pairs run is the 90-second challenge. */
	bool bPairsChallenge = false;
	/** Selected Aurora reference pose pass (-1 = live constellation mirror, 0..N-1 = AURORA_REFERENCE_LIBRARY). */
	int32 AuroraRefIndex = -1;
	/** Best floating-rink time on this machine, s (0 before the first); kept in preferences (main.gd floating_best). */
	double FloatingBest = 0.0;
	bool bFloatingBestEasy = false;
	bool bFloatingRecorded = false;
	bool bGhostEnabled = false;
	bool bCommentaryEnabled = true;
	int32 CompanionKind = 0;

	UPROPERTY()
	TObjectPtr<AIceSkater> CompanionSkater;

	UPROPERTY()
	TObjectPtr<AIceRink> Rink;

	UPROPERTY()
	TObjectPtr<AIceShotCamera> ShotCamera;

	UPROPERTY()
	TObjectPtr<class UAudioComponent> Music;

	/** The music page's bar preview: its own voice, so the run's paused music keeps its place. */
	UPROPERTY()
	TObjectPtr<class UAudioComponent> Preview;

	/** The blade, the crowd and a landing's thud, made live (IceSound), and the voice it plays on. */
	UPROPERTY()
	TObjectPtr<UIceSound> IceSound;

	UPROPERTY()
	TObjectPtr<class UAudioComponent> Ambience;
};
