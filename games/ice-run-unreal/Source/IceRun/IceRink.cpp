#include "IceRink.h"
#include "IceRun.h"
#include "IceSimSpace.h"
#include "ProceduralMeshComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Components/SpotLightComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/SkyLightComponent.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Components/PostProcessComponent.h"
#include "Engine/StaticMesh.h"
#include "Materials/MaterialInterface.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Components/TextRenderComponent.h"
#include "Components/PointLightComponent.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "TimerManager.h"
#include "Components/TextRenderComponent.h"

namespace
{
	constexpr double BoardHeight = 107.0; // cm, a rink's boards
	constexpr double BoardThickness = 12.0;
	constexpr double RailHeight = 6.0;
	constexpr double GrooveWidth = 1.1; // cm, arena.gd's groove
	constexpr double GrooveLift = .4;   // cm above the sheet
	constexpr double TraceStep = .05;   // m sideways off a blade's own line that no edge can carve
	constexpr int32 CornerSegments = 24;
	// Emissive is in the lit rink's own units: at EV100 9 a surface needs about 600 nits to read white.
	constexpr float DimGlow = 60.f;
	constexpr float TargetGlow = 1600.f;

	FLinearColor Hex(const TCHAR* Code) { return FLinearColor::FromSRGBColor(FColor::FromHex(Code)); }

	/** Godot's Color.darkened(By): each sRGB channel times 1 - By, then to linear like Hex. */
	FLinearColor Darkened(const TCHAR* Code, float By)
	{
		FColor C = FColor::FromHex(Code);
		C.R = uint8(FMath::RoundToInt(C.R * (1.f - By)));
		C.G = uint8(FMath::RoundToInt(C.G * (1.f - By)));
		C.B = uint8(FMath::RoundToInt(C.B * (1.f - By)));
		return FLinearColor::FromSRGBColor(C);
	}

	// arena.gd set_course / update_course: a gate to carve, a gate to jump, the light course's light.
	const TCHAR* const CarveGate = TEXT("9fc7d5");
	const TCHAR* const JumpGate = TEXT("e5b06d");
	const TCHAR* const CourseLight = TEXT("d5c29a");
	constexpr double MarkerInner = 170.0, MarkerOuter = 183.0, MarkerLift = .6; // cm: arena.gd's torus, flat on the ice
	constexpr double ClearedScale = .84;  // a cleared gate shrinks
	constexpr double PulseDepth = .06;    // the next marker breathes 6% (sin(ms * .006))
	constexpr double PulseRate = 6.0;     // rad/s
	constexpr double BobRate = 9.0;       // rad/s: the next light bobs (sin(ms * .009))
	constexpr double BobHeight = 6.0;     // cm above the ice, ± BobDepth
	constexpr double BobDepth = 3.0;
	constexpr float ClearedDark = .62f, AheadDark = .28f;

	/**
	 * Adds a triangle facing along Normal, whichever order the corners came in. Unreal's front
	 * face is the one whose corners run clockwise seen from in front: (B-A) x (C-A) points away
	 * from the viewer in its left-handed numbers (measured: the other order culled the sheet).
	 */
	void Triangle(TArray<int32>& Triangles, const TArray<FVector>& Vertices, int32 A, int32 B, int32 C, const FVector& Normal)
	{
		const FVector Face = FVector::CrossProduct(Vertices[B] - Vertices[A], Vertices[C] - Vertices[A]);
		if (FVector::DotProduct(Face, Normal) <= 0.0)
		{
			Triangles.Append({A, B, C});
		}
		else
		{
			Triangles.Append({A, C, B});
		}
	}
}

AIceRink::AIceRink()
{
	PrimaryActorTick.bCanEverTick = false;
	USceneComponent* Root = CreateDefaultSubobject<USceneComponent>(TEXT("Root"));
	SetRootComponent(Root);
	Sheet = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("Sheet"));
	Sheet->SetupAttachment(Root);
	Boards = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("Boards"));
	Boards->SetupAttachment(Root);
	RinkGlass = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("RinkGlass"));
	RinkGlass->SetupAttachment(Root);
	RinkGlass->SetCastShadow(false);
	Grooves = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("Grooves"));
	Grooves->SetupAttachment(Root);
	Grooves->SetCastShadow(false);
	Markers = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("Markers"));
	Markers->SetupAttachment(Root);
	Markers->SetCastShadow(false);
	Lesson = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("Lesson"));
	Lesson->SetupAttachment(Root);
	Lesson->SetCastShadow(false);
	Arrow = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("Arrow"));
	Arrow->SetupAttachment(Root);
	Arrow->SetCastShadow(false);
	Arrow->SetVisibility(false);
	for (UProceduralMeshComponent* Mesh : {Sheet.Get(), Boards.Get(), RinkGlass.Get(), Grooves.Get(), Markers.Get(), Lesson.Get(), Arrow.Get()})
	{
		Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	}
}

void AIceRink::BeginPlay()
{
	Super::BeginPlay();
	// tools/build_content.py makes these; before it has run, the engine's own plain material stands in.
	UMaterialInterface* Generated = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Generated/Materials/M_Surface.M_Surface"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	UMaterialInterface* Ice = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Generated/Materials/M_Ice.M_Ice"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	SurfaceBase = Generated ? Generated : LoadObject<UMaterialInterface>(nullptr, TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"));
	IceBase = Ice ? Ice : SurfaceBase.Get();
	// Natural ice (IceRinkNatural.cpp): its rock, snow, sky and tinted spruces; the plain surface stands in.
	auto Generic = [this](const TCHAR* Path) -> UMaterialInterface*
	{
		UMaterialInterface* Found = LoadObject<UMaterialInterface>(nullptr, Path, nullptr, LOAD_NoWarn | LOAD_Quiet);
		return Found ? Found : SurfaceBase.Get();
	};
	RockBase = Generic(TEXT("/Game/Generated/Materials/M_Rock.M_Rock"));
	SnowBase = Generic(TEXT("/Game/Generated/Materials/M_Snow.M_Snow"));
	SkyBase = Generic(TEXT("/Game/Generated/Materials/M_Sky.M_Sky"));
	TintedBase = Generic(TEXT("/Game/Generated/Materials/M_Tinted.M_Tinted"));
	if (!Generated || !Ice)
	{
		UE_LOG(LogIceRun, Warning, TEXT("Generated materials are missing: run games/ice-run-unreal/tools/prepare.mjs. Plain engine material instead."));
	}
}

UMaterialInstanceDynamic* AIceRink::Surface(const FLinearColor& Color, float Roughness, float Metallic, float Emissive)
{
	UMaterialInstanceDynamic* M = UMaterialInstanceDynamic::Create(SurfaceBase, this);
	M->SetVectorParameterValue(TEXT("Color"), Color);
	M->SetScalarParameterValue(TEXT("Roughness"), Roughness);
	M->SetScalarParameterValue(TEXT("Metallic"), Metallic);
	M->SetScalarParameterValue(TEXT("Emissive"), Emissive);
	return M;
}

void AIceRink::Build(double MinX, double MaxX, double MinY, double MaxY, double Corner)
{
	// The boundary, anticlockwise in the sim's plan: game/rink.ts's rounded rectangle.
	TArray<FVector> Outline;
	const FVector2D Centres[4] = {{MaxX - Corner, MaxY - Corner}, {MinX + Corner, MaxY - Corner}, {MinX + Corner, MinY + Corner}, {MaxX - Corner, MinY + Corner}};
	for (int32 C = 0; C < 4; ++C)
	{
		for (int32 S = 0; S <= CornerSegments; ++S)
		{
			const double A = (C * 90.0 + S * 90.0 / CornerSegments) * UE_DOUBLE_PI / 180.0;
			Outline.Add(IceSimSpace::Point(Centres[C].X + FMath::Cos(A) * Corner, Centres[C].Y + FMath::Sin(A) * Corner));
		}
	}
	const FVector Middle = IceSimSpace::Point((MinX + MaxX) * .5, (MinY + MaxY) * .5);
	RinkOutline = Outline;

	// The sheet: a fan from the middle; the rounded square is convex.
	{
		TArray<FVector> V = {Middle};
		TArray<int32> T;
		TArray<FVector> N;
		TArray<FVector2D> UV;
		V.Append(Outline);
		for (const FVector& P : V)
		{
			N.Add(FVector::UpVector);
			UV.Add(FVector2D(P.X, P.Y) / 400.0);
		}
		for (int32 I = 1; I < V.Num(); ++I)
		{
			Triangle(T, V, 0, I, I == V.Num() - 1 ? 1 : I + 1, FVector::UpVector);
		}
		Sheet->CreateMeshSection_LinearColor(0, V, T, N, UV, {}, {}, false);
		UMaterialInstanceDynamic* IceMaterial = UMaterialInstanceDynamic::Create(IceBase, this);
		IceMaterial->SetVectorParameterValue(TEXT("Color"), Hex(TEXT("eef6fb")));
		IceMaterial->SetScalarParameterValue(TEXT("Roughness"), .06f);
		IceMaterial->SetScalarParameterValue(TEXT("Metallic"), 0.f);
		IceMaterial->SetScalarParameterValue(TEXT("Emissive"), 0.f);
		IceMaterial->SetScalarParameterValue(TEXT("TracingStrength"), 1.f);
		IceMaterial->SetScalarParameterValue(TEXT("OutdoorMode"), 0.f);
		IceMaterial->SetVectorParameterValue(TEXT("SurroundTint"), FLinearColor(.09f, .13f, .19f, 1.f));
		SheetMaterial = IceMaterial;
		Sheet->SetMaterial(0, IceMaterial);
	}

	// The boards: an inner face, a top rail and an outer face round the outline.
	{
		TArray<FVector> Wall, Rail;
		TArray<int32> WallT, RailT;
		TArray<FVector> WallN, RailN;
		const int32 Count = Outline.Num();
		for (int32 I = 0; I < Count; ++I)
		{
			const FVector A = Outline[I];
			const FVector B = Outline[(I + 1) % Count];
			const FVector Along = (B - A).GetSafeNormal();
			const FVector Inward = FVector(Middle - (A + B) * .5).GetSafeNormal2D();
			// The outline is round enough that each piece's own inward normal reads as one wall.
			const FVector In = FVector::CrossProduct(Along, FVector::UpVector).GetSafeNormal() * (FVector::DotProduct(FVector::CrossProduct(Along, FVector::UpVector), Inward) >= 0 ? 1.0 : -1.0);
			const FVector Out = -In * BoardThickness;
			auto Quad = [](TArray<FVector>& V, TArray<int32>& T, TArray<FVector>& N, const FVector& P0, const FVector& P1, const FVector& P2, const FVector& P3, const FVector& Normal)
			{
				const int32 Base = V.Num();
				V.Append({P0, P1, P2, P3});
				N.Append({Normal, Normal, Normal, Normal});
				Triangle(T, V, Base, Base + 1, Base + 2, Normal);
				Triangle(T, V, Base, Base + 2, Base + 3, Normal);
			};
			const FVector H(0, 0, BoardHeight);
			const FVector R(0, 0, BoardHeight + RailHeight);
			Quad(Wall, WallT, WallN, A, B, B + H, A + H, In);
			Quad(Wall, WallT, WallN, A + Out, B + Out, B + Out + H, A + Out + H, -In);
			// The rail overhangs the inner face by 2 cm.
			Quad(Rail, RailT, RailN, A + H + In * 2.0, B + H + In * 2.0, B + R + In * 2.0, A + R + In * 2.0, In);
			Quad(Rail, RailT, RailN, A + R + In * 2.0, B + R + In * 2.0, B + Out + R, A + Out + R, FVector::UpVector);
			Quad(Rail, RailT, RailN, A + Out + H, B + Out + H, B + Out + R, A + Out + R, -In);
		}
		Boards->CreateMeshSection_LinearColor(0, Wall, WallT, WallN, {}, {}, {}, false);
		Boards->CreateMeshSection_LinearColor(1, Rail, RailT, RailN, {}, {}, {}, false);
		Boards->SetMaterial(0, Surface(Hex(TEXT("d8e5e9")), .35f, .12f));
		Boards->SetMaterial(1, Surface(Hex(TEXT("173b51")), .23f, .65f));
		// Tempered competition acrylic rink glass above the board rail (arena.gd rink_glass, hidden outdoors).
		if (UMaterialInterface* GlassBase = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Generated/Materials/M_Glass.M_Glass"), nullptr, LOAD_NoWarn | LOAD_Quiet))
		{
			TArray<FVector> GlassV, GlassN;
			TArray<int32> GlassT;
			TArray<FVector2D> GlassUV;
			constexpr double GlassHeight = 145.0;
			const FVector BaseLift(0, 0, BoardHeight + RailHeight);
			const FVector TopLift(0, 0, BoardHeight + RailHeight + GlassHeight);
			for (int32 I = 0; I < Count; ++I)
			{
				const FVector A = Outline[I], B = Outline[(I + 1) % Count];
				const FVector In = FVector(Middle - (A + B) * .5).GetSafeNormal2D();
				const int32 BaseIdx = GlassV.Num();
				GlassV.Append({A + BaseLift, B + BaseLift, B + TopLift, A + TopLift});
				GlassN.Append({In, In, In, In});
				// UV.y = 0 at the top polished bevel, 1 at the board rail (matches glass.gdshader).
				GlassUV.Append({FVector2D(0.0, 1.0), FVector2D(1.0, 1.0), FVector2D(1.0, 0.0), FVector2D(0.0, 0.0)});
				Triangle(GlassT, GlassV, BaseIdx, BaseIdx + 1, BaseIdx + 2, In);
				Triangle(GlassT, GlassV, BaseIdx, BaseIdx + 2, BaseIdx + 3, In);
			}
			RinkGlass->CreateMeshSection_LinearColor(0, GlassV, GlassT, GlassN, GlassUV, {}, {}, false);
			RinkGlass->SetMaterial(0, UMaterialInstanceDynamic::Create(GlassBase, this));
			HallParts.Add(RinkGlass);
		}
		// arena.gd board_leds: an LED dasher panel on the inner face of every board piece, 84 cm tall
		// about 59 cm up and a centimetre proud of it, M_RibbonLED mapped round the sheet. ApplyVenue
		// lights them at the arena, broadcast and gala (indoors) and hides them elsewhere.
		if (UMaterialInterface* LedBase = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Generated/Materials/M_RibbonLED.M_RibbonLED"), nullptr, LOAD_NoWarn | LOAD_Quiet))
		{
			TArray<FVector> LedV, LedN;
			TArray<int32> LedT;
			TArray<FVector2D> LedUV;
			const FVector Low(0, 0, 59.0 - 42.0);
			const FVector High(0, 0, 59.0 + 42.0);
			for (int32 I = 0; I < Count; ++I)
			{
				const FVector A = Outline[I], B = Outline[(I + 1) % Count];
				const FVector In = FVector(Middle - (A + B) * .5).GetSafeNormal2D();
				const FVector Proud = In * 1.0;
				const int32 BaseIdx = LedV.Num();
				LedV.Append({A + Proud + Low, B + Proud + Low, B + Proud + High, A + Proud + High});
				LedN.Append({In, In, In, In});
				// UV.y = 0 at the panel's top, 1 at its foot, as Godot's QuadMesh.
				LedUV.Append({FVector2D(0.0, 1.0), FVector2D(1.0, 1.0), FVector2D(1.0, 0.0), FVector2D(0.0, 0.0)});
				Triangle(LedT, LedV, BaseIdx, BaseIdx + 1, BaseIdx + 2, In);
				Triangle(LedT, LedV, BaseIdx, BaseIdx + 2, BaseIdx + 3, In);
			}
			if (!BoardLeds)
			{
				BoardLeds = NewObject<UProceduralMeshComponent>(this);
				BoardLeds->SetupAttachment(RootComponent);
				BoardLeds->SetCastShadow(false);
				BoardLeds->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				BoardLeds->RegisterComponent();
			}
			BoardLeds->CreateMeshSection_LinearColor(0, LedV, LedT, LedN, LedUV, {}, {}, false);
			BoardLedMaterial = UMaterialInstanceDynamic::Create(LedBase, this);
			BoardLedMaterial->SetScalarParameterValue(TEXT("WorldMapping"), 1.f);
			BoardLedMaterial->SetScalarParameterValue(TEXT("LedCols"), 520.f);
			BoardLeds->SetMaterial(0, BoardLedMaterial);
			BoardLeds->SetVisibility(false);
		}
	}

	// The hall, after arena.gd: concrete under everything, four raked banks, a dark roof.
	// arena.gd's colours, lifted: under physically scaled light its display tones read nearly black.
	UMaterialInstanceDynamic* Concrete = Surface(Hex(TEXT("6c7c8c")), .88f);
	ConcreteMaterial = Concrete;
	HallMiddle = Middle;
	UMaterialInstanceDynamic* Dark = Surface(Hex(TEXT("2a3646")), .6f, .25f);
	UMaterialInstanceDynamic* Seats = Surface(Hex(TEXT("34557d")), .85f);
	UMaterialInstanceDynamic* Steel = Surface(Hex(TEXT("173b51")), .23f, .65f);
	UMaterialInterface* RibbonBase = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Generated/Materials/M_RibbonLED.M_RibbonLED"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	RibbonMaterial = RibbonBase ? UMaterialInstanceDynamic::Create(RibbonBase, this) : nullptr;
	UMaterialInterface* JumbotronBase = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Generated/Materials/M_Jumbotron.M_Jumbotron"), nullptr, LOAD_NoWarn | LOAD_Quiet);
	JumbotronMaterial = JumbotronBase ? UMaterialInstanceDynamic::Create(JumbotronBase, this) : nullptr;
	const FVector Floor = Middle - FVector(0, 0, 1.0);
	FloorSlab = Box(FVector(10500, 10500, 50), Floor - FVector(0, 0, 26), 0, Concrete);
	RoofParts.Add(Box(FVector(10000, 10000, 40), Middle + FVector(0, 0, 2000), 0, Dark, false));
	for (int32 Side = 0; Side < 4; ++Side)
	{
		const double Yaw = Side * 90.0;
		const FRotator Turn(0, Yaw, 0);
		for (int32 Row = 0; Row < 9; ++Row)
		{
			const double Depth = 3150 + Row * 135;
			const double Height = 50 + Row * 72;
			HallParts.Add(Box(FVector(135, 6900, 60), Middle + Turn.RotateVector(FVector(Depth, 0, Height - 30)), Yaw, Concrete));
			HallParts.Add(Box(FVector(46, 6900, 36), Middle + Turn.RotateVector(FVector(Depth + 30, 0, Height + 18)), Yaw, Seats));
		}
		HallParts.Add(Box(FVector(50, 9100, 1200), Middle + Turn.RotateVector(FVector(4500, 0, 800)), Yaw, Dark));
		HallParts.Add(Box(FVector(30, 7200, 140), Middle + Turn.RotateVector(FVector(4300, 0, 820)), Yaw, Steel));
		HallParts.Add(Box(FVector(12, 7200, 62), Middle + Turn.RotateVector(FVector(4282, 0, 722)), Yaw, RibbonMaterial ? RibbonMaterial.Get() : Surface(Hex(TEXT("daedff")), .24f, 0.f, 2000.f), false));
	}
	// Center-hung 4-sided broadcast Jumbotron (arena.gd, shadow-free per #178).
	RoofParts.Add(Box(FVector(640, 640, 340), Middle + FVector(0, 0, 1150), 0, Dark, false));
	if (JumbotronMaterial)
	{
		for (int32 Side = 0; Side < 4; ++Side)
		{
			const double Yaw = Side * 90.0;
			const FRotator Turn(0, Yaw, 0);
			RoofParts.Add(Box(FVector(8, 590, 285), Middle + Turn.RotateVector(FVector(324, 0, 1150)), Yaw, JumbotronMaterial, false));
		}
	}
	// Soft additive volumetric arena spotlight shafts from the roof corners (arena.gd volumetric_beam, shadow-free).
	if (UMaterialInterface* BeamBase = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Generated/Materials/M_VolumetricBeam.M_VolumetricBeam"), nullptr, LOAD_NoWarn | LOAD_Quiet))
	{
		UStaticMesh* Cone = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cone.Cone"));
		UMaterialInstanceDynamic* BeamMat = UMaterialInstanceDynamic::Create(BeamBase, this);
		BeamMaterial = BeamMat;
		for (const FVector2D CornerPos : {FVector2D(-1400, -1100), FVector2D(1400, -1100), FVector2D(-1400, 1100), FVector2D(1400, 1100)})
		{
			if (!Cone) break;
			UStaticMeshComponent* Shaft = NewObject<UStaticMeshComponent>(this);
			Shaft->SetStaticMesh(Cone);
			Shaft->SetupAttachment(RootComponent);
			Shaft->SetWorldLocationAndRotation(Middle + FVector(CornerPos.X, CornerPos.Y, 780.0), FRotator(0.0, 0.0, 0.0));
			Shaft->SetWorldScale3D(FVector(5.5, 5.5, 15.2));
			Shaft->SetMaterial(0, BeamMat);
			Shaft->SetCastShadow(false);
			Shaft->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			Shaft->RegisterComponent();
			RoofParts.Add(Shaft);
		}
	}
	// Roof trusses and the fixtures' housings.
	for (int32 Z = -2; Z <= 2; ++Z)
	{
		RoofParts.Add(Box(FVector(8600, 14, 14), Middle + FVector(0, Z * 1600, 1600), 0, Steel, false));
		RoofParts.Add(Box(FVector(8600, 14, 14), Middle + FVector(0, Z * 1600, 1800), 0, Steel, false));
		for (int32 X = -2; X <= 2; ++X)
		{
			RoofParts.Add(Box(FVector(300, 80, 18), Middle + FVector(X * 1200, Z * 1100, 1565), 0, Dark, false));
			RoofParts.Add(Box(FVector(270, 62, 3.5), Middle + FVector(X * 1200, Z * 1100, 1553), 0, Surface(Hex(TEXT("daedff")), .24f, 0.f, 20000.f), false));
		}
	}
	SeatCrowd(Middle);
	Officials(Middle);
	Lights();
	UE_LOG(LogIceRun, Log, TEXT("Rink built: %d outline points, sheet %.0f x %.0f m, corner %.0f m."), Outline.Num(), MaxX - MinX, MaxY - MinY, Corner);
}

namespace
{
	/** A colour as arena.gd hands it to its shader: the hex's own values, not converted from sRGB. */
	FLinearColor RawColour(const TCHAR* HexText)
	{
		const FColor C = FColor::FromHex(HexText);
		return FLinearColor(C.R / 255.f, C.G / 255.f, C.B / 255.f);
	}
}

void AIceRink::SeatCrowd(const FVector& Middle)
{
	FString Manifest, MeshPath, MaterialPath;
	TSharedPtr<FJsonObject> Paths;
	if (!FFileHelper::LoadFileToString(Manifest, *FPaths::Combine(FPaths::ProjectContentDir(), TEXT("Generated/crowd.json"))) || !FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Manifest), Paths) || !Paths.IsValid())
	{
		UE_LOG(LogIceRun, Log, TEXT("No audience: Content/Generated/crowd.json is missing; tools/prepare.mjs builds it."));
		return;
	}
	Paths->TryGetStringField(TEXT("mesh"), MeshPath);
	Paths->TryGetStringField(TEXT("material"), MaterialPath);
	UStaticMesh* Body = MeshPath.IsEmpty() ? nullptr : LoadObject<UStaticMesh>(nullptr, *MeshPath, nullptr, LOAD_NoWarn | LOAD_Quiet);
	UMaterialInterface* Look = MaterialPath.IsEmpty() ? nullptr : LoadObject<UMaterialInterface>(nullptr, *MaterialPath, nullptr, LOAD_NoWarn | LOAD_Quiet);
	if (!Body || !Look)
	{
		UE_LOG(LogIceRun, Warning, TEXT("No audience: %s or %s did not load."), *MeshPath, *MaterialPath);
		return;
	}
	CrowdBody = Body;
	CrowdLook = Look;
	Crowd = NewObject<UInstancedStaticMeshComponent>(this);
	Crowd->SetStaticMesh(Body);
	Crowd->SetupAttachment(RootComponent);
	Crowd->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	Crowd->SetCastShadow(false);
	// Per person (M_Crowd): the coat (0-2), the skin (3-5), their own timing (6).
	Crowd->SetNumCustomDataFloats(7);
	CrowdMaterial = UMaterialInstanceDynamic::Create(Look, this);
	Crowd->SetMaterial(0, CrowdMaterial);
	Crowd->RegisterComponent();
	// arena.gd: on each bank nine rows of 113 seats at a 60 cm pitch, in blocks with three-seat aisles
	// every 28, about six seats in seven taken. The spectator faces its +Y once imported: turned to the ice.
	const FLinearColor Coats[] = {RawColour(TEXT("35475e")), RawColour(TEXT("5f5064")), RawColour(TEXT("939495")), RawColour(TEXT("9e7465")), RawColour(TEXT("233342")), RawColour(TEXT("4d6670"))};
	const FLinearColor Fair = RawColour(TEXT("a07a62")), Deep = RawColour(TEXT("47332a"));
	FRandomStream Random(0xA0D1);
	// game/venues.ts: a fuller house than today's needs the empty seats filled too. They draw from
	// their own stream and go after today's audience, so the Grand Prix is the same people as ever.
	FRandomStream Spare(0x5E47);
	TArray<FTransform> Bodies, Extra;
	TArray<float> Data, ExtraData, Fill, ExtraFill;
	for (int32 Side = 0; Side < 4; ++Side)
	{
		const double Yaw = Side * 90.0;
		const FRotator Turn(0, Yaw, 0);
		for (int32 Row = 0; Row < 9; ++Row)
		{
			const double Depth = 3150 + Row * 135;
			const double Height = 50 + Row * 72;
			for (int32 Seat = 0; Seat < 113; ++Seat)
			{
				if (Seat % 28 < 3)
				{
					continue;
				}
				const float Draw = Random.FRand();
				const bool bToday = Draw > .14f;
				FRandomStream& R = bToday ? Random : Spare;
				const double Along = (-33.8 + Seat * .6) * 100.0;
				const float Size = R.FRandRange(.94f, 1.06f);
				const double Settled = FMath::RadiansToDegrees(R.FRandRange(-.14f, .14f));
				const FLinearColor Coat = Coats[R.RandHelper(UE_ARRAY_COUNT(Coats))] * .5f;
				const FLinearColor Skin = FMath::Lerp(Fair, Deep, FMath::Pow(R.FRand(), 1.5f));
				const FTransform At(FRotator(0, Yaw + 90.0 + Settled, 0), Middle + Turn.RotateVector(FVector(Depth + 30, Along, Height)), FVector(Size));
				(bToday ? Bodies : Extra).Add(At);
				(bToday ? Data : ExtraData).Append({Coat.R, Coat.G, Coat.B, Skin.R, Skin.G, Skin.B, R.FRand()});
				(bToday ? Fill : ExtraFill).Add(Draw);
			}
		}
	}
	Bodies.Append(Extra);
	Data.Append(ExtraData);
	Fill.Append(ExtraFill);
	CrowdTransforms = Bodies;
	CrowdFill = Fill;
	Crowd->AddInstances(Bodies, false, true, false);
	for (int32 I = 0; I < Bodies.Num(); ++I)
	{
		Crowd->SetCustomData(I, TArrayView<const float>(Data.GetData() + I * 7, 7), false);
	}
	Crowd->MarkRenderStateDirty();
	SetCrowd(.86);
	UE_LOG(LogIceRun, Log, TEXT("Audience seated: %d places, %d shown at the Grand Prix."), Bodies.Num(), Bodies.Num() - Extra.Num());
}

void AIceRink::CrowdReact(double Amount)
{
	CrowdMood = FMath::Max(CrowdMood, Amount);
	CelebratePulse = FMath::Max(CelebratePulse, Amount >= .8 ? 1.0 : Amount * .5);
}

void AIceRink::SetFlashPolicy(double Policy)
{
	FlashPolicy = FMath::Clamp(Policy, 0.0, 1.0);
	if (CrowdMaterial)
	{
		CrowdMaterial->SetScalarParameterValue(TEXT("flash_strength"), float(FlashPolicy));
	}
}

void AIceRink::UpdateCrowd(const FVector& SkaterAt, float Dt)
{
	// arena.gd update_crowd: a reaction rises at once and takes three and a half seconds to die away.
	CrowdMood = FMath::Max(0.0, CrowdMood - Dt / 3.5);
	CelebratePulse = FMath::Max(0.0, CelebratePulse - Dt / 2.4);
	if (CrowdMaterial)
	{
		CrowdMaterial->SetVectorParameterValue(TEXT("Skater"), FLinearColor(SkaterAt.X, SkaterAt.Y, SkaterAt.Z, 0.f));
		CrowdMaterial->SetScalarParameterValue(TEXT("Cheer"), float(CrowdMood));
		CrowdMaterial->SetScalarParameterValue(TEXT("flash_strength"), float(FlashPolicy));
	}
	if (RibbonMaterial)
	{
		RibbonMaterial->SetScalarParameterValue(TEXT("Hype"), float(CrowdMood));
		RibbonMaterial->SetScalarParameterValue(TEXT("Celebrate"), float(CelebratePulse));
	}
	if (BoardLedMaterial)
	{
		BoardLedMaterial->SetScalarParameterValue(TEXT("Hype"), float(CrowdMood));
		BoardLedMaterial->SetScalarParameterValue(TEXT("Celebrate"), float(CelebratePulse));
	}
	// The follow-spot pool on the ice follows her (arena.gd update_crowd spot_pool_pos), in M_Ice's metres.
	if (SheetMaterial)
	{
		SheetMaterial->SetVectorParameterValue(TEXT("SpotPoolPos"), FLinearColor(float(SkaterAt.X * .01), float(SkaterAt.Y * .01), 0.f, 0.f));
	}
	if (JumbotronMaterial)
	{
		JumbotronMaterial->SetScalarParameterValue(TEXT("Hype"), float(CrowdMood));
		JumbotronMaterial->SetScalarParameterValue(TEXT("Celebrate"), float(CelebratePulse));
	}
	// The judges watch her too, but are given no cheer (arena.gd hands them only her position).
	if (JudgesMaterial)
	{
		JudgesMaterial->SetVectorParameterValue(TEXT("Skater"), FLinearColor(SkaterAt.X, SkaterAt.Y, SkaterAt.Z, 0.f));
	}
}

UStaticMeshComponent* AIceRink::Box(const FVector& Size, const FVector& Center, double YawDegrees, UMaterialInterface* Material, bool bShadow)
{
	UStaticMesh* Cube = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cube.Cube"));
	UStaticMeshComponent* Mesh = NewObject<UStaticMeshComponent>(this);
	Mesh->SetStaticMesh(Cube);
	Mesh->SetupAttachment(RootComponent);
	Mesh->SetWorldLocationAndRotation(Center, FRotator(0, YawDegrees, 0));
	// The engine cube is a metre on a side.
	Mesh->SetWorldScale3D(Size / 100.0);
	Mesh->SetMaterial(0, Material);
	Mesh->SetCastShadow(bShadow);
	Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	Mesh->RegisterComponent();
	return Mesh;
}

void AIceRink::Lights()
{
	const FVector Middle = IceSimSpace::Point(0.0, IceSimSpace::RinkCentreY);
	// arena.gd's 5 x 5 grid of roof fixtures, 14.5 m up, aimed straight down, their beams
	// wide enough to overlap as an arena's do: about 1,200 lux across the ice, a televised rink's level.
	for (int32 Row = -2; Row <= 2; ++Row)
	{
		for (int32 Column = -2; Column <= 2; ++Column)
		{
			USpotLightComponent* Spot = NewObject<USpotLightComponent>(this);
			Spot->SetupAttachment(RootComponent);
			Spot->SetWorldLocationAndRotation(Middle + FVector(Column * 1200, Row * 1100, 1450), FRotator(-90, 0, 0));
			Spot->SetIntensityUnits(ELightUnits::Candelas);
			Spot->SetIntensity(110000.f);
			Spot->SetLightColor(Hex(TEXT("eaf2ff")));
			Spot->SetInnerConeAngle(30.f);
			Spot->SetOuterConeAngle(52.f);
			Spot->SetAttenuationRadius(4200.f);
			Spot->SetSourceRadius(60.f);
			// The middle nine draw the skater's shadow; the rest only light.
			Spot->SetCastShadows(FMath::Abs(Row) <= 1 && FMath::Abs(Column) <= 1);
			Spot->SetMobility(EComponentMobility::Movable);
			Spot->RegisterComponent();
			RoofSpots.Add(Spot);
		}
	}
	// arena.gd's soft directional fill, no shadows; Lumen carries the bounce its other two stood in for.
	UDirectionalLightComponent* Fill = NewObject<UDirectionalLightComponent>(this);
	Fill->SetupAttachment(RootComponent);
	Fill->SetWorldRotation(HallKeyRotation);
	Fill->SetIntensity(80.f);
	Fill->SetLightColor(Hex(TEXT("e5efff")));
	Fill->SetCastShadows(false);
	Fill->SetMobility(EComponentMobility::Movable);
	Fill->RegisterComponent();
	KeyLight = Fill;
	// House lights: the banks are lit for the audience, more softly than the ice (arena.gd's
	// ambient stood in for these). Three per side from the roof's edge, aimed out and down.
	for (int32 Side = 0; Side < 4; ++Side)
	{
		const FRotator Turn(0, Side * 90.0, 0);
		for (int32 Along = -1; Along <= 1; ++Along)
		{
			USpotLightComponent* House = NewObject<USpotLightComponent>(this);
			House->SetupAttachment(RootComponent);
			House->SetWorldLocationAndRotation(Middle + Turn.RotateVector(FVector(2500, Along * 2200, 1400)), FRotator(-42, Side * 90.0, 0));
			House->SetIntensityUnits(ELightUnits::Candelas);
			House->SetIntensity(40000.f);
			House->SetLightColor(Hex(TEXT("ffe7cc")));
			House->SetInnerConeAngle(20.f);
			House->SetOuterConeAngle(44.f);
			House->SetAttenuationRadius(4000.f);
			House->SetCastShadows(false);
			House->SetMobility(EComponentMobility::Movable);
			House->RegisterComponent();
			HouseSpots.Add(House);
		}
	}
	// What the bright ice throws back up, and what little the roof gives: captured once the hall stands.
	Sky = NewObject<USkyLightComponent>(this);
	Sky->SetupAttachment(RootComponent);
	Sky->SetMobility(EComponentMobility::Movable);
	Sky->SourceType = ESkyLightSourceType::SLS_CapturedScene;
	Sky->SetIntensity(1.f);
	Sky->SetLightColor(Hex(TEXT("bacddd")));
	Sky->RegisterComponent();
	GetWorldTimerManager().SetTimer(SkyTimer, this, &AIceRink::RecaptureSky, 2.f, false);

	UExponentialHeightFogComponent* Fog = NewObject<UExponentialHeightFogComponent>(this);
	Fog->SetupAttachment(RootComponent);
	Fog->SetWorldLocation(Middle);
	Fog->SetFogDensity(.004f);
	Fog->SetFogHeightFalloff(.05f);
	Fog->SetFogInscatteringColor(Hex(TEXT("34465b")));
	Fog->SetVolumetricFog(true);
	Fog->SetVolumetricFogScatteringDistribution(.35f);
	Fog->SetVolumetricFogExtinctionScale(.6f);
	Fog->RegisterComponent();
	HallFog = Fog;

	UPostProcessComponent* Grade = NewObject<UPostProcessComponent>(this);
	Grade->SetupAttachment(RootComponent);
	Grade->bUnbound = true;
	FPostProcessSettings& P = Grade->Settings;
	// Exposure for a lit rink, fixed so the ice does not breathe as the camera turns.
	P.bOverride_AutoExposureMethod = true;
	P.AutoExposureMethod = EAutoExposureMethod::AEM_Manual;
	P.bOverride_AutoExposureApplyPhysicalCameraExposure = true;
	P.AutoExposureApplyPhysicalCameraExposure = false;
	// Manual exposure scales by 2^bias, so EV100 9 (a lit rink, about 1,200 lux) is a bias of -9.
	P.bOverride_AutoExposureBias = true;
	P.AutoExposureBias = -9.f;
	P.bOverride_BloomIntensity = true;
	P.BloomIntensity = .35f;
	P.bOverride_ColorSaturation = true;
	P.ColorSaturation = FVector4(1.1, 1.1, 1.1, 1.0);
	P.bOverride_ColorContrast = true;
	P.ColorContrast = FVector4(1.05, 1.05, 1.05, 1.0);
	P.bOverride_VignetteIntensity = true;
	P.VignetteIntensity = .25f;
	Grade->RegisterComponent();
	HallGrade = Grade;
}

void AIceRink::SetCourse(const FString& Mode, const TSharedPtr<FJsonObject>& Catalog)
{
	for (const TWeakObjectPtr<UPrimitiveComponent>& Part : CourseParts)
	{
		if (Part.IsValid())
		{
			Part->DestroyComponent();
		}
	}
	CourseParts.Reset();
	MarkerMaterials.Reset();
	MarkerCentres.Reset();
	MarkerJumps.Reset();
	MarkerRadii.Reset();
	MarkerBands.Reset();
	Markers->ClearAllMeshSections();
	Target = -1;
	const bool bRookie = Mode == TEXT("rookie");
	const bool bCircuit = Mode == TEXT("circuit");
	const bool bAurora = Mode == TEXT("aurora");
	// game/carvefeel.ts: the figure eight's two circles, thin rings at their own 6 m.
	const bool bCarve = Mode == TEXT("carvefeel");
	// game/floating.ts: eight amber beacons, rings at their own 2.2 m.
	const bool bFloating = Mode == TEXT("floating");
	const bool bGates = bRookie || bCircuit || bAurora || bCarve || bFloating;
	CourseKind = bRookie ? 1 : bCircuit ? 2 : bAurora ? 3 : bCarve ? 4 : bFloating ? 5 : 0;
	bMarkerGates = bGates;
	const TCHAR* FieldKey = bRookie ? TEXT("gates") : bCircuit ? TEXT("circuitNodes") : bAurora ? TEXT("auroraGates") : bCarve ? TEXT("carveCircles") : bFloating ? TEXT("floatingBeacons") : TEXT("lights");
	const TArray<TSharedPtr<FJsonValue>>* Points = nullptr;
	if (!Catalog.IsValid() || !(bGates || Mode == TEXT("timed")) || !Catalog->TryGetArrayField(FieldKey, Points))
	{
		return;
	}
	UStaticMesh* Cone = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cone.Cone"));
	UMaterialInstanceDynamic* Orange = Surface(Hex(TEXT("ff7a2f")), .5f, 0.f, .4f);
	for (int32 I = 0; I < Points->Num(); ++I)
	{
		const TSharedPtr<FJsonObject> P = (*Points)[I]->AsObject();
		const double X = P->GetNumberField(TEXT("x")), Y = P->GetNumberField(TEXT("y"));
		bool bJump = false;
		P->TryGetBoolField(TEXT("jump"), bJump);
		FString NodeKind;
		if (bCircuit && P->TryGetStringField(TEXT("kind"), NodeKind) && NodeKind == TEXT("jump"))
		{
			bJump = true;
		}
		MarkerCentres.Add(IceSimSpace::Point(X, Y) + FVector(0, 0, MarkerLift));
		MarkerJumps.Add(bGates && bJump);
		double Radius = 0.0;
		if (bCarve || bFloating) P->TryGetNumberField(TEXT("r"), Radius);
		// arena.gd: the figure eight a thin line astride its circle, a beacon a 16 cm band inside its own.
		MarkerRadii.Add(Radius * IceSimSpace::CmPerM + (bCarve ? 6.0 : 0.0));
		MarkerBands.Add(bCarve ? 12.0 : 16.0);
		LayMarker(I, 1.0, 0.0, true);
		// arena.gd set_course: blue rings to carve, amber to jump, electric cyan on Silicon Bus, emerald-violet on Aurora Drift.
		const TCHAR* BaseHex = !bGates ? CourseLight : bJump ? JumpGate : bCircuit ? TEXT("3ef2ff") : bAurora ? TEXT("a898ff") : bCarve ? TEXT("7fd3ff") : bFloating ? TEXT("ffb347") : CarveGate;
		UMaterialInstanceDynamic* Glow = Surface(Hex(BaseHex), .4f, .1f, DimGlow);
		Markers->SetMaterial(I, Glow);
		MarkerMaterials.Add(Glow);
		// The light course shows only its next light (arena.gd update_course).
		Markers->SetMeshSectionVisible(I, bGates);
		if (!bRookie || !Cone)
		{
			continue;
		}
		// game/rookie.ts: two soft cones a gate, 3.8 m either side across the lane; a foam bar on the jumps.
		const double Angle = P->GetNumberField(TEXT("angle"));
		for (const double Offset : {-3.8, 3.8})
		{
			UStaticMeshComponent* Mesh = NewObject<UStaticMeshComponent>(this);
			Mesh->SetStaticMesh(Cone);
			Mesh->SetupAttachment(RootComponent);
			Mesh->SetWorldLocation(IceSimSpace::Point(X + FMath::Sin(Angle) * Offset, Y - FMath::Cos(Angle) * Offset, .23));
			Mesh->SetWorldScale3D(FVector(.32, .32, .46));
			Mesh->SetMaterial(0, Orange);
			Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			Mesh->RegisterComponent();
			CourseParts.Add(Mesh);
		}
		if (bJump)
		{
			const FVector Across = IceSimSpace::Direction(FMath::Sin(Angle), -FMath::Cos(Angle));
			CourseParts.Add(Box(FVector(7.0 * IceSimSpace::CmPerM, 9.0, 9.0), IceSimSpace::Point(X, Y, .22), FMath::RadiansToDegrees(FMath::Atan2(Across.Y, Across.X)), Orange, true));
		}
	}
}

void AIceRink::LayMarker(int32 Section, double Scale, double Lift, bool bCreate)
{
	constexpr int32 Segments = 48;
	const FVector Centre = MarkerCentres[Section] + FVector(0, 0, Lift);
	TArray<FVector> V;
	TArray<FVector> N;
	for (int32 K = 0; K <= Segments; ++K)
	{
		const double A = K * UE_DOUBLE_TWO_PI / Segments;
		const FVector Dir(FMath::Cos(A), FMath::Sin(A), 0.0);
		const double Own = MarkerRadii.IsValidIndex(Section) ? MarkerRadii[Section] : 0.0;
		const double Band = MarkerBands.IsValidIndex(Section) ? MarkerBands[Section] : 0.0;
		V.Append({Centre + Dir * (Own > 0.0 ? Own * Scale - Band : MarkerInner * Scale), Centre + Dir * (Own > 0.0 ? Own * Scale : MarkerOuter * Scale)});
		N.Append({FVector::UpVector, FVector::UpVector});
	}
	if (!bCreate)
	{
		Markers->UpdateMeshSection_LinearColor(Section, V, N, {}, {}, {}, false);
		return;
	}
	TArray<int32> T;
	for (int32 K = 0; K < Segments; ++K)
	{
		const int32 B = K * 2;
		Triangle(T, V, B, B + 1, B + 3, FVector::UpVector);
		Triangle(T, V, B, B + 3, B + 2, FVector::UpVector);
	}
	Markers->CreateMeshSection_LinearColor(Section, V, T, N, {}, {}, {}, false);
}

void AIceRink::UpdateCourse(int32 Index, double Seconds)
{
	const int32 Count = MarkerMaterials.Num();
	if (Count == 0)
	{
		return;
	}
	// The figure eight: the lobe being traced glows, the other waits faint; neither pulses nor shrinks.
	if (CourseKind == 4)
	{
		if (Index == Target) return;
		Target = Index;
		for (int32 I = 0; I < Count; ++I)
		{
			MarkerMaterials[I]->SetVectorParameterValue(TEXT("Color"), Hex(I == Index ? TEXT("7fd3ff") : TEXT("3d5a6a")));
			MarkerMaterials[I]->SetScalarParameterValue(TEXT("Emissive"), I == Index ? TargetGlow : DimGlow * .3f);
		}
		return;
	}
	// The rookie's index runs 0..8 and stops; the lights' collected count wraps (arena.gd: % 12).
	const int32 Next = bMarkerGates ? Index : Index % Count;
	const bool bChanged = Next != Target;
	Target = Next;
	const double Pulse = 1.0 + FMath::Sin(Seconds * PulseRate) * PulseDepth;
	if (!bMarkerGates)
	{
		for (int32 I = 0; I < Count; ++I)
		{
			const bool bActive = I == Next;
			Markers->SetMeshSectionVisible(I, bActive);
			if (bActive)
			{
				LayMarker(I, Pulse, BobHeight + FMath::Sin(Seconds * BobRate) * BobDepth, false);
				if (bChanged)
				{
					MarkerMaterials[I]->SetVectorParameterValue(TEXT("Color"), Hex(CourseLight));
					MarkerMaterials[I]->SetScalarParameterValue(TEXT("Emissive"), TargetGlow);
				}
			}
		}
		return;
	}
	for (int32 I = 0; I < Count; ++I)
	{
		const bool bActive = I == Next;
		const bool bCleared = I < Next;
		if (bActive)
		{
			// The floating rink's next beacon bobs as well as pulsing: arena.gd .05 + sin(ms * .006) * .03 m.
			LayMarker(I, Pulse, CourseKind == 5 ? 5.0 + FMath::Sin(Seconds * PulseRate) * 3.0 : 0.0, false);
		}
		else if (bChanged)
		{
			LayMarker(I, bCleared ? ClearedScale : 1.0, 0.0, false);
		}
		if (bChanged)
		{
			if (CourseKind == 2)
			{
				const TCHAR* Base = MarkerJumps[I] ? JumpGate : TEXT("3ef2ff");
				MarkerMaterials[I]->SetVectorParameterValue(TEXT("Color"), bCleared ? Hex(TEXT("f0c250")) : bActive ? Hex(Base) : Darkened(Base, AheadDark));
				MarkerMaterials[I]->SetScalarParameterValue(TEXT("Emissive"), bActive ? TargetGlow * 1.15f : bCleared ? DimGlow * 1.4f : DimGlow);
			}
			else if (CourseKind == 5)
			{
				MarkerMaterials[I]->SetVectorParameterValue(TEXT("Color"), Hex(bCleared ? TEXT("f0c250") : bActive ? TEXT("ffb347") : TEXT("6b5a44")));
				MarkerMaterials[I]->SetScalarParameterValue(TEXT("Emissive"), bActive ? TargetGlow * 1.2f : bCleared ? DimGlow * 1.3f : DimGlow * .4f);
			}
			else if (CourseKind == 3)
			{
				MarkerMaterials[I]->SetVectorParameterValue(TEXT("Color"), bCleared ? Hex(TEXT("5bf2c8")) : bActive ? Hex(TEXT("74ffe4")) : Hex(TEXT("a898ff")));
				MarkerMaterials[I]->SetScalarParameterValue(TEXT("Emissive"), bActive ? TargetGlow * 1.25f : bCleared ? DimGlow * 1.35f : DimGlow);
			}
			else
			{
				const TCHAR* Base = MarkerJumps[I] ? JumpGate : CarveGate;
				MarkerMaterials[I]->SetVectorParameterValue(TEXT("Color"), bActive ? Hex(Base) : Darkened(Base, bCleared ? ClearedDark : AheadDark));
				MarkerMaterials[I]->SetScalarParameterValue(TEXT("Emissive"), bActive ? TargetGlow : DimGlow);
			}
		}
	}
}

void AIceRink::Ring(UProceduralMeshComponent* Mesh, int32 Section, const FVector& Centre, double Inner, double Outer, UMaterialInterface* Material)
{
	constexpr int32 Segments = 64;
	TArray<FVector> V;
	TArray<int32> T;
	TArray<FVector> N;
	for (int32 K = 0; K <= Segments; ++K)
	{
		const double A = K * UE_DOUBLE_TWO_PI / Segments;
		const FVector Dir(FMath::Cos(A), FMath::Sin(A), 0.0);
		V.Append({Centre + Dir * Inner, Centre + Dir * Outer});
		N.Append({FVector::UpVector, FVector::UpVector});
	}
	for (int32 K = 0; K < Segments; ++K)
	{
		const int32 B = K * 2;
		Triangle(T, V, B, B + 1, B + 3, FVector::UpVector);
		Triangle(T, V, B, B + 3, B + 2, FVector::UpVector);
	}
	Mesh->CreateMeshSection_LinearColor(Section, V, T, N, {}, {}, {}, false);
	Mesh->SetMaterial(Section, Material);
}

void AIceRink::SetTutorialTargets(const TArray<FIceTarget>& Targets, int32 Next)
{
	if (Targets == LessonTargets)
	{
		if (Next != LessonNext)
		{
			for (int32 I = 0; I < LessonMaterials.Num(); ++I)
			{
				LessonMaterials[I]->SetScalarParameterValue(TEXT("Emissive"), I == Next ? TargetGlow : DimGlow);
			}
			LessonNext = Next;
			UpdateBubbleRings();
		}
		return;
	}
	LessonTargets = Targets;
	LessonNext = Next;
	Lesson->ClearAllMeshSections();
	LessonMaterials.Reset();
	for (const TWeakObjectPtr<UPrimitiveComponent>& Part : LessonParts)
	{
		if (Part.IsValid())
		{
			Part->DestroyComponent();
		}
	}
	LessonParts.Reset();
	UStaticMesh* Cone = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cone.Cone"));
	for (int32 I = 0; I < Targets.Num(); ++I)
	{
		const FIceTarget& T = Targets[I];
		const bool bCone = T.Kind == TEXT("cone");
		UMaterialInstanceDynamic* Glow = Surface(bCone ? Hex(TEXT("ff7a2f")) : T.Kind == TEXT("checkpoint") ? Hex(TEXT("9fe0b8")) : Hex(TEXT("d8c295")), .4f, .1f, I == Next ? TargetGlow : DimGlow);
		LessonMaterials.Add(Glow);
		const FVector Centre = IceSimSpace::Point(T.X, T.Y) + FVector(0, 0, .7);
		// The ring is the reach the step measures: inside it counts.
		const double Outer = FMath::Max(T.R, bCone ? 0.6 : T.R) * IceSimSpace::CmPerM;
		// On natural ice a bubble target is frozen into the ice (M_Ice's rings), not laid on it.
		if (bNaturalIce && T.Kind == TEXT("bubble")) continue;
		Ring(Lesson, I, Centre, Outer - 14.0, Outer, Glow);
		if (bCone && Cone)
		{
			UStaticMeshComponent* Mesh = NewObject<UStaticMeshComponent>(this);
			Mesh->SetStaticMesh(Cone);
			Mesh->SetupAttachment(RootComponent);
			Mesh->SetWorldLocation(IceSimSpace::Point(T.X, T.Y, .35));
			Mesh->SetWorldScale3D(FVector(.5, .5, .7));
			Mesh->SetMaterial(0, Glow);
			Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			Mesh->RegisterComponent();
			LessonParts.Add(Mesh);
		}
	}
	UpdateBubbleRings();
}

void AIceRink::PointArrow(const FVector& Skater, const TOptional<FVector2D>& Aim)
{
	if (!Aim.IsSet())
	{
		Arrow->SetVisibility(false);
		return;
	}
	const FVector Goal = IceSimSpace::Point(Aim->X, Aim->Y);
	FVector Toward = FVector(Goal.X - Skater.X, Goal.Y - Skater.Y, 0.0);
	const double Distance = Toward.Size();
	// Close enough to see the ring itself: no arrow over it.
	if (Distance < 350.0)
	{
		Arrow->SetVisibility(false);
		return;
	}
	Toward /= Distance;
	if (Arrow->GetNumSections() == 0)
	{
		// A flat chevron, 1.2 m long, its tip along +X.
		const TArray<FVector> V = {{70, 0, 0}, {-50, 55, 0}, {-15, 0, 0}, {-50, -55, 0}};
		TArray<int32> T;
		Triangle(T, V, 0, 1, 2, FVector::UpVector);
		Triangle(T, V, 0, 2, 3, FVector::UpVector);
		Arrow->CreateMeshSection_LinearColor(0, V, T, {FVector::UpVector, FVector::UpVector, FVector::UpVector, FVector::UpVector}, {}, {}, {}, false);
		Arrow->SetMaterial(0, Surface(Hex(TEXT("d8c295")), .4f, .1f, TargetGlow));
	}
	Arrow->SetWorldLocationAndRotation(FVector(Skater.X, Skater.Y, 1.0) + Toward * 240.0, FRotator(0.0, FMath::RadiansToDegrees(FMath::Atan2(Toward.Y, Toward.X)), 0.0));
	Arrow->SetVisibility(true);
}

void AIceRink::RecaptureSky()
{
	if (Sky)
	{
		Sky->RecaptureSky();
	}
}

void AIceRink::ClearTraces()
{
	Grooves->ClearAllMeshSections();
	GrooveVertices.Reset();
	GrooveTriangles.Reset();
	GrooveNormals.Reset();
	GrooveUVs.Reset();
	GrooveSection = 0;
	SectionSegments = 0;
	Traces = 0;
	Previous[0].Reset();
	Previous[1].Reset();
	TraceHeading[0] = TraceHeading[1] = FVector::ZeroVector;
}

void AIceRink::AddTraces(const TArray<FIceTraceSample>& Samples, int32 LiftedBlade)
{
	if (!GrooveMaterial)
	{
		// trace.gdshader: incised dark blade groove flanked by frosted snow-shaving lips; plain surface fallback.
		UMaterialInterface* TraceBase = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Generated/Materials/M_Trace.M_Trace"), nullptr, LOAD_NoWarn | LOAD_Quiet);
		GrooveMaterial = TraceBase ? UMaterialInstanceDynamic::Create(TraceBase, this) : Surface(Hex(TEXT("a9bfcd")), .55f);
	}
	bool bAdded = false;
	for (const FIceTraceSample& Sample : Samples)
	{
		for (int32 I = 0; I < 2; ++I)
		{
			const FVector Point = IceSimSpace::Point(Sample.At[I].X, Sample.At[I].Y) + FVector(0, 0, GrooveLift);
			const bool bCutting = Sample.bContact[I] && I != LiftedBlade;
			if (bCutting && Previous[I].IsSet())
			{
				const FVector Delta = Point - Previous[I].GetValue();
				const double Length = Delta.Size() / IceSimSpace::CmPerM;
				// The solver moves a contact in one tick when the support changes: a foot
				// set down, not a cut, so the line ends and a new one starts.
				const bool bStepped = !TraceHeading[I].IsZero() && FMath::Abs(FVector::CrossProduct(Delta / IceSimSpace::CmPerM, TraceHeading[I]).Z) > TraceStep;
				if (bStepped)
				{
					TraceHeading[I] = FVector::ZeroVector;
				}
				else if (Length > .015 && Length < 1.5)
				{
					const FVector Across = FVector::CrossProduct(Delta.GetSafeNormal(), FVector::UpVector) * (GrooveWidth * .5);
					const int32 Base = GrooveVertices.Num();
					const FVector From = Previous[I].GetValue();
					GrooveVertices.Append({From - Across, From + Across, Point + Across, Point - Across});
					GrooveNormals.Append({FVector::UpVector, FVector::UpVector, FVector::UpVector, FVector::UpVector});
					GrooveUVs.Append({FVector2D(0.0, 0.0), FVector2D(1.0, 0.0), FVector2D(1.0, 1.0), FVector2D(0.0, 1.0)});
					Triangle(GrooveTriangles, GrooveVertices, Base, Base + 1, Base + 2, FVector::UpVector);
					Triangle(GrooveTriangles, GrooveVertices, Base, Base + 2, Base + 3, FVector::UpVector);
					TraceHeading[I] = Delta / Delta.Size();
					++SectionSegments;
					++Traces;
					bAdded = true;
					if (SectionSegments >= SegmentsPerSection)
					{
						FlushGrooves();
						// Past the last section the oldest is overwritten: the ice keeps the newest cuts.
						GrooveSection = (GrooveSection + 1) % MaxSections;
						GrooveVertices.Reset();
						GrooveTriangles.Reset();
						GrooveNormals.Reset();
						GrooveUVs.Reset();
						SectionSegments = 0;
						bAdded = false;
					}
				}
			}
			if (!bCutting)
			{
				TraceHeading[I] = FVector::ZeroVector;
			}
			if (bCutting)
			{
				Previous[I] = Point;
			}
			else
			{
				Previous[I].Reset();
			}
		}
	}
	if (bAdded)
	{
		FlushGrooves();
	}
}

void AIceRink::FlushGrooves()
{
	Grooves->CreateMeshSection_LinearColor(GrooveSection, GrooveVertices, GrooveTriangles, GrooveNormals, GrooveUVs, {}, {}, false);
	Grooves->SetMaterial(GrooveSection, GrooveMaterial);
}

void AIceRink::ThrowTributes(int32 Count, const FVector& Around)
{
	if (TributeKinds.Num() == 0)
	{
		// Three bouquets (a cone of blooms) and a plush bear (a sphere), in the hall's own surface material.
		UStaticMesh* Cone = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cone.Cone"));
		UStaticMesh* Ball = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Sphere.Sphere"));
		const TCHAR* const Colours[] = {TEXT("b0122b"), TEXT("e57aa4"), TEXT("f2efe6"), TEXT("8a5a3c")};
		for (int32 K = 0; K < 4; ++K)
		{
			UInstancedStaticMeshComponent* Kind = NewObject<UInstancedStaticMeshComponent>(this);
			Kind->SetStaticMesh(K < 3 ? Cone : Ball);
			Kind->SetupAttachment(RootComponent);
			Kind->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			Kind->SetMaterial(0, Surface(Hex(Colours[K]), .7f));
			Kind->RegisterComponent();
			TributeKinds.Add(Kind);
		}
		TributeRandom.Initialize(0xF10E);
	}
	const FVector Middle = IceSimSpace::Point(0.0, IceSimSpace::RinkCentreY);
	for (int32 I = 0; I < Count; ++I)
	{
		FTribute T;
		T.Kind = TributeRandom.RandHelper(4);
		// From somewhere in the stands: a bank, a row, a seat.
		const int32 Side = TributeRandom.RandHelper(4);
		const int32 Row = 2 + TributeRandom.RandHelper(7);
		const FRotator Bank(0, Side * 90.0, 0);
		const FVector From = Middle + Bank.RotateVector(FVector(3150 + Row * 135, TributeRandom.FRandRange(-3000.f, 3000.f), 50 + Row * 72 + 120));
		// To the ice around her, a few metres out, inside the boards.
		const float Angle = TributeRandom.FRandRange(0.f, 2.f * UE_PI);
		const float Out = TributeRandom.FRandRange(250.f, 900.f);
		FVector To = Around + FVector(FMath::Cos(Angle) * Out, FMath::Sin(Angle) * Out, 0.0);
		To.X = FMath::Clamp(To.X, Middle.X - 2500.0, Middle.X + 2500.0);
		To.Y = FMath::Clamp(To.Y, Middle.Y - 2500.0, Middle.Y + 2500.0);
		To.Z = 6.0;
		// A thrown arc that lands there: the flight's time, then the launch that makes it.
		const float Flight = TributeRandom.FRandRange(1.0f, 1.7f);
		T.At = From;
		T.Velocity = (To - From) / Flight + FVector(0.0, 0.0, 0.5 * 980.0 * Flight);
		T.Turn = FRotator(TributeRandom.FRandRange(-180.f, 180.f), TributeRandom.FRandRange(-180.f, 180.f), 0.f);
		T.Spin = FRotator(TributeRandom.FRandRange(-400.f, 400.f), TributeRandom.FRandRange(-300.f, 300.f), TributeRandom.FRandRange(-300.f, 300.f));
		Tributes.Add(T);
		const FVector Scale = T.Kind < 3 ? FVector(.10, .10, .28) : FVector(.16);
		TributeKinds[T.Kind]->AddInstance(FTransform(T.Turn, T.At, Scale), true);
	}
}

void AIceRink::StepTributes(float Dt)
{
	if (Tributes.Num() == 0)
	{
		return;
	}
	TArray<int32> Next;
	Next.SetNumZeroed(TributeKinds.Num());
	TArray<TArray<FTransform>> Placed;
	Placed.SetNum(TributeKinds.Num());
	for (FTribute& T : Tributes)
	{
		if (!T.bDown)
		{
			T.Velocity.Z -= 980.0 * Dt;
			T.At += T.Velocity * Dt;
			T.Turn += T.Spin * Dt;
			if (T.At.Z <= 6.0 && T.Velocity.Z < 0.0)
			{
				// Down on the ice, lying on its side where it fell.
				T.At.Z = 6.0;
				T.bDown = true;
				T.Turn = FRotator(T.Kind < 3 ? 90.0 : 0.0, T.Turn.Yaw, 0.0);
			}
		}
		const FVector Scale = T.Kind < 3 ? FVector(.10, .10, .28) : FVector(.16);
		Placed[T.Kind].Add(FTransform(T.Turn, T.At, Scale));
	}
	for (int32 K = 0; K < TributeKinds.Num(); ++K)
	{
		if (Placed[K].Num() > 0)
		{
			TributeKinds[K]->BatchUpdateInstancesTransforms(0, Placed[K], true, true, true);
		}
	}
}

void AIceRink::ClearTributes()
{
	Tributes.Reset();
	for (UInstancedStaticMeshComponent* Kind : TributeKinds)
	{
		Kind->ClearInstances();
	}
}

void AIceRink::Sign(const FString& Text, const FVector& At, double YawDegrees, float Size, const FColor& Colour)
{
	UTextRenderComponent* Words = NewObject<UTextRenderComponent>(this);
	Words->SetupAttachment(RootComponent);
	Words->SetText(FText::FromString(Text));
	Words->SetHorizontalAlignment(EHTA_Center);
	Words->SetVerticalAlignment(EVRTA_TextCenter);
	Words->SetWorldSize(Size);
	Words->SetTextRenderColor(Colour);
	Words->SetWorldLocationAndRotation(At, FRotator(0, YawDegrees, 0));
	Words->RegisterComponent();
}

void AIceRink::Officials(const FVector& Middle)
{
	// AUTHORED set dressing: positions in the gap between the boards (28 m) and the first row (31.5 m).
	UMaterialInstanceDynamic* Table = Surface(Hex(TEXT("1d2b3a")), .5f);
	UMaterialInstanceDynamic* Cloth = Surface(Hex(TEXT("d9bc84")), .8f);
	UMaterialInstanceDynamic* Backdrop = Surface(Hex(TEXT("23405e")), .6f);
	UMaterialInstanceDynamic* Bench = Surface(Hex(TEXT("b8c7d4")), .5f);
	// The judges' panel, mid-side on the +X bank, facing the ice.
	Box(FVector(80, 1000, 76), Middle + FVector(2930, 0, 38), 0, Table);
	Box(FVector(4, 1000, 22), Middle + FVector(2888, 0, 62), 0, Cloth, false);
	Sign(TEXT("JUDGES' PANEL"), Middle + FVector(2884, 0, 40), 180.0, 22.f, FColor(225, 205, 160));
	if (Crowd)
	{
		// Nine judges in dark suits, the referee in the middle; the crowd's shader turns their heads to her.
		for (int32 J = 0; J < 9; ++J)
		{
			const int32 I = Crowd->AddInstance(FTransform(FRotator(0, 90.0, 0), Middle + FVector(3005, (J - 4) * 105.0, 0), FVector(1.0)), true);
			const float Suit = J == 4 ? .05f : .09f;
			Crowd->SetCustomData(I, TArray<float>{Suit, Suit, Suit + .03f, .55f, .42f, .34f, (J + 1) * .097f}, true);
		}
	}
	// The kiss and cry, on the +Y bank toward a corner: a bench, a backdrop, its name.
	Box(FVector(220, 60, 45), Middle + FVector(-1200, 2960, 22.5), 0, Bench);
	Box(FVector(560, 20, 260), Middle + FVector(-1200, 3080, 130), 0, Backdrop);
	Sign(TEXT("KISS & CRY"), Middle + FVector(-1200, 3068, 200), -90.0, 46.f, FColor(240, 228, 200));
	// The event's name over the far boards' rail, for the broadcast.
	Sign(TEXT("EDGEWORK  ·  ICE RUN"), Middle + FVector(0, -2895, 70), 90.0, 34.f, FColor(200, 220, 235));
}
// ── venues (tools/ice-lab/game/venues.ts) ───────────────────────────────────
// Presentation only. Every venue stands round the same sheet and boards; the sim never hears of it.
// Its light levels are multipliers on what Lights() set, so 1 everywhere is the Grand Prix as built.
// Every number below is AUTHORED, as in arena.gd's apply_venue.

void AIceRink::SetCrowd(double Fraction)
{
	if (!Crowd || CrowdTransforms.Num() != Crowd->GetInstanceCount())
	{
		return;
	}
	TArray<FTransform> Shown = CrowdTransforms;
	for (int32 I = 0; I < Shown.Num(); ++I)
	{
		if (CrowdFill[I] <= 1.0 - Fraction)
		{
			// Not removed, only folded away, so a fuller house later is the same people back.
			Shown[I].SetScale3D(FVector(1e-4));
		}
	}
	Crowd->BatchUpdateInstancesTransforms(0, Shown, true, true, true);
}

void AIceRink::ClearDressing()
{
	for (const TWeakObjectPtr<USceneComponent>& Part : Dressing)
	{
		if (Part.IsValid())
		{
			Part->DestroyComponent();
		}
	}
	Dressing.Reset();
}

UStaticMeshComponent* AIceRink::Dress(const FVector& Size, const FVector& Center, double YawDegrees, UMaterialInterface* Material, bool bShadow)
{
	UStaticMeshComponent* Part = Box(Size, Center, YawDegrees, Material, bShadow);
	Dressing.Add(Part);
	return Part;
}

UTextRenderComponent* AIceRink::Words(const FString& Text, const FVector& At, double YawDegrees, float WorldSize, const FLinearColor& Color)
{
	UTextRenderComponent* T = NewObject<UTextRenderComponent>(this);
	T->SetupAttachment(RootComponent);
	T->SetWorldLocationAndRotation(At, FRotator(0, YawDegrees, 0));
	// A TextRender's own line break is <br>; the venue writes "\n".
	T->SetText(FText::FromString(Text.Replace(TEXT("\n"), TEXT("<br>"))));
	T->SetWorldSize(WorldSize);
	T->SetHorizontalAlignment(EHTA_Center);
	T->SetVerticalAlignment(EVRTA_TextCenter);
	T->SetTextRenderColor(Color.ToFColor(true));
	T->SetCastShadow(false);
	T->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	T->RegisterComponent();
	Dressing.Add(T);
	return T;
}

USpotLightComponent* AIceRink::DressSpot(const FVector& At, const FVector& Aim, const FLinearColor& Color, float Candelas, float Cone, float Radius)
{
	USpotLightComponent* Spot = NewObject<USpotLightComponent>(this);
	Spot->SetupAttachment(RootComponent);
	Spot->SetWorldLocationAndRotation(At, (Aim - At).Rotation());
	Spot->SetIntensityUnits(ELightUnits::Candelas);
	Spot->SetIntensity(Candelas);
	Spot->SetLightColor(Color);
	Spot->SetInnerConeAngle(Cone * .6f);
	Spot->SetOuterConeAngle(Cone);
	Spot->SetAttenuationRadius(Radius);
	Spot->SetCastShadows(false);
	Spot->SetMobility(EComponentMobility::Movable);
	Spot->RegisterComponent();
	Dressing.Add(Spot);
	return Spot;
}

// The judges' panel (venues.ts judges), after arena.gd add_judges: nine judges at a draped table on a
// low riser, in the 2.7 m between the boards and the first row of stands. arena.gd seats them at
// centre ice on the side its Kiss & Cry stands on; here the Kiss & Cry is behind the -X boards, so
// the panel is too, and every arena.gd position (x along the side, z out from the ice, y up; metres)
// is turned a quarter round onto that side: Middle + (z, -x, y) * 100.
namespace
{
	constexpr int32 Judges = 9;
	constexpr double JudgePitch = 1.05; // m between seats
	constexpr double Riser = .6;        // m
	constexpr double SeatHeight = .36;  // m, arena.gd SEAT_HEIGHT
}

void AIceRink::SeatJudges()
{
	const FVector Middle = HallMiddle;
	auto At = [&Middle](double X, double Y, double Z) { return Middle + FVector(Z, -X, Y) * 100.0; };
	auto Size = [](double X, double Y, double Z) { return FVector(Z, X, Y) * 100.0; };
	const double Span = Judges * JudgePitch + .4;
	const double ZSeat = -29.75;
	Dress(Size(Span + .6, Riser, 2.3), At(0, Riser * .5, -29.55), 0, Surface(Hex(TEXT("1a222e")), .85f), true);
	// A draped divider behind the chairs, against the first row: from the ice it sets the panel apart
	// from the stands (without it the judges read as more crowd at eye height). A brass rail tops it.
	UMaterialInstanceDynamic* Brass = Surface(Hex(TEXT("bea775")), .35f, .6f);
	Dress(Size(Span + .6, 1.7, .06), At(0, Riser + .85, -30.68), 0, Surface(Hex(TEXT("1f2d48")), .8f), true);
	Dress(Size(Span + .6, .05, .08), At(0, Riser + 1.72, -30.68), 0, Brass);
	// The table, its skirt toward the ice and a brass rail along the skirt's top.
	const double Desk = Riser + .74;
	Dress(Size(Span, .05, .75), At(0, Desk, -28.95), 0, Surface(Hex(TEXT("2b3442")), .45f, .1f), true);
	Dress(Size(Span, .72, .03), At(0, Riser + .37, -28.6), 0, Surface(Hex(TEXT("1f2d48")), .75f), true);
	Dress(Size(Span, .035, .04), At(0, Desk - .07, -28.585), 0, Brass);
	UMaterialInstanceDynamic* Chair = Surface(Hex(TEXT("161b24")), .6f, .2f);
	UMaterialInstanceDynamic* Bezel = Surface(Hex(TEXT("0c0f14")), .4f, .3f);
	UMaterialInstanceDynamic* Glow = Surface(Hex(TEXT("a9c8ff")), .3f, 0.f, 300.f);

	UInstancedStaticMeshComponent* Panel = nullptr;
	if (CrowdBody && CrowdLook)
	{
		Panel = NewObject<UInstancedStaticMeshComponent>(this);
		Panel->SetStaticMesh(CrowdBody);
		Panel->SetupAttachment(RootComponent);
		Panel->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Panel->SetCastShadow(false);
		Panel->SetNumCustomDataFloats(7);
		JudgesMaterial = UMaterialInstanceDynamic::Create(CrowdLook, this);
		JudgesMaterial->SetScalarParameterValue(TEXT("Cheer"), 0.f);
		Panel->SetMaterial(0, JudgesMaterial);
		Panel->RegisterComponent();
		Dressing.Add(Panel);
	}
	// The same panel every time, so the stills are repeatable (arena.gd's seed).
	FRandomStream Random(1906);
	const FLinearColor Suits[] = {RawColour(TEXT("1b2230")), RawColour(TEXT("26272b")), RawColour(TEXT("353b47")), RawColour(TEXT("1d2c45")), RawColour(TEXT("3d3238"))};
	const FLinearColor Fair = RawColour(TEXT("a07a62")), Deep = RawColour(TEXT("47332a"));
	for (int32 I = 0; I < Judges; ++I)
	{
		const double X = (I - (Judges - 1) * .5) * JudgePitch;
		Dress(Size(.46, .06, .44), At(X, Riser + SeatHeight - .04, ZSeat), 0, Chair, true);
		Dress(Size(.46, .5, .05), At(X, Riser + SeatHeight + .27, ZSeat - .25), 0, Chair, true);
		// The spectator faces its +Y; a yaw of -90 turns that to +X, the ice from here. Each settled a little their own way.
		const float Scale = Random.FRandRange(.95f, 1.05f);
		const double Settled = FMath::RadiansToDegrees(Random.FRandRange(-.08f, .08f));
		const FLinearColor Suit = Suits[Random.RandHelper(UE_ARRAY_COUNT(Suits))] * .65f;
		const FLinearColor Skin = FMath::Lerp(Fair, Deep, FMath::Pow(Random.FRand(), 1.5f));
		const float Timing = Random.FRand();
		if (Panel)
		{
			const int32 Index = Panel->AddInstance(FTransform(FRotator(0, -90.0 + Settled, 0), At(X, Riser, ZSeat - .02), FVector(Scale)), true);
			const float Data[7] = {Suit.R, Suit.G, Suit.B, Skin.R, Skin.G, Skin.B, Timing};
			Panel->SetCustomData(Index, TArrayView<const float>(Data, 7), false);
		}
		// A scoring screen on the desk, tipped back, lit toward its judge: its face is its -X, tilted up 12.6 degrees.
		const FRotator Tip(-FMath::RadiansToDegrees(.22), 0, 0);
		const FVector Screen = At(X + .18, Desk + .14, -28.98);
		UStaticMeshComponent* Frame = Dress(FVector(3, 36, 24), Screen, 0, Bezel);
		Frame->SetWorldRotation(Tip);
		UStaticMeshComponent* Face = Dress(FVector(.4, 32, 20), Screen + Tip.RotateVector(FVector(-1.7, 0, 0)), 0, Glow);
		Face->SetWorldRotation(Tip);
	}
	if (Panel)
	{
		Panel->MarkRenderStateDirty();
	}
	else
	{
		UE_LOG(LogIceRun, Log, TEXT("Judges' panel without its judges: the crowd's spectator did not load."));
	}
}

void AIceRink::ApplyVenueById(const FString& Id, const TSharedPtr<FJsonObject>& Catalog)
{
	const TArray<TSharedPtr<FJsonValue>>* Venues = nullptr;
	TSharedPtr<FJsonObject> GrandPrix;
	if (Catalog.IsValid() && Catalog->TryGetArrayField(TEXT("venues"), Venues))
	{
		for (const TSharedPtr<FJsonValue>& Value : *Venues)
		{
			const TSharedPtr<FJsonObject> V = Value.IsValid() ? Value->AsObject() : nullptr;
			FString Each;
			if (!V.IsValid() || !V->TryGetStringField(TEXT("id"), Each))
			{
				continue;
			}
			if (Each == Id)
			{
				ApplyVenue(V);
				return;
			}
			if (Each == TEXT("grand-prix"))
			{
				GrandPrix = V;
			}
		}
	}
	if (GrandPrix.IsValid())
	{
		ApplyVenue(GrandPrix);
	}
}

void AIceRink::ApplyVenue(const TSharedPtr<FJsonObject>& Venue)
{
	if (!Venue.IsValid())
	{
		return;
	}
	Venue->TryGetStringField(TEXT("id"), CurrentVenue);
	const TSharedPtr<FJsonObject>* Found = nullptr;
	const TSharedPtr<FJsonObject> L = Venue->TryGetObjectField(TEXT("light"), Found) ? *Found : MakeShared<FJsonObject>();
	auto Num = [&L](const TCHAR* Key, double Default) { double V = Default; L->TryGetNumberField(Key, V); return V; };
	auto Col = [&L](const TCHAR* Key, const TCHAR* Default) { FString S = Default; L->TryGetStringField(Key, S); return Hex(*S); };
	bool bOutdoor = false, bKissCry = false, bJudges = false;
	Venue->TryGetBoolField(TEXT("outdoor"), bOutdoor);
	Venue->TryGetBoolField(TEXT("kissAndCry"), bKissCry);
	Venue->TryGetBoolField(TEXT("judges"), bJudges);
	double CrowdShare = .86;
	Venue->TryGetNumberField(TEXT("crowd"), CrowdShare);
	FString Banner, Fascia;
	Venue->TryGetStringField(TEXT("banner"), Banner);
	Venue->TryGetStringField(TEXT("fascia"), Fascia);

	// Outdoors there is no roof, no stands and nobody seated. Visibility, not the camera's hidden
	// list, so the Rink camera's roof cutaway cannot bring the roof back.
	for (const TWeakObjectPtr<UPrimitiveComponent>& Part : RoofParts)
	{
		if (Part.IsValid()) Part->SetVisibility(!bOutdoor);
	}
	for (const TWeakObjectPtr<UPrimitiveComponent>& Part : HallParts)
	{
		if (Part.IsValid()) Part->SetVisibility(!bOutdoor);
	}
	if (Crowd)
	{
		Crowd->SetVisibility(!bOutdoor);
	}
	SetCrowd(bOutdoor ? 0.0 : CrowdShare);

	// The roof grid: only a fraction lit, spread evenly (the 25 ranked by a stride of 7, as arena.gd).
	const double Lit = Num(TEXT("fixtures"), 1.0);
	for (int32 I = 0; I < RoofSpots.Num(); ++I)
	{
		if (!RoofSpots[I]) continue;
		const bool bOn = !bOutdoor && (double((I * 7) % RoofSpots.Num()) + .5) / RoofSpots.Num() < Lit;
		RoofSpots[I]->SetVisibility(bOn);
		RoofSpots[I]->SetIntensity(110000.f * float(Num(TEXT("fixtureScale"), 1.0)));
		RoofSpots[I]->SetLightColor(Col(TEXT("fixtureColor"), TEXT("eaf2ff")));
	}
	// The house lights stood in for arena.gd's ambient, so they follow the ambient.
	for (USpotLightComponent* House : HouseSpots)
	{
		if (!House) continue;
		House->SetVisibility(!bOutdoor);
		House->SetIntensity(40000.f * float(Num(TEXT("ambientScale"), 1.0)));
	}
	if (KeyLight)
	{
		KeyLight->SetIntensity(80.f * float(Num(TEXT("keyScale"), 1.0)));
		KeyLight->SetLightColor(Col(TEXT("key"), TEXT("e5efff")));
	}
	if (Sky)
	{
		Sky->SetIntensity(float(Num(TEXT("ambientScale"), 1.0)));
		Sky->SetLightColor(Col(TEXT("ambient"), TEXT("bacddd")));
	}
	if (HallFog)
	{
		HallFog->SetFogDensity(.004f * float(Num(TEXT("fogScale"), 1.0)));
		HallFog->SetFogInscatteringColor(Col(TEXT("fog"), TEXT("34465b")));
	}
	if (HallGrade)
	{
		// Manual exposure scales by 2^bias: the venue's exposure multiplier is a bias of log2 of it.
		HallGrade->Settings.AutoExposureBias = -9.f + float(FMath::Log2(FMath::Max(.05, Num(TEXT("exposure"), 1.0))));
	}
	if (ConcreteMaterial)
	{
		ConcreteMaterial->SetVectorParameterValue(TEXT("Color"), bOutdoor ? Hex(TEXT("e8eef5")) : Hex(TEXT("6c7c8c")));
	}
	if (SheetMaterial)
	{
		SheetMaterial->SetScalarParameterValue(TEXT("OutdoorMode"), bOutdoor ? 1.f : 0.f);
	}

	// arena.gd apply_venue, the reference realism pass: LED dasher boards at the arena, broadcast and
	// gala (indoors, not at the works); per lighting, the slab's tone, the boards' palette and their
	// bounce on the ice, the follow-spot pool, the ribbon and the beams. Godot's colours here are
	// source_color uniforms, linearised as Godot does; SheetTint goes raw (M_Ice linearises it).
	{
		auto Srgb = [](float R, float G, float B)
		{
			return FLinearColor::FromSRGBColor(FColor(uint8(FMath::RoundToInt(R * 255.f)), uint8(FMath::RoundToInt(G * 255.f)), uint8(FMath::RoundToInt(B * 255.f))));
		};
		FString Lighting = TEXT("arena");
		Venue->TryGetStringField(TEXT("lighting"), Lighting);
		bool bWorks = false;
		Venue->TryGetBoolField(TEXT("works"), bWorks);
		const bool bGala = Lighting == TEXT("gala");
		const bool bBroadcast = Lighting == TEXT("broadcast");
		const bool bLedBoards = !bOutdoor && !bWorks && (Lighting == TEXT("arena") || bBroadcast || bGala);
		FLinearColor SheetCol(.71f, .78f, .85f, 1.f);
		FLinearColor LedBase = Srgb(.03f, .08f, .22f);
		FLinearColor LedAccent = Srgb(.14f, .56f, .98f);
		FLinearColor LedAlt = Srgb(.28f, .30f, .90f);
		float LedBounce = bLedBoards ? .78f : 0.f, PoolStrength = .18f, PoolRadius = 6.5f;
		if (bBroadcast)
		{
			SheetCol = FLinearColor(.68f, .75f, .83f, 1.f);
			LedBase = Srgb(.08f, .04f, .20f); LedAccent = Srgb(.95f, .20f, .62f); LedAlt = Srgb(.22f, .44f, 1.f);
			LedBounce = 1.05f;
			PoolStrength = .24f;
			PoolRadius = 6.2f;
		}
		else if (bGala)
		{
			SheetCol = FLinearColor(.08f, .22f, .56f, 1.f);
			LedBase = Srgb(.015f, .035f, .14f); LedAccent = Srgb(.16f, .48f, 1.f); LedAlt = Srgb(.46f, .22f, .92f);
			LedBounce = .62f;
			PoolStrength = 1.f;
			PoolRadius = 4.8f;
		}
		else if (Lighting == TEXT("club") || Lighting == TEXT("dawn"))
		{
			SheetCol = FLinearColor(.80f, .86f, .90f, 1.f);
			PoolStrength = 0.f;
		}
		else if (bOutdoor)
		{
			SheetCol = FLinearColor(.60f, .68f, .78f, 1.f);
			PoolStrength = 0.f;
		}
		if (SheetMaterial)
		{
			SheetMaterial->SetVectorParameterValue(TEXT("SurroundTint"), bGala ? FLinearColor(.025f, .075f, .22f, 1.f) : FLinearColor(.09f, .13f, .19f, 1.f));
			SheetMaterial->SetVectorParameterValue(TEXT("SheetTint"), SheetCol);
			SheetMaterial->SetScalarParameterValue(TEXT("BoardLedStrength"), LedBounce);
			SheetMaterial->SetVectorParameterValue(TEXT("BoardLedColor"), LedAccent);
			SheetMaterial->SetVectorParameterValue(TEXT("BoardLedAlt"), LedAlt);
			SheetMaterial->SetScalarParameterValue(TEXT("SpotPoolStrength"), PoolStrength);
			SheetMaterial->SetVectorParameterValue(TEXT("SpotPoolColor"), bGala ? Srgb(.82f, .93f, 1.f) : Srgb(.96f, .98f, 1.f));
			SheetMaterial->SetScalarParameterValue(TEXT("SpotPoolRadius"), PoolRadius);
		}
		if (BoardLeds)
		{
			BoardLeds->SetVisibility(bLedBoards);
		}
		for (UMaterialInstanceDynamic* Led : {RibbonMaterial.Get(), BoardLedMaterial.Get()})
		{
			if (!Led) continue;
			Led->SetVectorParameterValue(TEXT("BaseColor"), LedBase);
			Led->SetVectorParameterValue(TEXT("AccentColor"), LedAccent);
			Led->SetVectorParameterValue(TEXT("SecondaryColor"), LedAlt);
		}
		if (RibbonMaterial)
		{
			RibbonMaterial->SetScalarParameterValue(TEXT("Brightness"), bOutdoor ? 0.f : (bGala ? .60f : (bBroadcast ? 1.28f : 1.05f)));
		}
		if (BoardLedMaterial)
		{
			BoardLedMaterial->SetScalarParameterValue(TEXT("Brightness"), !bLedBoards ? 0.f : (bGala ? .55f : (bBroadcast ? 1.25f : 1.02f)));
		}
		if (BeamMaterial)
		{
			BeamMaterial->SetVectorParameterValue(TEXT("BeamColor"), Srgb(.86f, bGala ? .94f : .93f, 1.f));
			BeamMaterial->SetScalarParameterValue(TEXT("Intensity"), bOutdoor ? 0.f : (bGala ? .28f : (Lighting == TEXT("arena") || bBroadcast ? .16f : .07f)));
		}
	}

	ClearDressing();
	JudgesMaterial = nullptr;
	if (bJudges)
	{
		SeatJudges();
	}
	// The frozen river and the tarn (venues.ts river, tarn, stones): natural ice, or the rink back.
	SetNaturalIce(Venue, L);
	SetSpecialVenue(Venue, L);
	const FVector Middle = HallMiddle;
	UMaterialInstanceDynamic* Cloth = Surface(Hex(TEXT("173b51")), .6f, .1f);
	if (!bOutdoor)
	{
		for (int32 Side = 0; Side < 4; ++Side)
		{
			const double Yaw = Side * 90.0;
			const FRotator Turn(0, Yaw, 0);
			// Text faces back toward the ice, which is the bank's -X.
			Words(Fascia, Middle + Turn.RotateVector(FVector(4282, 0, 820)), Yaw + 180.0, 90.f, Hex(TEXT("c9d9e7")));
			if (Banner.IsEmpty()) continue;
			for (const double Along : {-3400.0, -1700.0, 0.0, 1700.0, 3400.0})
			{
				Dress(FVector(8, 380, 500), Middle + Turn.RotateVector(FVector(4250, Along, 1280)), Yaw, Cloth);
				Words(Banner, Middle + Turn.RotateVector(FVector(4244, Along, 1300)), Yaw + 180.0, 70.f, Hex(TEXT("d8c295")));
			}
		}
	}

	// Coloured washes from the roof onto the ice (the gala; the championship's blue accent).
	const TArray<TSharedPtr<FJsonValue>>* Wash = nullptr;
	if (L->TryGetArrayField(TEXT("wash"), Wash))
	{
		for (int32 K = 0; K < Wash->Num(); ++K)
		{
			const double A = 2.0 * UE_DOUBLE_PI * K / FMath::Max(1, Wash->Num()) + .4;
			const FVector From = Middle + FVector(FMath::Cos(A) * 1600, FMath::Sin(A) * 1200, 1400);
			const FVector To = Middle + FVector(FMath::Cos(A + 1.6) * 600, FMath::Sin(A + 1.6) * 500, 0);
			DressSpot(From, To, Hex(*(*Wash)[K]->AsString()), 400000.f, 17.f, 3400.f);
		}
	}

	// arena.gd: string lights, the ring of pines and the stars belong to the outdoor rink, not natural ice.
	if (bOutdoor && !bNaturalIce)
	{
		// Posts round the boards, warm bulbs strung between them sagging a little, and pools of light.
		const FLinearColor Bulb = Col(TEXT("fixtureColor"), TEXT("ffd9a0"));
		const double Strength = Num(TEXT("stringLights"), 1.0);
		UMaterialInstanceDynamic* Post = Surface(Hex(TEXT("1a1d24")), .6f, .3f);
		UMaterialInstanceDynamic* Glow = Surface(Bulb, .4f, 0.f, float(4000.0 * Strength));
		UInstancedStaticMeshComponent* Bulbs = NewObject<UInstancedStaticMeshComponent>(this);
		Bulbs->SetStaticMesh(LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Sphere.Sphere")));
		Bulbs->SetupAttachment(RootComponent);
		Bulbs->SetMaterial(0, Glow);
		Bulbs->SetCastShadow(false);
		Bulbs->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Bulbs->RegisterComponent();
		Dressing.Add(Bulbs);
		double Since = 0.0;
		int32 Count = 0;
		for (int32 I = 0; I < RinkOutline.Num(); ++I)
		{
			const FVector A = RinkOutline[I], B = RinkOutline[(I + 1) % RinkOutline.Num()];
			const FVector Out = FVector(A - Middle).GetSafeNormal2D() * 100.0;
			const int32 Steps = FMath::Max(1, FMath::CeilToInt(FVector::Dist(A, B) / 90.0));
			for (int32 J = 0; J < Steps; ++J)
			{
				const FVector P = FMath::Lerp(A, B, double(J) / Steps) + Out;
				const double S = FMath::Fmod(Since, 600.0) / 600.0;
				Bulbs->AddInstance(FTransform(FRotator::ZeroRotator, FVector(P.X, P.Y, Middle.Z + 225 - 35 * FMath::Sin(UE_DOUBLE_PI * S)), FVector(.1)), true);
				if (FMath::Fmod(Since, 600.0) < 90.0)
				{
					Dress(FVector(8, 8, 230), FVector(P.X, P.Y, Middle.Z + 115), 0, Post);
				}
				if (Count++ % 24 == 0)
				{
					UPointLightComponent* Pool = NewObject<UPointLightComponent>(this);
					Pool->SetupAttachment(RootComponent);
					Pool->SetWorldLocation(FVector(P.X, P.Y, Middle.Z + 200));
					Pool->SetIntensityUnits(ELightUnits::Candelas);
					Pool->SetIntensity(float(800.0 * Strength));
					Pool->SetLightColor(Bulb);
					Pool->SetAttenuationRadius(900.f);
					Pool->SetCastShadows(false);
					Pool->SetMobility(EComponentMobility::Movable);
					Pool->RegisterComponent();
					Dressing.Add(Pool);
				}
				Since += FVector::Dist(A, B) / Steps;
			}
		}
		// A ring of pines past the snow, and stars: seeded, so the night is the same night every time.
		FRandomStream Woods(1214);
		UInstancedStaticMeshComponent* Pines = NewObject<UInstancedStaticMeshComponent>(this);
		Pines->SetStaticMesh(LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cone.Cone")));
		Pines->SetupAttachment(RootComponent);
		Pines->SetMaterial(0, Surface(Hex(TEXT("1d3b30")), .9f));
		Pines->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Pines->RegisterComponent();
		Dressing.Add(Pines);
		for (int32 I = 0; I < 90; ++I)
		{
			const double A = Woods.FRand() * 2.0 * UE_DOUBLE_PI, R = Woods.FRandRange(4000.f, 6200.f);
			const double H = Woods.FRandRange(600.f, 1200.f), W = H * Woods.FRandRange(.28f, .36f);
			// The engine cone is a metre tall and a metre across, its pivot at its middle.
			Pines->AddInstance(FTransform(FRotator::ZeroRotator, Middle + FVector(FMath::Cos(A) * R, FMath::Sin(A) * R, H * .5 - 10), FVector(W * 2 / 100.0, W * 2 / 100.0, H / 100.0)), true);
		}
		FRandomStream Night(1115);
		UInstancedStaticMeshComponent* Stars = NewObject<UInstancedStaticMeshComponent>(this);
		Stars->SetStaticMesh(LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Sphere.Sphere")));
		Stars->SetupAttachment(RootComponent);
		Stars->SetMaterial(0, Surface(Hex(TEXT("dfe8ff")), 1.f, 0.f, 3000.f));
		Stars->SetCastShadow(false);
		Stars->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Stars->RegisterComponent();
		Dressing.Add(Stars);
		for (int32 I = 0; I < 320; ++I)
		{
			const double A = Night.FRand() * 2.0 * UE_DOUBLE_PI, Up = Night.FRandRange(.25f, 1.4f), D = 11000.0;
			Stars->AddInstance(FTransform(FRotator::ZeroRotator, Middle + FVector(FMath::Cos(A) * D * FMath::Cos(Up), FMath::Sin(A) * D * FMath::Cos(Up), D * FMath::Sin(Up)), FVector(Night.FRandRange(.18f, .45f))), true);
		}
	}

	if (bKissCry)
	{
		// The Kiss & Cry behind one long side's boards: a backdrop with its name, a bench, flowers, two lamps.
		const FVector At = Middle + FVector(-2950, 1300, 0);
		Dress(FVector(8, 340, 260), At + FVector(-90, 0, 130), 0, Surface(Hex(TEXT("2b3d5c")), .45f, .1f), true);
		Dress(FVector(12, 360, 10), At + FVector(-88, 0, 262), 0, Surface(Hex(TEXT("bea775")), .35f, .6f));
		Dress(FVector(50, 190, 45), At + FVector(0, 0, 22), 0, Surface(Hex(TEXT("1f2a3a")), .7f), true);
		Words(TEXT("KISS & CRY"), At + FVector(-84, 0, 205), 0.0, 48.f, Hex(TEXT("e9eef6")));
		const TCHAR* Petals[] = {TEXT("e8577a"), TEXT("f2c94c"), TEXT("f7f1e8")};
		for (int32 K = 0; K < 7; ++K)
		{
			Dress(FVector(14, 14, 14), At + FVector(12 + K * 2, -75 + K * 4, 50), 0, Surface(Hex(Petals[K % 3]), .6f));
		}
		for (const double Side : {-1.0, 1.0})
		{
			DressSpot(At + FVector(120, Side * 190, 320), At + FVector(-30, 0, 80), Hex(TEXT("fff1dc")), 30000.f, 32.f, 700.f);
		}
	}

	// The scene the sky light captured is a different room now.
	GetWorldTimerManager().SetTimer(SkyTimer, this, &AIceRink::RecaptureSky, .5f, false);
	UE_LOG(LogIceRun, Log, TEXT("Venue: %s (crowd %.2f%s%s%s)."), *CurrentVenue, bOutdoor ? 0.0 : CrowdShare, bOutdoor ? TEXT(", outdoors") : TEXT(""), bKissCry ? TEXT(", Kiss & Cry") : TEXT(""), bJudges ? TEXT(", judges") : TEXT(""));
}
