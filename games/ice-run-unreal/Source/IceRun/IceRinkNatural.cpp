#include "IceRink.h"
#include "IceRun.h"
#include "IceSimSpace.h"
#include "ProceduralMeshComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Materials/MaterialInterface.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Math/RandomStream.h"
#include "Dom/JsonObject.h"
#include "Dom/JsonValue.h"

/*
 * Natural ice: tools/ice-lab/game/venues.ts's `river` (the frozen river) and `tarn` (the Glacial
 * Tarn lane, ~/ew/ew-glacial-tarn), after scripts/arena.gd add_river and add_tarn. No boards and no
 * slab; the sheet runs on as clear black ice to snowy banks under a day sky, with up to four granite
 * stones standing up through it (venues.ts `stones`, which game/rink.ts answers as it answers the
 * boards). Presentation only: the sim never hears of any of it.
 *
 * Positions are worked in Godot's frame (x, up, z, metres) so every number is arena.gd's, and land in
 * Unreal's through G(): Unreal's (X, Y, Z) cm is Godot's (x, z, y) m, as IceSimSpace::Point makes it.
 * The shapes are arena.gd's; the scatter (Godot's RandomNumberGenerator and FastNoiseLite) is the
 * engine's own seeded stream and Perlin noise, so the same kind of bank, not the same pine.
 */
namespace IceNatural
{
	/** arena.gd RIVER_HALF: half the river's width at its narrowest, m. */
	constexpr double RiverHalfWidth = 42.0;
	/** arena.gd boulder_shape: how far a stone runs on below the ice, and the sizes venues.ts may leave out. */
	constexpr double StoneBelow = .35;
	constexpr double StoneHeight = 1.25;
	constexpr double StoneRadius = 1.4;
	/** The natural sheet: arena.gd's PlaneMesh on the river, 640 by 300 m. */
	constexpr double SheetLength = 640.0;
	constexpr double SheetWidth = 300.0;
	/** arena.gd's key light rotation_degrees (x, y): the river's low winter noon, the tarn's golden hour. */
	constexpr double RiverSun[2] = {-21.0, -38.0};
	constexpr double TarnSun[2] = {-11.0, -52.0};
	/** M_Ice's ICE_NATURAL carries this many stones and bubble rings, as ice.gdshader's arrays. */
	constexpr int32 MaxStones = 4;
	constexpr int32 MaxRings = 4;
	/** Warm-up arcs left on natural ice (arena.gd tracing_strength): a few on the river, fewer on the tarn. */
	constexpr double RiverTracings = .1;
	constexpr double TarnTracings = .08;
	/**
	 * Unreal's light levels, not Godot's. The hall is exposed for its spots (EV100 9, where about 600
	 * nits reads white: IceRink.cpp's DimGlow), so Godot's 1.0 of sky glow is SkyNits here, and the sun
	 * is the venue's key scaled up to daylight against that exposure.
	 */
	constexpr float SkyNits = 600.f;
	constexpr float SunGain = 8.f;

	double RiverCentre(double X)
	{
		if (X > 50.0) return .0012 * (X - 50.0) * (X - 50.0);
		if (X < -50.0) return -.0012 * (X + 50.0) * (X + 50.0);
		return 0.0;
	}

	double RiverHalf(double X) { return RiverHalfWidth + 2.5 * FMath::Sin(X * .031 + 1.3) + 1.5 * FMath::Sin(X * .083); }

	/** Godot's frame (metres) to Unreal's world (cm). */
	FVector G(double X, double Y, double Z) { return FVector(X, Z, Y) * IceSimSpace::CmPerM; }
	FVector G(const FVector& Godot) { return G(Godot.X, Godot.Y, Godot.Z); }

	/** arena.gd boulder_shape: a stone (sim metres) as its ellipsoid, centre and radii in Godot's frame. */
	void BoulderShape(double X, double Y, double R, double Height, FVector& Centre, FVector& Radii)
	{
		const double B = Height + StoneBelow;
		const double A = R / FMath::Sqrt(1.0 - FMath::Square(StoneBelow / B));
		// SimSpace.point(x, y, -below).
		Centre = FVector(X, -StoneBelow, IceSimSpace::RinkCentreY - Y);
		Radii = FVector(A, B, A);
	}

	/** FastNoiseLite's fractal noise, after a fashion: Perlin octaves, each half the last, about -1..1. */
	double Fbm(double X, double Z, double Frequency, int32 Octaves, int32 Seed)
	{
		const double Offset = Seed * 1.37;
		double Sum = 0.0, Amp = 1.0, Norm = 0.0, F = Frequency;
		for (int32 O = 0; O < Octaves; ++O)
		{
			Sum += Amp * FMath::PerlinNoise2D(FVector2D(X * F + Offset, Z * F - Offset));
			Norm += Amp;
			Amp *= .5;
			F *= 2.0;
		}
		return Sum / Norm;
	}

	double Fbm3(const FVector& P, int32 Seed)
	{
		const FVector Offset(Seed * 1.37, -Seed * .71, Seed * .29);
		double Sum = 0.0, Amp = 1.0, Norm = 0.0, F = 1.0;
		for (int32 O = 0; O < 4; ++O)
		{
			Sum += Amp * FMath::PerlinNoise3D(P * F + Offset);
			Norm += Amp;
			Amp *= .5;
			F *= 2.0;
		}
		return Sum / Norm;
	}

	/** arena.gd bank_height: the shore runs on down under the ice, then rises through snow to wooded slopes. */
	double BankHeight(double X, double Z, int32 Seed)
	{
		const double D = FMath::Abs(Z - RiverCentre(X)) - RiverHalf(X);
		const double Rise = D < 0.0 ? D * .15 : 5.5 * FMath::SmoothStep(0.0, 22.0, D) + .05 * D;
		return -.35 + Rise + Fbm(X, Z, .012, 4, Seed) * (.3 + 3.0 * FMath::SmoothStep(0.0, 30.0, FMath::Max(D, 0.0)));
	}

	/** add_tarn's tarn_shore_radius: the basin's shore, m from the sheet's centre, by angle. */
	double TarnShoreRadius(double A)
	{
		return 56.0 + 7.5 * FMath::Cos(A * 2.0 - .4) + 4.0 * FMath::Sin(A * 3.0 + 1.1) + 2.5 * FMath::Cos(A * 5.0 + .6);
	}

	/** add_tarn's tarn_height: the basin's floor under the ice, rising past the shore to the slopes. */
	double TarnHeight(double X, double Z, int32 Seed)
	{
		const double Dist = FVector2D(X, Z).Size() - TarnShoreRadius(FMath::Atan2(Z, X));
		const double Rise = Dist < 0.0 ? Dist * .14 : 7.0 * FMath::SmoothStep(0.0, 26.0, Dist) + .14 * Dist;
		return -.45 + Rise + Fbm(X, Z, .011, 4, Seed) * (.35 + 4.5 * FMath::SmoothStep(0.0, 35.0, FMath::Max(Dist, 0.0)));
	}

	/** Godot's DirectionalLight3D at rotation_degrees (Pitch, Yaw) shines down its -Z: Ry * Rx * (0, 0, -1). */
	FRotator GodotSun(double PitchDeg, double YawDeg)
	{
		const double P = FMath::DegreesToRadians(PitchDeg), Y = FMath::DegreesToRadians(YawDeg);
		const FVector Down(-FMath::Cos(P) * FMath::Sin(Y), FMath::Sin(P), -FMath::Cos(P) * FMath::Cos(Y));
		return FVector(Down.X, Down.Z, Down.Y).Rotation();
	}

	FLinearColor Lin(const FString& Code) { return FLinearColor::FromSRGBColor(FColor::FromHex(Code)); }

	/** Godot's Color.lerp on sRGB values, then to linear (vertex_color_is_srgb). */
	FLinearColor SrgbLerp(const TCHAR* A, const TCHAR* B, double T)
	{
		const FColor X = FColor::FromHex(A), Y = FColor::FromHex(B);
		auto Mix = [T](uint8 U, uint8 V) { return uint8(FMath::RoundToInt(FMath::Lerp(double(U), double(V), T))); };
		return FLinearColor::FromSRGBColor(FColor(Mix(X.R, Y.R), Mix(X.G, Y.G), Mix(X.B, Y.B)));
	}

	FLinearColor SrgbLerp(const FLinearColor& A, const FLinearColor& B, double T)
	{
		const FColor X = A.ToFColor(true), Y = B.ToFColor(true);
		auto Mix = [T](uint8 U, uint8 V) { return uint8(FMath::RoundToInt(FMath::Lerp(double(U), double(V), T))); };
		return FLinearColor::FromSRGBColor(FColor(Mix(X.R, Y.R), Mix(X.G, Y.G), Mix(X.B, Y.B)));
	}

	/** One mesh's worth of triangles, built in Godot's frame, smooth normals from the faces. */
	struct FMeshBuild
	{
		TArray<FVector> V;
		TArray<int32> T;
		TArray<FLinearColor> C;

		int32 Add(const FVector& Godot, const FLinearColor& Colour = FLinearColor::White)
		{
			C.Add(Colour);
			return V.Add(G(Godot));
		}

		/**
		 * A triangle facing Toward (Godot's frame), wound as IceRink.cpp's Triangle winds them: Unreal's
		 * front face has cross(B - A, C - A) pointing away from the viewer, so a face wound the other way
		 * is culled, or on a two-sided material shaded from behind (black).
		 */
		void Tri(int32 A, int32 B, int32 C2, const FVector& Toward)
		{
			const FVector Face = FVector::CrossProduct(V[B] - V[A], V[C2] - V[A]);
			if (FVector::DotProduct(Face, G(Toward)) <= 0.0) T.Append({A, B, C2});
			else T.Append({A, C2, B});
		}

		void Commit(UProceduralMeshComponent* Mesh, int32 Section, bool bColours) const
		{
			TArray<FVector> N;
			N.Init(FVector::ZeroVector, V.Num());
			for (int32 I = 0; I + 2 < T.Num(); I += 3)
			{
				// Tri's winding: the face's outward normal is the negated cross product.
				const FVector Face = -FVector::CrossProduct(V[T[I + 1]] - V[T[I]], V[T[I + 2]] - V[T[I]]);
				N[T[I]] += Face;
				N[T[I + 1]] += Face;
				N[T[I + 2]] += Face;
			}
			for (FVector& Normal : N) Normal = Normal.GetSafeNormal(UE_SMALL_NUMBER, FVector::UpVector);
			Mesh->CreateMeshSection_LinearColor(Section, V, T, N, {}, bColours ? C : TArray<FLinearColor>(), {}, false);
		}
	};

	/** arena.gd boulder_mesh: a sphere of Detail segments, lumpy where it split, on an ellipsoid of Radii. */
	void Boulder(FMeshBuild& M, const FVector& Radii, int32 Seed, int32 Detail, const FVector& At, double Yaw, const FVector& Scale = FVector::OneVector, const FLinearColor& Colour = FLinearColor::White)
	{
		const int32 Rings = Detail / 2;
		const int32 Base = M.V.Num();
		for (int32 R = 0; R <= Rings; ++R)
		{
			const double Polar = UE_DOUBLE_PI * R / Rings;
			for (int32 S = 0; S <= Detail; ++S)
			{
				const double Around = 2.0 * UE_DOUBLE_PI * S / Detail;
				const FVector N(FMath::Sin(Polar) * FMath::Cos(Around), FMath::Cos(Polar), FMath::Sin(Polar) * FMath::Sin(Around));
				const double Lump = 1.0 + .14 * Fbm3(N * 1.28, Seed) + .04 * Fbm3(N * 4.0, Seed + 1);
				// Godot's frame: y up; the yaw turns about it, then the (global) scale.
				const FVector Local = N * Lump * Radii;
				const FVector Turned = FQuat(FVector(0, 1, 0), Yaw).RotateVector(Local) * Scale;
				M.Add(At + Turned, Colour);
			}
		}
		const int32 Row = Detail + 1;
		for (int32 R = 0; R < Rings; ++R)
		{
			for (int32 S = 0; S < Detail; ++S)
			{
				const int32 A = Base + R * Row + S, B = A + Row;
				const FVector Out = ((M.V[A] + M.V[B + 1]) * .5 / IceSimSpace::CmPerM);
				const FVector Toward = FVector(Out.X, Out.Z, Out.Y) - At;
				M.Tri(A, B, A + 1, Toward);
				M.Tri(B, B + 1, A + 1, Toward);
			}
		}
	}

	/** arena.gd ring_band: one tier of a spruce, Seg sides, from (Y0, R0) up to (Y1, R1). */
	void RingBand(FMeshBuild& M, const FTransform& Tree, const FLinearColor& Tone, int32 Seg, double Y0, double R0, double Y1, double R1, const FLinearColor& C0, const FLinearColor& C1, int32 Tier)
	{
		for (int32 K = 0; K < Seg; ++K)
		{
			const double A0 = 2.0 * UE_DOUBLE_PI * K / Seg + Tier * .7;
			const double A1 = 2.0 * UE_DOUBLE_PI * (K + 1) / Seg + Tier * .7;
			const double W0 = 1.0 + .16 * FMath::Sin(K * 2.3 + Tier * 1.7);
			const double W1 = 1.0 + .16 * FMath::Sin(((K + 1) % Seg) * 2.3 + Tier * 1.7);
			const FVector B0(FMath::Cos(A0) * R0 * W0, Y0, FMath::Sin(A0) * R0 * W0);
			const FVector B1(FMath::Cos(A1) * R0 * W1, Y0, FMath::Sin(A1) * R0 * W1);
			const FVector T0(FMath::Cos(A0) * R1 * W0, Y1, FMath::Sin(A0) * R1 * W0);
			const FVector T1(FMath::Cos(A1) * R1 * W1, Y1, FMath::Sin(A1) * R1 * W1);
			const FVector Side = FVector(FMath::Cos((A0 + A1) * .5), .4, FMath::Sin((A0 + A1) * .5));
			const int32 I0 = M.Add(Tree.TransformPosition(B0), C0 * Tone), I1 = M.Add(Tree.TransformPosition(T0), C1 * Tone), I2 = M.Add(Tree.TransformPosition(B1), C0 * Tone);
			const int32 I3 = M.Add(Tree.TransformPosition(T1), C1 * Tone);
			const FVector Toward = Tree.TransformVector(Side);
			M.Tri(I0, I1, I2, Toward);
			M.Tri(I2, I1, I3, Toward);
		}
	}

	/** arena.gd pine_mesh: a spruce a metre tall, scaled per tree: a trunk, six drooping tiers, snow on each. */
	void Pine(FMeshBuild& M, const FTransform& Tree, const FLinearColor& Tone)
	{
		const FLinearColor Bark = Lin(TEXT("3a2b20"));
		RingBand(M, Tree, Tone, 9, 0.0, .035, .2, .02, Bark, Bark, 0);
		for (int32 T = 0; T < 6; ++T)
		{
			const double F = T / 6.0;
			const double Low = .1 + F * .74;
			const double Rad = .5 * (1.0 - F * .8);
			const double Top = Low + .28 - .06 * F;
			const FLinearColor Needle = SrgbLerp(TEXT("04281a"), TEXT("0c3a22"), F);
			const FLinearColor Dusting = SrgbLerp(Lin(TEXT("dfe7ee")), Needle, .88);
			RingBand(M, Tree, Tone, 9, Low - .05, Rad, Low + .12, Rad * .5, Needle, Needle, T + 1);
			RingBand(M, Tree, Tone, 9, Low + .12, Rad * .5, Top, 0.0, Dusting, Lin(TEXT("e6edf3")), T + 1);
		}
	}

	/** A tree's transform in Godot's frame: Basis(UP, Yaw).scaled(W, H, W) at Foot. */
	FTransform TreeAt(const FVector& Foot, double Yaw, double W, double H)
	{
		return FTransform(FQuat(FVector(0, 1, 0), Yaw), Foot, FVector(W, H, W));
	}

	/**
	 * Godot's ProceduralSkyMaterial: sky_horizon to sky_top by elevation (sky_curve .15), ground_horizon
	 * to ground_bottom below (ground_curve .02). Elevation in radians.
	 */
	FLinearColor SkyAt(double Elevation, const FLinearColor& Top, const FLinearColor& Horizon, const FLinearColor& GroundHorizon, const FLinearColor& GroundBottom)
	{
		const double VAngle = UE_DOUBLE_HALF_PI - Elevation;
		if (VAngle <= UE_DOUBLE_HALF_PI)
		{
			const double C = 1.0 - VAngle / UE_DOUBLE_HALF_PI;
			return FMath::Lerp(Horizon, Top, float(FMath::Clamp(1.0 - FMath::Pow(1.0 - C, 1.0 / .15), 0.0, 1.0)));
		}
		const double C = (VAngle - UE_DOUBLE_HALF_PI) / UE_DOUBLE_HALF_PI;
		return FMath::Lerp(GroundHorizon, GroundBottom, float(FMath::Clamp(1.0 - FMath::Pow(1.0 - C, 1.0 / .02), 0.0, 1.0)));
	}
}

using namespace IceNatural;

UProceduralMeshComponent* AIceRink::DressMesh(UMaterialInterface* Material, bool bShadow)
{
	UProceduralMeshComponent* Mesh = NewObject<UProceduralMeshComponent>(this);
	Mesh->SetupAttachment(RootComponent);
	Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	Mesh->SetCastShadow(bShadow);
	Mesh->RegisterComponent();
	Mesh->SetMaterial(0, Material);
	Dressing.Add(Mesh);
	return Mesh;
}

void AIceRink::SetNaturalIce(const TSharedPtr<FJsonObject>& Venue, const TSharedPtr<FJsonObject>& Light)
{
	const TSharedPtr<FJsonObject>* River = nullptr;
	const bool bRiver = Venue.IsValid() && Venue->TryGetObjectField(TEXT("river"), River) && River && River->IsValid();
	bool bTarn = false;
	if (Venue.IsValid()) Venue->TryGetBoolField(TEXT("tarn"), bTarn);
	bTarn = bTarn && bRiver;
	bNaturalIce = bRiver;

	// The rink's own boards, slab and fan-shaped sheet; on natural ice the long sheet instead.
	Boards->SetVisibility(!bRiver);
	if (FloorSlab) FloorSlab->SetVisibility(!bRiver);
	Sheet->SetMeshSectionVisible(0, !bRiver);
	if (bRiver && Sheet->GetNumSections() < 2)
	{
		const double X = SheetLength * .5, Z = SheetWidth * .5;
		const TArray<FVector> V = {G(-X, 0, -Z), G(X, 0, -Z), G(X, 0, Z), G(-X, 0, Z)};
		TArray<FVector> N;
		N.Init(FVector::UpVector, 4);
		TArray<int32> T;
		for (const FIntVector& Tri : {FIntVector(0, 1, 2), FIntVector(0, 2, 3)})
		{
			const FVector Face = FVector::CrossProduct(V[Tri.Y] - V[Tri.X], V[Tri.Z] - V[Tri.X]);
			if (Face.Z <= 0.0) T.Append({Tri.X, Tri.Y, Tri.Z});
			else T.Append({Tri.X, Tri.Z, Tri.Y});
		}
		Sheet->CreateMeshSection_LinearColor(1, V, T, N, {}, {}, {}, false);
		Sheet->SetMaterial(1, SheetMaterial);
	}
	if (Sheet->GetNumSections() > 1) Sheet->SetMeshSectionVisible(1, bRiver);

	if (KeyLight)
	{
		KeyLight->SetWorldRotation(bTarn ? GodotSun(TarnSun[0], TarnSun[1]) : bRiver ? GodotSun(RiverSun[0], RiverSun[1]) : HallKeyRotation);
		KeyLight->SetCastShadows(bRiver);
		if (bRiver) KeyLight->SetIntensity(KeyLight->Intensity * SunGain);
	}

	FString SkyCode = TEXT("a9c1dc");
	if (Light.IsValid()) Light->TryGetStringField(TEXT("sky"), SkyCode);
	double Depth = 1.1;
	if (bRiver) (*River)->TryGetNumberField(TEXT("depth"), Depth);

	// venues.ts stones, as arena.gd's ellipsoids; M_Ice carries up to four.
	TArray<FVector> Centres, Radii;
	const TArray<TSharedPtr<FJsonValue>>* Stones = nullptr;
	if (bRiver && Venue->TryGetArrayField(TEXT("stones"), Stones))
	{
		for (const TSharedPtr<FJsonValue>& Value : *Stones)
		{
			const TSharedPtr<FJsonObject> S = Value->AsObject();
			if (!S.IsValid()) continue;
			double X = 0.0, Y = 0.0, R = StoneRadius, H = StoneHeight;
			S->TryGetNumberField(TEXT("x"), X);
			S->TryGetNumberField(TEXT("y"), Y);
			S->TryGetNumberField(TEXT("r"), R);
			S->TryGetNumberField(TEXT("height"), H);
			FVector C, Rd;
			BoulderShape(X, Y, R, H, C, Rd);
			Centres.Add(C);
			Radii.Add(Rd);
		}
	}

	if (SheetMaterial)
	{
		SheetMaterial->SetScalarParameterValue(TEXT("RiverMode"), bRiver ? 1.f : 0.f);
		SheetMaterial->SetScalarParameterValue(TEXT("TarnMode"), bTarn ? 1.f : 0.f);
		SheetMaterial->SetScalarParameterValue(TEXT("RiverDepth"), float(Depth));
		SheetMaterial->SetScalarParameterValue(TEXT("TracingStrength"), bTarn ? float(TarnTracings) : bRiver ? float(RiverTracings) : 1.f);
		SheetMaterial->SetVectorParameterValue(TEXT("SkyTint"), Lin(SkyCode));
		SheetMaterial->SetScalarParameterValue(TEXT("SkyGlow"), SkyNits);
		const int32 Count = FMath::Min(Centres.Num(), MaxStones);
		SheetMaterial->SetScalarParameterValue(TEXT("StoneCount"), float(Count));
		for (int32 I = 0; I < Count; ++I)
		{
			SheetMaterial->SetVectorParameterValue(FName(*FString::Printf(TEXT("Stone%d"), I)), FLinearColor(Centres[I].X, Centres[I].Y, Centres[I].Z, 0.f));
			SheetMaterial->SetVectorParameterValue(FName(*FString::Printf(TEXT("StoneRadii%d"), I)), FLinearColor(Radii[I].X, Radii[I].Y, Radii[I].Z, 0.f));
		}
	}

	// The lesson's bubble targets become rings in the ice, or come back as rings on it.
	if (LessonTargets.Num() > 0)
	{
		const TArray<FIceTarget> Keep = LessonTargets;
		LessonTargets.Reset();
		SetTutorialTargets(Keep, LessonNext);
	}
	else
	{
		UpdateBubbleRings();
	}

	if (!bRiver)
	{
		return;
	}

	UMaterialInstanceDynamic* Snow = UMaterialInstanceDynamic::Create(SnowBase, this);
	Snow->SetScalarParameterValue(TEXT("EarthShows"), 1.f);
	Snow->SetScalarParameterValue(TEXT("Glow"), SkyNits);
	UMaterialInstanceDynamic* Shovelled = UMaterialInstanceDynamic::Create(SnowBase, this);
	Shovelled->SetScalarParameterValue(TEXT("EarthShows"), 0.f);
	Shovelled->SetScalarParameterValue(TEXT("Glow"), SkyNits);
	UMaterialInterface* Rock = RockBase;
	UMaterialInstanceDynamic* Trees = UMaterialInstanceDynamic::Create(TintedBase, this);
	Trees->SetScalarParameterValue(TEXT("Roughness"), .92f);

	// The sky: Godot's ProceduralSkyMaterial in a dome's vertex colours, the river's noon or the tarn's golden hour.
	{
		const FLinearColor Top = Lin(bTarn ? TEXT("13264c") : TEXT("4f7fb8"));
		const FLinearColor Horizon = Lin(bTarn ? TEXT("e09160") : SkyCode);
		const FLinearColor GroundHorizon = Lin(bTarn ? TEXT("8c7d78") : TEXT("c9d6e4"));
		const FLinearColor GroundBottom = Lin(bTarn ? TEXT("2b3545") : TEXT("8d9aa8"));
		FMeshBuild M;
		const double Elevations[] = {-20, -10, -4, -2, -1, 0, .5, 1, 2, 3, 5, 7, 10, 14, 19, 25, 32, 40, 50, 62, 75, 89.5};
		const int32 Rings = UE_ARRAY_COUNT(Elevations), Segs = 64;
		constexpr double Radius = 3000.0;
		for (int32 R = 0; R < Rings; ++R)
		{
			const double E = FMath::DegreesToRadians(Elevations[R]);
			const FLinearColor C = SkyAt(E, Top, Horizon, GroundHorizon, GroundBottom);
			for (int32 S = 0; S <= Segs; ++S)
			{
				const double A = 2.0 * UE_DOUBLE_PI * S / Segs;
				M.Add(FVector(FMath::Cos(E) * FMath::Cos(A), FMath::Sin(E), FMath::Cos(E) * FMath::Sin(A)) * Radius, C);
			}
		}
		for (int32 R = 0; R + 1 < Rings; ++R)
		{
			for (int32 S = 0; S < Segs; ++S)
			{
				const int32 A = R * (Segs + 1) + S, B = A + Segs + 1;
				const FVector In = -FVector(FMath::Cos(2.0 * UE_DOUBLE_PI * (S + .5) / Segs), 0, FMath::Sin(2.0 * UE_DOUBLE_PI * (S + .5) / Segs));
				M.Tri(A, B, A + 1, In);
				M.Tri(B, B + 1, A + 1, In);
			}
		}
		UMaterialInstanceDynamic* SkyLook = UMaterialInstanceDynamic::Create(SkyBase, this);
		SkyLook->SetScalarParameterValue(TEXT("Glow"), SkyNits);
		M.Commit(DressMesh(SkyLook, false), 0, true);
	}

	// The shovelled bank where the boards would stand: lumpy, waist-low, round the sheet's rounded edge.
	{
		TArray<FVector2D> Path, Normals;
		const FVector2D Corners[4] = {{19, 19}, {-19, 19}, {-19, -19}, {19, -19}};
		for (int32 C = 0; C < 4; ++C)
		{
			const double Start = C * UE_DOUBLE_PI * .5;
			for (int32 K = 0; K < 13; ++K)
			{
				const double A = Start + UE_DOUBLE_PI * .5 * K / 12.0;
				Normals.Add(FVector2D(FMath::Cos(A), FMath::Sin(A)));
				Path.Add(Corners[C] + Normals.Last() * 9.0);
			}
			const FVector2D Out(FMath::Cos(Start + UE_DOUBLE_PI * .5), FMath::Sin(Start + UE_DOUBLE_PI * .5));
			const FVector2D From = Corners[C] + Out * 9.0, To = Corners[(C + 1) % 4] + Out * 9.0;
			for (int32 K = 1; K < 26; ++K)
			{
				Path.Add(FMath::Lerp(From, To, K / 26.0));
				Normals.Add(Out);
			}
		}
		FMeshBuild M;
		constexpr int32 J = 10;
		const int32 Count = Path.Num();
		for (int32 I = 0; I < Count; ++I)
		{
			const double Lump = .75 + .5 * (Fbm(I * 1.3, 0.0, .18, 5, 77) * .5 + .5);
			const double Width = 1.9 * (.85 + .3 * (Fbm(I * .7 + 40.0, 0.0, .18, 5, 77) * .5 + .5));
			for (int32 K = 0; K <= J; ++K)
			{
				const double S = -1.0 + 2.0 * K / J;
				const double H = .62 * Lump * FMath::Pow(FMath::Max(0.0, 1.0 - S * S), .6) + Fbm(I * 2.0, S * 3.0, .18, 5, 77) * .06 - .03;
				const FVector2D P2 = Path[I] + Normals[I] * (S * Width * .5 + Width * .5 - .35);
				M.Add(FVector(P2.X, H, P2.Y));
			}
		}
		for (int32 I = 0; I < Count; ++I)
		{
			const int32 I2 = (I + 1) % Count;
			for (int32 K = 0; K < J; ++K)
			{
				const int32 A = I * (J + 1) + K, B = I2 * (J + 1) + K;
				M.Tri(A, B, A + 1, FVector(0, 1, 0));
				M.Tri(B, B + 1, A + 1, FVector(0, 1, 0));
			}
		}
		M.Commit(DressMesh(Shovelled), 0, false);
	}

	FMeshBuild Ground, Pines, Rocks;
	if (bTarn)
	{
		// add_tarn_basin: rings out from the shore, the ice's own edge to the far slopes.
		constexpr int32 TarnSeed = 2026;
		const double Rows[] = {-4.0, -1.5, 0.0, 1.0, 2.5, 5.0, 9.0, 15.0, 24.0, 36.0, 52.0, 74.0, 102.0, 138.0};
		const int32 N = UE_ARRAY_COUNT(Rows), Segs = 96;
		for (int32 I = 0; I <= Segs; ++I)
		{
			const double A = 2.0 * UE_DOUBLE_PI * I / Segs;
			for (const double U : Rows)
			{
				const double R = TarnShoreRadius(A) + U;
				const double X = FMath::Cos(A) * R, Z = FMath::Sin(A) * R;
				Ground.Add(FVector(X, TarnHeight(X, Z, TarnSeed), Z));
			}
		}
		for (int32 I = 0; I < Segs; ++I)
		{
			for (int32 K = 0; K + 1 < N; ++K)
			{
				const int32 A = I * N + K, B = A + N;
				Ground.Tri(A, A + 1, B, FVector(0, 1, 0));
				Ground.Tri(B, A + 1, B + 1, FVector(0, 1, 0));
			}
		}
		// add_tarn_pines: spruce coves, open gullies left clear for the golden-hour sightlines.
		FRandomStream Woods(2028);
		int32 Planted = 0;
		while (Planted < 280)
		{
			const double A = Woods.FRand() * 2.0 * UE_DOUBLE_PI;
			const double U = 6.0 + FMath::Pow(Woods.FRand(), 1.5) * 68.0;
			const double R = TarnShoreRadius(A) + U;
			const double X = FMath::Cos(A) * R, Z = FMath::Sin(A) * R;
			if (Fbm(X * .55, Z * .55, .011, 4, TarnSeed) < -.15) continue;
			const double H = Woods.FRandRange(7.0, 15.0) * (U < 12.0 ? .75 : 1.0);
			const double W = H * Woods.FRandRange(.28, .38);
			const float Tone = Woods.FRandRange(.75, 1.0);
			Pine(Pines, TreeAt(FVector(X, TarnHeight(X, Z, TarnSeed) - .3, Z), Woods.FRand() * 2.0 * UE_DOUBLE_PI, W, H), FLinearColor(Tone, Tone, Tone));
			++Planted;
		}
		// Shoreline granite talus round the basin's edge.
		FRandomStream Talus(2027);
		for (int32 K = 0; K < 56; ++K)
		{
			const double A = Talus.FRand() * 2.0 * UE_DOUBLE_PI;
			const double R = TarnShoreRadius(A) + Talus.FRandRange(-1.5, 11.0);
			const double X = FMath::Cos(A) * R, Z = FMath::Sin(A) * R;
			const double S = Talus.FRandRange(.35, 1.45);
			const double Yaw = Talus.FRand() * 2.0 * UE_DOUBLE_PI;
			Boulder(Rocks, FVector::OneVector, 151, 20, FVector(X, TarnHeight(X, Z, TarnSeed) - S * .25, Z), Yaw, FVector(S * Talus.FRandRange(1.0, 1.55), S * .75, S));
		}
		// add_alpine_ridges: a 360-degree crestline of spires and passes, alpenglow on the sunward faces.
		FMeshBuild Ridges;
		const FLinearColor Foot = Lin(TEXT("1f2a3e")), Mid = Lin(TEXT("364258")), Glow = Lin(TEXT("f7c392")), Shadow = Lin(TEXT("5e7498"));
		constexpr int32 RidgeSegs = 160;
		constexpr double Inner = 88.0, ShoulderR = 106.0, Crest = 128.0, Outer = 160.0;
		for (int32 I = 0; I <= RidgeSegs; ++I)
		{
			const double A = 2.0 * UE_DOUBLE_PI * I / RidgeSegs;
			const double Ca = FMath::Cos(A), Sa = FMath::Sin(A);
			const double Ridge = 28.0 + 18.0 * FMath::Pow(FMath::Abs(FMath::Sin(A * 3.0 + .4)), .85) + 14.0 * FMath::Abs(FMath::Cos(A * 5.0 - 1.1)) + 9.0 * FMath::Abs(FMath::Sin(A * 9.0 + .7)) + 5.5 * FMath::Sin(A * 15.0 + 2.3);
			const double Shoulder = Ridge * (.46 + .12 * FMath::Sin(A * 11.0 + 1.4));
			const double SunFace = FMath::Clamp(.5 + .5 * FMath::Cos(A + .85), 0.0, 1.0);
			const FLinearColor Peak = SrgbLerp(Shadow, Glow, FMath::Pow(SunFace, 1.25));
			Ridges.Add(FVector(Ca * Inner, 4.0, Sa * Inner), Foot);
			Ridges.Add(FVector(Ca * ShoulderR, Shoulder, Sa * ShoulderR), SrgbLerp(Mid, Peak, .42));
			Ridges.Add(FVector(Ca * Crest, Ridge, Sa * Crest), Peak);
			Ridges.Add(FVector(Ca * Outer, 2.0, Sa * Outer), Foot);
		}
		for (int32 I = 0; I < RidgeSegs; ++I)
		{
			const int32 A = I * 4, B = A + 4;
			const FVector In = -FVector(FMath::Cos(2.0 * UE_DOUBLE_PI * (I + .5) / RidgeSegs), 0, FMath::Sin(2.0 * UE_DOUBLE_PI * (I + .5) / RidgeSegs));
			for (int32 K = 0; K < 3; ++K)
			{
				Ridges.Tri(A + K, A + K + 1, B + K, In + FVector(0, .5, 0));
				Ridges.Tri(B + K, A + K + 1, B + K + 1, In + FVector(0, .5, 0));
			}
		}
		Ridges.Commit(DressMesh(Trees, false), 0, true);
	}
	else
	{
		// add_banks: both banks lofted along the river in rows, finest at the waterline.
		constexpr int32 RiverSeed = 1211;
		const double Rows[] = {-4.0, -2.0, -1.0, -.4, 0.0, .5, 1.0, 1.8, 2.8, 4.0, 5.5, 7.5, 10.0, 13.0, 17.0, 22.0, 28.0, 36.0, 46.0, 58.0, 72.0, 90.0, 115.0};
		const int32 N = UE_ARRAY_COUNT(Rows);
		for (const double Side : {-1.0, 1.0})
		{
			const int32 Base = Ground.V.Num();
			int32 Columns = 0;
			for (double X = -330.0; X <= 330.0; X += 3.0)
			{
				for (const double U : Rows)
				{
					const double Z = RiverCentre(X) + Side * (RiverHalf(X) + U);
					Ground.Add(FVector(X, BankHeight(X, Z, RiverSeed), Z));
				}
				++Columns;
			}
			for (int32 I = 0; I + 1 < Columns; ++I)
			{
				for (int32 K = 0; K + 1 < N; ++K)
				{
					const int32 A = Base + I * N + K, B = A + N;
					Ground.Tri(A, B, A + 1, FVector(0, 1, 0));
					Ground.Tri(B, B + 1, A + 1, FVector(0, 1, 0));
				}
			}
		}
		// add_river_pines: woods on both banks, open ground here and there.
		FRandomStream Woods(1213);
		int32 Planted = 0;
		while (Planted < 520)
		{
			const double X = Woods.FRandRange(-320.0, 320.0);
			const double Side = Woods.FRand() < .5 ? -1.0 : 1.0;
			const double U = 5.0 + FMath::Pow(Woods.FRand(), 1.6) * 100.0;
			const double Z = RiverCentre(X) + Side * (RiverHalf(X) + U);
			if (Fbm(X * .6, Z * .6, .012, 4, RiverSeed) < -.25) continue;
			const double H = Woods.FRandRange(8.0, 18.0) * (U < 9.0 ? .7 : 1.0);
			const double W = H * Woods.FRandRange(.30, .40);
			const float Tone = Woods.FRandRange(.8, 1.05);
			Pine(Pines, TreeAt(FVector(X, BankHeight(X, Z, RiverSeed) - .3, Z), Woods.FRand() * 2.0 * UE_DOUBLE_PI, W, H), FLinearColor(Tone, Tone, Tone));
			++Planted;
		}
		// Smaller stones along both shores, half in the snow.
		FRandomStream Shore(1212);
		for (int32 K = 0; K < 46; ++K)
		{
			const double X = Shore.FRandRange(-160.0, 160.0);
			const double Side = K % 2 ? -1.0 : 1.0;
			const double Z = RiverCentre(X) + Side * (RiverHalf(X) + Shore.FRandRange(-1.0, 9.0));
			const double S = Shore.FRandRange(.25, 1.1);
			const double Yaw = Shore.FRand() * 2.0 * UE_DOUBLE_PI;
			Boulder(Rocks, FVector::OneVector, 91, 20, FVector(X, BankHeight(X, Z, RiverSeed) - S * .25, Z), Yaw, FVector(S * Shore.FRandRange(1.0, 1.5), S * .7, S));
		}
	}
	Ground.Commit(DressMesh(Snow), 0, false);
	Pines.Commit(DressMesh(Trees), 0, true);

	// The stones standing up through the ice, each on its ellipsoid (the ice mirrors them as it mirrors the boards).
	for (int32 I = 0; I < Centres.Num(); ++I)
	{
		Boulder(Rocks, Radii[I], bTarn ? 131 + I * 17 : 77 + I, 48, Centres[I], bTarn ? .45 + I * 1.35 : .7 + I);
	}
	Rocks.Commit(DressMesh(Rock), 0, false);
	UE_LOG(LogIceRun, Log, TEXT("Natural ice: %s, %d stones, bed %.1f m down."), bTarn ? TEXT("the tarn") : TEXT("the river"), Centres.Num(), Depth);
}

void AIceRink::UpdateBubbleRings()
{
	if (!SheetMaterial) return;
	int32 Count = 0, Active = -1;
	for (int32 I = 0; bNaturalIce && I < LessonTargets.Num() && Count < MaxRings; ++I)
	{
		const FIceTarget& T = LessonTargets[I];
		if (T.Kind != TEXT("bubble")) continue;
		// SimSpace.point(x, y): Godot's (x, z) on the ice, and the ring's radius.
		SheetMaterial->SetVectorParameterValue(FName(*FString::Printf(TEXT("Ring%d"), Count)), FLinearColor(T.X, IceSimSpace::RinkCentreY - T.Y, T.R, 0.f));
		if (I == LessonNext) Active = Count;
		++Count;
	}
	SheetMaterial->SetScalarParameterValue(TEXT("RingCount"), float(Count));
	SheetMaterial->SetScalarParameterValue(TEXT("RingNext"), float(Active));
}
