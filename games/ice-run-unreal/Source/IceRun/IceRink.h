#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "IceFrame.h"
#include "IceRink.generated.h"

class UProceduralMeshComponent;
class UMaterialInterface;
class UMaterialInstanceDynamic;

/** A lesson's travel target (game/tutorial.ts TutorialTarget): sim metres, a reach, a kind. */
struct FIceTarget
{
	double X = 0.0;
	double Y = 0.0;
	double R = 1.8;
	FString Kind;
	bool operator==(const FIceTarget& O) const { return X == O.X && Y == O.Y && R == O.R && Kind == O.Kind; }
};

/**
 * The sheet, its boards and the hall around it, built from the bridge
 * catalog's rink (game/rink.ts RINK: a 56 m rounded square, 9 m corners) and
 * after scripts/arena.gd's venue: concrete, raked banks, a dark roof, a grid
 * of roof fixtures. Both blades' tracings are cut into the ice as the run goes.
 */
UCLASS()
class AIceRink : public AActor
{
	GENERATED_BODY()

public:
	AIceRink();
	virtual void BeginPlay() override;

	/** Builds everything from the catalog's rink {minX,maxX,minY,maxY,corner}. */
	void Build(double MinX, double MaxX, double MinY, double MaxY, double Corner);
	/** Cuts this frame's trace samples into the ice (arena.gd add_traces). */
	void AddTraces(const TArray<FIceTraceSample>& Samples, int32 LiftedBlade);
	void ClearTraces();
	int32 TraceCount() const { return Traces; }
	/** The course on the ice for a mode: the rookie's gates and cones, the light course's lights (arena.gd set_course). */
	void SetCourse(const FString& Mode, const TSharedPtr<FJsonObject>& Catalog);
	/**
	 * arena.gd update_course, called with each frame: the rookie's gates stay up, blue to carve and
	 * amber to jump, the next one bright and breathing, the cleared ones small and dark; the light
	 * course shows only its next light, bobbing above the ice. Seconds is real time (Godot's ticks).
	 */
	void UpdateCourse(int32 Index, double Seconds);
	/** A lesson's travel targets: rings to reach, a cone to round; the next one glows. Rebuilt only when they change. */
	void SetTutorialTargets(const TArray<FIceTarget>& Targets, int32 Next);
	/** An arrow on the ice, a little ahead of the skater, pointing at a sim-space target; hidden without one. */
	void PointArrow(const FVector& Skater, const TOptional<FVector2D>& Aim);
	/** arena.gd react: the audience rises on a landing (1 for a clean one) and settles over a few seconds. */
	void CrowdReact(double Amount);
	/** Each frame: where the skater is, for the audience's heads, and how roused the hall still is. */
	void UpdateCrowd(const FVector& SkaterAt, float Dt);
	/**
	 * After a program the hall loved: bouquets and plush toys thrown from the stands onto the ice
	 * around her, flying under gravity and lying where they land until the next run.
	 */
	void ThrowTributes(int32 Count, const FVector& Around);
	void StepTributes(float Dt);
	void ClearTributes();

	/** Photosensitivity policy for stadium flash strength; clamped and presentation-only. */
	void SetFlashPolicy(double Policy);
	/** Per-frame animation for Silicon Bus Voltage Overload traces and Alaskan Aurora Borealis curtains. */
	void UpdateSpecialVenue(double Elapsed, double ChargeNorm, bool bOverload);

	/**
	 * tools/ice-lab/game/venues.ts: rebuild the room around the same ice for a venue from the bridge
	 * catalog's `venues`. Presentation only: the sheet, the boards and the sim never change. Light
	 * levels arrive as multipliers on the values Build() and Lights() set, which ARE the Grand Prix,
	 * so the Grand Prix leaves the hall as it was (plus its banners and fascia text, new here).
	 */
	void ApplyVenue(const TSharedPtr<FJsonObject>& Venue);
	/** Finds `Id` in Catalog's `venues` and applies it, or the Grand Prix when it is not there. */
	void ApplyVenueById(const FString& Id, const TSharedPtr<FJsonObject>& Catalog);
	const FString& VenueId() const { return CurrentVenue; }

	/** The roof and its fixtures: the high Rink camera looks down through them (main.gd's roof cutaway). */
	const TArray<TWeakObjectPtr<UPrimitiveComponent>>& Roof() const { return RoofParts; }

	/** A surface of one colour; the project's parametric material when built, an engine one otherwise. */
	UMaterialInstanceDynamic* Surface(const FLinearColor& Color, float Roughness, float Metallic = 0.f, float Emissive = 0.f);

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UProceduralMeshComponent> Sheet;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UProceduralMeshComponent> Boards;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UProceduralMeshComponent> RinkGlass;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UProceduralMeshComponent> Grooves;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UProceduralMeshComponent> Markers;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UProceduralMeshComponent> Lesson;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UProceduralMeshComponent> Arrow;

private:
	UStaticMeshComponent* Box(const FVector& Size, const FVector& Center, double YawDegrees, UMaterialInterface* Material, bool bShadow = true);
	void RecaptureSky();
	void Lights();
	void FlushGrooves();

	// ── venues ──
	/** Shows the seats whose draw is over 1 - Fraction; at .86, exactly the audience SeatCrowd always seated. */
	void SetCrowd(double Fraction);
	void ClearDressing();
	/** A box that belongs to the current venue and goes when it changes. */
	UStaticMeshComponent* Dress(const FVector& Size, const FVector& Center, double YawDegrees, UMaterialInterface* Material, bool bShadow = false);
	/** Text that belongs to the current venue, facing along Yaw (the ice, for the banks' signs). */
	class UTextRenderComponent* Words(const FString& Text, const FVector& At, double YawDegrees, float WorldSize, const FLinearColor& Color);
	class USpotLightComponent* DressSpot(const FVector& At, const FVector& Aim, const FLinearColor& Color, float Candelas, float Cone, float Radius);
	/** Empty until the first venue is applied, so the first run always dresses the hall. */
	FString CurrentVenue;
	FVector HallMiddle = FVector::ZeroVector;
	/** The boards' outline, for the outdoor rink's string lights. */
	TArray<FVector> RinkOutline;
	TArray<TWeakObjectPtr<UPrimitiveComponent>> HallParts;
	TArray<TWeakObjectPtr<USceneComponent>> Dressing;
	TArray<FTransform> CrowdTransforms;
	TArray<float> CrowdFill;
	UPROPERTY()
	TArray<TObjectPtr<class USpotLightComponent>> RoofSpots;
	UPROPERTY()
	TArray<TObjectPtr<class USpotLightComponent>> HouseSpots;
	UPROPERTY()
	TObjectPtr<class UDirectionalLightComponent> KeyLight;
	UPROPERTY()
	TObjectPtr<class UExponentialHeightFogComponent> HallFog;
	UPROPERTY()
	TObjectPtr<class UPostProcessComponent> HallGrade;
	UPROPERTY()
	TObjectPtr<UMaterialInstanceDynamic> ConcreteMaterial;

	UPROPERTY()
	TObjectPtr<UMaterialInstanceDynamic> SheetMaterial;

	UPROPERTY()
	TObjectPtr<UMaterialInstanceDynamic> RibbonMaterial;

	UPROPERTY()
	TObjectPtr<UMaterialInstanceDynamic> JumbotronMaterial;

	/** arena.gd board_leds: the LED dasher panels on the boards' inner face, lit at the arena, broadcast and gala. */
	UPROPERTY()
	TObjectPtr<UProceduralMeshComponent> BoardLeds;

	UPROPERTY()
	TObjectPtr<UMaterialInstanceDynamic> BoardLedMaterial;

	/** The roof corners' volumetric shafts, whose strength and colour follow the venue (arena.gd beam_mat). */
	UPROPERTY()
	TObjectPtr<UMaterialInstanceDynamic> BeamMaterial;

	UPROPERTY()
	TObjectPtr<UMaterialInterface> SurfaceBase;

	UPROPERTY()
	TObjectPtr<UMaterialInterface> IceBase;

	UPROPERTY()
	TObjectPtr<UMaterialInstanceDynamic> GrooveMaterial;

	UPROPERTY()
	TObjectPtr<class USkyLightComponent> Sky;

	/** arena.gd's audience, seated on the four banks (Content/Generated/crowd.json's spectator and M_Crowd). */
	void SeatCrowd(const FVector& Middle);
	/**
	 * The officials and the kiss and cry: nine judges at a long table behind the boards mid-side (the
	 * crowd's own model, so their heads follow her too), and the booth where the scores are heard.
	 */
	void Officials(const FVector& Middle);
	/** A word or two in the hall, facing the ice. */
	void Sign(const FString& Text, const FVector& At, double YawDegrees, float Size, const FColor& Colour);
	UPROPERTY()
	TObjectPtr<class UInstancedStaticMeshComponent> Crowd;
	UPROPERTY()
	TObjectPtr<UMaterialInstanceDynamic> CrowdMaterial;
	double CrowdMood = 0.0;
	double CelebratePulse = 0.0;
	double FlashPolicy = 1.0;
	/** The spectator body and its M_Crowd look, kept for the judges' panel (seated the same way). */
	UPROPERTY()
	TObjectPtr<class UStaticMesh> CrowdBody;
	UPROPERTY()
	TObjectPtr<UMaterialInterface> CrowdLook;

	/** arena.gd add_judges: the judges' panel rinkside at centre ice (venues.ts judges). */
	void SeatJudges();
	/** The judges' own crowd material: they follow the skater but never cheer. Null when the venue has no panel. */
	UPROPERTY()
	TObjectPtr<UMaterialInstanceDynamic> JudgesMaterial;

	/** Tributes: red, pink and white bouquets and plush bears, each its own instanced mesh. */
	UPROPERTY()
	TArray<TObjectPtr<class UInstancedStaticMeshComponent>> TributeKinds;
	struct FTribute
	{
		int32 Kind = 0;
		FVector At = FVector::ZeroVector;
		FVector Velocity = FVector::ZeroVector;
		FRotator Turn = FRotator::ZeroRotator;
		FRotator Spin = FRotator::ZeroRotator;
		bool bDown = false;
	};
	TArray<FTribute> Tributes;
	FRandomStream TributeRandom;

	TArray<TWeakObjectPtr<UPrimitiveComponent>> RoofParts;
	TArray<TWeakObjectPtr<UPrimitiveComponent>> CourseParts;
	UPROPERTY()
	TArray<TObjectPtr<UMaterialInstanceDynamic>> MarkerMaterials;
	TArray<FVector> MarkerCentres;
	TArray<bool> MarkerJumps;
	/** cm: a marker's own ring radius (the figure eight's 6 m circles); 0 is the gate's torus. */
	TArray<double> MarkerRadii;
	/** cm: how wide a ring with its own radius is, inward from that radius. */
	TArray<double> MarkerBands;
	bool bMarkerGates = false;
	int32 CourseKind = 0;
	int32 Target = -1;
	/** Lays course marker Section's flat ring at Scale, Lift cm above where SetCourse put it. */
	void LayMarker(int32 Section, double Scale, double Lift, bool bCreate);
	TArray<FIceTarget> LessonTargets;
	int32 LessonNext = -1;
	TArray<TWeakObjectPtr<UPrimitiveComponent>> LessonParts;
	UPROPERTY()
	TArray<TObjectPtr<UMaterialInstanceDynamic>> LessonMaterials;
	void Ring(UProceduralMeshComponent* Mesh, int32 Section, const FVector& Centre, double Inner, double Outer, UMaterialInterface* Material);
	FTimerHandle SkyTimer;

	// ── natural ice (IceRinkNatural.cpp: venues.ts river, tarn, stones; arena.gd add_river, add_tarn) ──
	/** The river or the tarn: no boards and no slab, the long sheet, its stones, banks, woods and sky. Undone off them. */
	void SetNaturalIce(const TSharedPtr<FJsonObject>& Venue, const TSharedPtr<FJsonObject>& Light);
	/** Special outdoor/thematic venues (IceRinkSpecialVenues.cpp): Water Treatment Works, Silicon Bus, Glacier Fjord, Alaskan Aurora Night Lake. */
	void SetSpecialVenue(const TSharedPtr<FJsonObject>& Venue, const TSharedPtr<FJsonObject>& Light);
	void BuildAuroraCurtains(double Phase);
	/** The lesson's bubble targets as rings frozen in natural ice (M_Ice's Ring0-3), the next one glowing. */
	void UpdateBubbleRings();
	/** A procedural mesh that belongs to the current venue and goes when it changes. */
	UProceduralMeshComponent* DressMesh(UMaterialInterface* Material, bool bShadow = true);
	bool bNaturalIce = false;
	bool bSpecialVenue = false;
	bool bAuroraActive = false;
	bool bCircuitActive = false;
	UPROPERTY()
	TObjectPtr<UMaterialInstanceDynamic> CircuitCyanMat;
	UPROPERTY()
	TObjectPtr<UMaterialInstanceDynamic> CircuitGoldMat;
	UPROPERTY()
	TObjectPtr<UProceduralMeshComponent> AuroraCurtainMesh;
	/** The hall's key light (Lights()), and where it goes back to off natural ice. */
	FRotator HallKeyRotation = FRotator(-68, 32, 0);
	UPROPERTY()
	TObjectPtr<UStaticMeshComponent> FloorSlab;
	UPROPERTY()
	TObjectPtr<UMaterialInterface> RockBase;
	UPROPERTY()
	TObjectPtr<UMaterialInterface> SnowBase;
	UPROPERTY()
	TObjectPtr<UMaterialInterface> SkyBase;
	UPROPERTY()
	TObjectPtr<UMaterialInterface> TintedBase;

	// The groove mesh is cut into sections so each frame rewrites only the newest.
	static constexpr int32 SegmentsPerSection = 2048;
	static constexpr int32 MaxSections = 9;
	TArray<FVector> GrooveVertices;
	TArray<int32> GrooveTriangles;
	TArray<FVector> GrooveNormals;
	TArray<FVector2D> GrooveUVs;
	int32 GrooveSection = 0;
	int32 SectionSegments = 0;
	int32 Traces = 0;
	TOptional<FVector> Previous[2];
	FVector TraceHeading[2] = {FVector::ZeroVector, FVector::ZeroVector};
};
