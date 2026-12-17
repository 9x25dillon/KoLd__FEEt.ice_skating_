// Special outdoor and thematic venues for the Unreal 5.8 client (presentation only; sim/ untouched):
//   1. Water Treatment Works ("water-treatment", treatment_works.gd parity)
//   2. The Silicon Bus ("silicon-bus", arena.gd add_circuit_board / bezel / skyline parity)
//   3. The Glacier Fjord ("glacier-fjord", Arctic tidewater calving glacier wall, fjord cliffs & blue icebergs)
//   4. Alaskan Aurora Borealis Night Lake ("aurora-lake", shimmering 3D emerald/teal/violet aurora curtains,
//      Alaskan snow-capped peaks, boreal black-spruce shoreline, stars, and night-lake aurora glow)
//   5. The Obsidian Caldera ("obsidian-caldera", hexagonal basalt organ-pipe cliffs, snow-dusted volcanic
//      crater rim peaks, glowing magma fissures, and three hexagonal basalt spires on mirror-black ice)
//   6. The Big Top Circus ("big-top-circus", crimson-and-cream striped circus tent canopy, gilded
//      king-poles, stepped wooden bleachers, carnival bunting bulbs, and three ring pedestals/hoops)
//   7. AI on Ice Special ("ai-on-ice", prime-time neural broadcast stage, 24 GPU server monoliths,
//      overhead 3D attention lattice canopy, and three glowing tensor beacons)

#include "IceRink.h"
#include "IceRun.h"
#include "IceSimSpace.h"
#include "ProceduralMeshComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Components/PointLightComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "Materials/MaterialInterface.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Math/RandomStream.h"
#include "Dom/JsonObject.h"
#include "Dom/JsonValue.h"

namespace IceSpecial
{
	constexpr double Cm = IceSimSpace::CmPerM;
	constexpr float SkyNits = 600.f;

	FLinearColor HexColor(const TCHAR* Code)
	{
		return FLinearColor::FromSRGBColor(FColor::FromHex(Code));
	}

	/** Godot's frame (X right, Y up, Z south, in metres) -> Unreal world (X, Y, Z, in cm). */
	FVector G(double X, double YUp, double ZSouth)
	{
		return FVector(X, ZSouth, YUp) * Cm;
	}

	/** Sim coordinates (x, y, height) -> Godot frame (x, height, 18 - y) -> Unreal world cm. */
	FVector W(double SimX, double SimY, double HeightM = 0.0)
	{
		return G(SimX, HeightM, IceSimSpace::RinkCentreY - SimY);
	}

	/** Godot box size (sx, sy_up, sz) in metres -> Unreal Dress() size (sx, sz, sy_up) in cm. */
	FVector GSize(double SX, double SYUp, double SZ)
	{
		return FVector(SX, SZ, SYUp) * Cm;
	}

	FRotator GodotSunRot(double PitchXDeg, double YawYDeg)
	{
		const FQuat Q = FQuat(FVector::UpVector, FMath::DegreesToRadians(-YawYDeg))
			* FQuat(FVector::RightVector, FMath::DegreesToRadians(-PitchXDeg));
		return Q.GetAxisY().Rotation();
	}

	struct FProcBuild
	{
		TArray<FVector> V;
		TArray<int32> T;
		TArray<FVector> N;
		TArray<FLinearColor> C;

		int32 Add(const FVector& GodotPosM, const FLinearColor& Col = FLinearColor::White)
		{
			const int32 Idx = V.Num();
			V.Add(G(GodotPosM.X, GodotPosM.Y, GodotPosM.Z));
			N.Add(FVector::ZeroVector);
			C.Add(Col);
			return Idx;
		}

		void Tri(int32 A, int32 B, int32 D, const FVector& OutwardGodot)
		{
			const FVector Out = FVector(OutwardGodot.X, OutwardGodot.Z, OutwardGodot.Y);
			const FVector Face = FVector::CrossProduct(V[B] - V[A], V[D] - V[A]);
			if (FVector::DotProduct(Face, Out) <= 0.0)
			{
				T.Append({A, B, D});
				const FVector Unit = -Face.GetSafeNormal();
				N[A] += Unit; N[B] += Unit; N[D] += Unit;
			}
			else
			{
				T.Append({A, D, B});
				const FVector Unit = Face.GetSafeNormal();
				N[A] += Unit; N[B] += Unit; N[D] += Unit;
			}
		}

		void Commit(UProceduralMeshComponent* Mesh, int32 Section = 0, bool bUpdate = false)
		{
			if (!Mesh || V.Num() == 0) return;
			for (FVector& Normal : N) Normal = Normal.GetSafeNormal();
			if (bUpdate && Section < Mesh->GetNumSections())
			{
				Mesh->UpdateMeshSection_LinearColor(Section, V, N, {}, C, {}, false);
			}
			else
			{
				Mesh->CreateMeshSection_LinearColor(Section, V, T, N, {}, C, {}, false);
			}
		}
	};

	void BuildSkyDome(FProcBuild& M, const FLinearColor& Zenith, const FLinearColor& Horizon, const FLinearColor& Below)
	{
		const double Elevations[] = {-18, -6, -1, 0, 1.5, 4, 8, 14, 22, 32, 45, 60, 75, 89.5};
		constexpr int32 Segs = 56;
		constexpr double Radius = 2900.0;
		const int32 Rings = UE_ARRAY_COUNT(Elevations);
		for (int32 R = 0; R < Rings; ++R)
		{
			const double E = FMath::DegreesToRadians(Elevations[R]);
			const FLinearColor RingCol = E >= 0.0
				? FMath::Lerp(Horizon, Zenith, float(FMath::Pow(FMath::Sin(E), .65)))
				: FMath::Lerp(Horizon, Below, float(FMath::Clamp(-E / .32, 0.0, 1.0)));
			for (int32 S = 0; S <= Segs; ++S)
			{
				const double A = UE_DOUBLE_TWO_PI * double(S) / double(Segs);
				M.Add(FVector(FMath::Cos(E) * FMath::Cos(A), FMath::Sin(E), FMath::Cos(E) * FMath::Sin(A)) * Radius, RingCol);
			}
		}
		for (int32 R = 0; R + 1 < Rings; ++R)
		{
			for (int32 S = 0; S < Segs; ++S)
			{
				const int32 A = R * (Segs + 1) + S, B = A + Segs + 1;
				const FVector In(-FMath::Cos(UE_DOUBLE_TWO_PI * (S + .5) / Segs), 0, -FMath::Sin(UE_DOUBLE_TWO_PI * (S + .5) / Segs));
				M.Tri(A, B, A + 1, In);
				M.Tri(B, B + 1, A + 1, In);
			}
		}
	}

	/** Rounded-square outline offset outward by OffsetM metres in sim space. */
	TArray<FVector2D> RoundedOutline(double OffsetM, int32 ArcSteps = 8)
	{
		constexpr double MinX = -28.0, MaxX = 28.0, MinY = -10.0, MaxY = 46.0, Corner = 9.0;
		const double R = Corner + OffsetM;
		const FVector2D Centres[4] = {
			{MaxX - Corner, MaxY - Corner},
			{MinX + Corner, MaxY - Corner},
			{MinX + Corner, MinY + Corner},
			{MaxX - Corner, MinY + Corner},
		};
		TArray<FVector2D> Out;
		for (int32 K = 0; K < 4; ++K)
		{
			for (int32 I = 0; I <= ArcSteps; ++I)
			{
				const double Ang = (double(K) + double(I) / double(ArcSteps)) * UE_DOUBLE_PI * .5;
				Out.Add(Centres[K] + FVector2D(FMath::Cos(Ang), FMath::Sin(Ang)) * R);
			}
		}
		return Out;
	}
}

void AIceRink::BuildAuroraCurtains(double Phase)
{
	if (!AuroraCurtainMesh) return;
	using namespace IceSpecial;
	struct FRibbonDef
	{
		double BaseZ;
		double BaseY;
		double Height;
		double Freq;
		double Offset;
		FLinearColor BottomCol;
		FLinearColor TopCol;
	};
	const FRibbonDef Ribbons[3] = {
		{-145.0, 58.0, 54.0, .017, 0.0, HexColor(TEXT("3df5c4")), HexColor(TEXT("186e8c"))},
		{-95.0,  68.0, 62.0, .021, 1.9, HexColor(TEXT("4affd6")), HexColor(TEXT("8a7cff"))},
		{-195.0, 52.0, 48.0, .014, 3.7, HexColor(TEXT("38d8ff")), HexColor(TEXT("b06cff"))},
	};
	constexpr int32 Cols = 56;
	for (int32 R = 0; R < 3; ++R)
	{
		const FRibbonDef& Def = Ribbons[R];
		FProcBuild M;
		for (int32 I = 0; I <= Cols; ++I)
		{
			const double U = double(I) / double(Cols);
			const double X = FMath::Lerp(-290.0, 290.0, U);
			const double Arch = FMath::Cos((U - .5) * 2.2) * 26.0;
			const double WaveZ = FMath::Sin(X * Def.Freq + Phase * .65 + Def.Offset) * 18.0
				+ FMath::Cos(X * Def.Freq * 2.3 - Phase * .42) * 8.5;
			const double WaveY = FMath::Sin(X * .019 + Phase * .48 + Def.Offset) * 6.5;
			const double EdgeFade = FMath::Sin(U * UE_DOUBLE_PI);
			const float Shimmer = float((.58 + .42 * FMath::Sin(X * .045 + Phase * 1.35 + Def.Offset)) * EdgeFade);
			const double Z0 = Def.BaseZ + Arch + WaveZ;
			const double Y0 = Def.BaseY + WaveY;
			M.Add(FVector(X, Y0, Z0), Def.BottomCol * (Shimmer * 1.15f));
			M.Add(FVector(X, Y0 + Def.Height * .45, Z0 + WaveZ * .18), FMath::Lerp(Def.BottomCol, Def.TopCol, .5f) * (Shimmer * .85f));
			M.Add(FVector(X, Y0 + Def.Height, Z0 + WaveZ * .34), Def.TopCol * (Shimmer * .18f));
		}
		for (int32 I = 0; I < Cols; ++I)
		{
			const int32 A = I * 3, B = A + 3;
			for (int32 K = 0; K < 2; ++K)
			{
				// Double-sided curtain triangles so the northern lights glow from every camera angle.
				M.Tri(A + K, B + K, A + K + 1, FVector(0, 0, 1));
				M.Tri(B + K, B + K + 1, A + K + 1, FVector(0, 0, 1));
				M.Tri(A + K, B + K, A + K + 1, FVector(0, 0, -1));
				M.Tri(B + K, B + K + 1, A + K + 1, FVector(0, 0, -1));
			}
		}
		M.Commit(AuroraCurtainMesh, R, AuroraCurtainMesh->GetNumSections() > R);
	}
}

void AIceRink::UpdateSpecialVenue(double Elapsed, double ChargeNorm, bool bOverload)
{
	if (bCircuitActive)
	{
		const float Clamped = FMath::Clamp(float(ChargeNorm), 0.f, 1.f);
		const float Pulse = bOverload ? (1.35f + .45f * FMath::Sin(float(Elapsed) * 9.5f)) : (0.55f + Clamped * .85f);
		const float Policy = float(FMath::Clamp(FlashPolicy, .15, 1.0));
		if (CircuitCyanMat)
		{
			CircuitCyanMat->SetScalarParameterValue(TEXT("Emissive"), (bOverload ? 1450.f : 620.f) * Pulse * Policy);
		}
		if (CircuitGoldMat)
		{
			CircuitGoldMat->SetScalarParameterValue(TEXT("Emissive"), (bOverload ? 680.f : 120.f) * Pulse * Policy);
		}
	}
	if (bAuroraActive && AuroraCurtainMesh)
	{
		const double EffectiveTime = FlashPolicy < .1 ? 0.0 : Elapsed;
		BuildAuroraCurtains(EffectiveTime);
	}
}

void AIceRink::SetSpecialVenue(const TSharedPtr<FJsonObject>& Venue, const TSharedPtr<FJsonObject>& Light)
{
	using namespace IceSpecial;
	bool bWorks = false, bCircuit = false, bFjord = false, bAurora = false, bCaldera = false, bCircus = false, bAiSpecial = false;
	if (Venue.IsValid())
	{
		Venue->TryGetBoolField(TEXT("works"), bWorks);
		Venue->TryGetBoolField(TEXT("circuit"), bCircuit);
		Venue->TryGetBoolField(TEXT("fjord"), bFjord);
		Venue->TryGetBoolField(TEXT("aurora"), bAurora);
		Venue->TryGetBoolField(TEXT("caldera"), bCaldera);
		Venue->TryGetBoolField(TEXT("circus"), bCircus);
		Venue->TryGetBoolField(TEXT("aiSpecial"), bAiSpecial);
	}
	bSpecialVenue = bWorks || bCircuit || bFjord || bAurora || bCaldera || bCircus || bAiSpecial;
	bAuroraActive = bAurora;
	bCircuitActive = bCircuit;
	CircuitCyanMat = nullptr;
	CircuitGoldMat = nullptr;
	AuroraCurtainMesh = nullptr;

	if (RinkGlass)
	{
		RinkGlass->SetVisibility(!bNaturalIce && !bSpecialVenue);
	}
	if (!bSpecialVenue)
	{
		return;
	}

	// Prevent ApplyVenue's generic outdoor string-lights & pine ring from intruding onto special venues.
	bNaturalIce = true;
	Boards->SetVisibility(false);
	if (FloorSlab)
	{
		FloorSlab->SetVisibility(false);
	}

	UStaticMesh* CylMesh = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cylinder.Cylinder"));
	UStaticMesh* SphMesh = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Sphere.Sphere"));
	UStaticMesh* ConeMesh = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cone.Cone"));

	auto SpawnPrim = [this](UStaticMesh* Mesh, const FVector& WorldAtCm, const FVector& Scale, UMaterialInterface* Mat, const FRotator& Rot = FRotator::ZeroRotator, bool bShadow = false) -> UStaticMeshComponent*
	{
		if (!Mesh) return nullptr;
		UStaticMeshComponent* C = NewObject<UStaticMeshComponent>(this);
		C->SetStaticMesh(Mesh);
		C->SetupAttachment(RootComponent);
		C->SetWorldLocationAndRotation(WorldAtCm, Rot);
		C->SetWorldScale3D(Scale);
		if (Mat) C->SetMaterial(0, Mat);
		C->SetCastShadow(bShadow);
		C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		C->RegisterComponent();
		Dressing.Add(C);
		return C;
	};
	auto AddCyl = [&](double RadiusM, double HeightM, const FVector& WorldAtCm, UMaterialInterface* Mat, const FRotator& Rot = FRotator::ZeroRotator)
	{
		return SpawnPrim(CylMesh, WorldAtCm, FVector(RadiusM * 2.0, RadiusM * 2.0, HeightM), Mat, Rot, false);
	};
	auto AddSph = [&](double RadiusM, const FVector& WorldAtCm, UMaterialInterface* Mat, const FVector& NonUniform = FVector::OneVector)
	{
		return SpawnPrim(SphMesh, WorldAtCm, FVector(RadiusM * 2.0) * NonUniform, Mat, FRotator::ZeroRotator, false);
	};
	auto AddPoint = [this](const FVector& WorldAtCm, const FLinearColor& Col, float Candelas, float RadiusCm)
	{
		UPointLightComponent* L = NewObject<UPointLightComponent>(this);
		L->SetupAttachment(RootComponent);
		L->SetWorldLocation(WorldAtCm);
		L->SetIntensityUnits(ELightUnits::Candelas);
		L->SetIntensity(Candelas);
		L->SetLightColor(Col);
		L->SetAttenuationRadius(RadiusCm);
		L->SetCastShadows(false);
		L->SetMobility(EComponentMobility::Movable);
		L->RegisterComponent();
		Dressing.Add(L);
		return L;
	};

	const TArray<TSharedPtr<FJsonValue>>* Stones = nullptr;
	const bool bHasStones = Venue->TryGetArrayField(TEXT("stones"), Stones) && Stones != nullptr;

	// ── 1. WATER TREATMENT WORKS (treatment_works.gd parity) ────────────────────
	if (bWorks)
	{
		if (KeyLight)
		{
			KeyLight->SetWorldRotation(GodotSunRot(-17.0, -125.0));
		}
		if (SkyBase)
		{
			UMaterialInstanceDynamic* SkyMat = UMaterialInstanceDynamic::Create(SkyBase, this);
			SkyMat->SetScalarParameterValue(TEXT("Glow"), SkyNits * .36f);
			FProcBuild SkyDome;
			BuildSkyDome(SkyDome, HexColor(TEXT("14202b")), HexColor(TEXT("3a4e5c")), HexColor(TEXT("18222a")));
			SkyDome.Commit(DressMesh(SkyMat, false));
		}

		UMaterialInstanceDynamic* Tarmac = Surface(HexColor(TEXT("5f6869")), .96f, 0.f);
		UMaterialInstanceDynamic* Concrete = Surface(HexColor(TEXT("7d8785")), .92f, 0.f);
		UMaterialInstanceDynamic* DarkConcrete = Surface(HexColor(TEXT("566061")), .95f, 0.f);
		UMaterialInstanceDynamic* Yellow = Surface(HexColor(TEXT("e0b32a")), .55f, .25f);
		UMaterialInstanceDynamic* Steel = Surface(HexColor(TEXT("56707f")), .45f, .60f);
		UMaterialInstanceDynamic* Galvanised = Surface(HexColor(TEXT("a9b4b8")), .40f, .70f);
		UMaterialInstanceDynamic* Frost = Surface(HexColor(TEXT("c7e6f5")), .12f, 0.f);
		UMaterialInstanceDynamic* Lamp = Surface(HexColor(TEXT("ffbd6a")), .35f, 0.f, 1800.f);
		UMaterialInstanceDynamic* WinGlow = Surface(HexColor(TEXT("ffd58a")), .45f, 0.f, 950.f);
		UMaterialInstanceDynamic* BuoyMat = Surface(HexColor(TEXT("d23a2a")), .60f, 0.f);
		UMaterialInstanceDynamic* BeaconAmber = Surface(HexColor(TEXT("ffa52e")), .30f, 0.f, 2200.f);
		UMaterialInstanceDynamic* BeaconRed = Surface(HexColor(TEXT("ff3b2f")), .30f, 0.f, 2400.f);

		constexpr double MinX = -28.0, MaxX = 28.0, MinY = -10.0, MaxY = 46.0;
		constexpr double WallCentre = .5, WallOuter = 1.0, WallTop = 1.2;
		auto Slab = [&](double X0, double X1, double Y0, double Y1, double Top, double Thick, UMaterialInterface* Mat)
		{
			Dress(GSize(X1 - X0, Thick, Y1 - Y0), W((X0 + X1) * .5, (Y0 + Y1) * .5, Top - Thick * .5), 0.0, Mat);
		};
		const double Lo = MinY - WallOuter, Hi = MaxY + WallOuter;
		Slab(-320, 320, Hi, 300, WallTop, 3.0, Tarmac);
		Slab(-320, 320, -260, Lo, WallTop, 3.0, Tarmac);
		Slab(-320, -110, Lo, Hi, WallTop, 3.0, Tarmac);
		Slab(-54, MinX - WallOuter, Lo, Hi, WallTop, 3.0, Tarmac);
		Slab(MaxX + WallOuter, 54, Lo, Hi, WallTop, 3.0, Tarmac);
		Slab(110, 320, Lo, Hi, WallTop, 3.0, Tarmac);
		Slab(-110, -54, Lo, Hi, 0.0, .3, Surface(HexColor(TEXT("8fb3bd")), .14f, 0.f));
		Slab(54, 110, Lo, Hi, 0.0, .3, Surface(HexColor(TEXT("17303a")), .06f, .1f));

		const TArray<FVector2D> Pts = RoundedOutline(WallCentre, 8);
		auto SegBox = [&](const FVector2D& P0, const FVector2D& P1, double Y0, double Y1, double Thick, UMaterialInterface* Mat)
		{
			const FVector S = W(P0.X, P0.Y), E = W(P1.X, P1.Y);
			const FVector D = (E - S) / Cm;
			const double Yaw = FMath::RadiansToDegrees(FMath::Atan2(D.Y, D.X));
			Dress(GSize(D.Size() + .02, Y1 - Y0, Thick), FVector((S.X + E.X) * .5, (S.Y + E.Y) * .5, (Y0 + Y1) * .5 * Cm), Yaw, Mat);
		};
		for (int32 I = 0; I < Pts.Num(); ++I)
		{
			const FVector2D& P0 = Pts[I];
			const FVector2D& P1 = Pts[(I + 1) % Pts.Num()];
			SegBox(P0, P1, -.1, WallTop, WallOuter - WallCentre + .5, Concrete);
			SegBox(P0, P1, WallTop, WallTop + .035, .32, Yellow);
			SegBox(P0, P1, WallTop + .95, WallTop + 1.01, .06, Yellow);
			SegBox(P0, P1, WallTop + .50, WallTop + .56, .06, Yellow);
			const int32 NPosts = FMath::Max(1, FMath::CeilToInt32(FVector2D::Distance(P0, P1) / 3.0));
			for (int32 J = 0; J < NPosts; ++J)
			{
				const FVector2D Q = FMath::Lerp(P0, P1, double(J) / double(NPosts));
				Dress(GSize(.08, 1.0, .08), W(Q.X, Q.Y, WallTop + .5), 0.0, Yellow);
			}
		}
		for (int32 K = 0; K < 6; ++K)
		{
			const double X = -22.0 + double(K % 3) * 22.0;
			const bool bNorth = K < 3;
			AddCyl(.36, .12, W(X, bNorth ? MaxY + .42 : MinY - .42, WallTop + .55), BuoyMat, FRotator(90, 0, 0));
		}
		Words(TEXT("AERATION BASIN 3     MAX DEPTH 4.2 m"), W(0, MaxY - .05, .62), 90.0, 42.f, HexColor(TEXT("f2e8c8")));
		Words(TEXT("AERATION BASIN 3     MAX DEPTH 4.2 m"), W(0, MinY + .05, .62), -90.0, 42.f, HexColor(TEXT("f2e8c8")));

		double CatwalkTop = 5.6;
		if (bHasStones)
		{
			for (const TSharedPtr<FJsonValue>& Val : *Stones)
			{
				const TSharedPtr<FJsonObject> S = Val->AsObject();
				if (!S.IsValid()) continue;
				const double SX = S->GetNumberField(TEXT("x")), SY = S->GetNumberField(TEXT("y"));
				const double R = S->GetNumberField(TEXT("r")), H = S->GetNumberField(TEXT("height"));
				FString Kind = TEXT("pier");
				S->TryGetStringField(TEXT("kind"), Kind);
				if (Kind == TEXT("pier"))
				{
					CatwalkTop = H + .4;
					AddCyl(R, H, W(SX, SY, H * .5), Concrete);
					AddCyl(R + .28, .30, W(SX, SY, .15), Frost);
					AddCyl(R + .02, .30, W(SX, SY, 1.4), Yellow);
					Dress(GSize(R * 2.0 + .9, .4, 1.9), W(SX, SY, H + .2), 0.0, DarkConcrete, true);
				}
				else if (Kind == TEXT("mixer"))
				{
					const double BodyH = H - .8;
					AddCyl(R, BodyH, W(SX, SY, BodyH * .5), Concrete);
					AddCyl(R + .30, .28, W(SX, SY, .14), Frost);
					AddCyl(R + .02, .32, W(SX, SY, .95), Yellow);
					AddCyl(R * .68, .55, W(SX, SY, BodyH + .275), Steel);
					Dress(GSize(R * .95, .22, R * .60), W(SX, SY, H - .11), 0.0, Steel, true);
					AddSph(.14, W(SX, SY, H + .14), BeaconAmber);
					for (int32 K = 0; K < 6; ++K)
					{
						Dress(GSize(.5, .04, .05), W(SX + R * .97, SY, .5 + double(K) * .38), 0.0, Galvanised);
					}
				}
				else
				{
					// Frozen mid-spray aerator crown & 16 thrown ice spikes.
					SpawnPrim(ConeMesh, W(SX, SY, H * .5), FVector(R * 2.0, R * 2.0, H), Frost);
					AddCyl(R + .28, .20, W(SX, SY, .10), Frost);
					AddCyl(.20, .50, W(SX, SY, H + .12), Steel);
					for (int32 K = 0; K < 16; ++K)
					{
						const double Ang = UE_DOUBLE_TWO_PI * double(K) / 16.0;
						const double Tilt = 26.0 + 7.0 * double(K % 3);
						const FRotator Rot(Tilt, FMath::RadiansToDegrees(Ang), 0.0);
						SpawnPrim(ConeMesh, W(SX + FMath::Cos(Ang) * R * .55, SY - FMath::Sin(Ang) * R * .55, H * .62 + .15 * double(K % 2)), FVector(.16, .16, .95), Frost, Rot);
					}
				}
			}
		}

		// Overhead service catwalk across the two piers.
		constexpr double Span = 33.0;
		Dress(GSize(Span * 2.0, .12, 1.5), W(0, 18.0, CatwalkTop + .06), 0.0, Galvanised, true);
		for (const double Side : {-1.0, 1.0})
		{
			Dress(GSize(3.0, CatwalkTop - WallTop, 3.0), W(Span * Side, 18.0, (CatwalkTop + WallTop) * .5), 0.0, Concrete, true);
			Dress(GSize(Span * 2.0, .06, .06), W(0, 18.0 + Side * .72, CatwalkTop + 1.05), 0.0, Yellow);
			Dress(GSize(Span * 2.0, .06, .06), W(0, 18.0 + Side * .72, CatwalkTop + .55), 0.0, Yellow);
			Dress(GSize(Span * 2.0, .34, .18), W(0, 18.0 + Side * .60, CatwalkTop - .20), 0.0, Steel);
			for (double X = -Span; X <= Span + .01; X += 2.75)
			{
				Dress(GSize(.07, 1.1, .07), W(X, 18.0 + Side * .72, CatwalkTop + .55), 0.0, Yellow);
			}
		}

		// Four 15 m sodium floodlight masts & real warm sodium pools.
		const FVector2D Masts[4] = {{-37, 5}, {37, 5}, {-37, 31}, {37, 31}};
		for (const FVector2D& M : Masts)
		{
			AddCyl(.18, 15.0, W(M.X, M.Y, WallTop + 7.5), Galvanised);
			Dress(GSize(2.4, .7, .5), W(M.X, M.Y, WallTop + 15.2), M.X > 0 ? 90.0 : -90.0, Lamp);
			AddPoint(W(M.X * .88, M.Y, WallTop + 14.5), HexColor(TEXT("ffb866")), 28000.f, 5800.f);
		}

		// Surrounding plant: clarifier tanks, digester eggs, pipe rack, control building, silos, smokestack.
		UMaterialInstanceDynamic* TankMat = Surface(HexColor(TEXT("6c7778")), .85f, .1f);
		UMaterialInstanceDynamic* TankWater = Surface(HexColor(TEXT("23343a")), .10f, .2f);
		AddCyl(22.0, 3.2, W(-66, 96, WallTop + 1.6), TankMat);
		AddCyl(20.8, .10, W(-66, 96, WallTop + 3.2), TankWater);
		Dress(GSize(44.0, .5, 1.2), W(-66, 96, WallTop + 3.7), 22.0, Yellow);
		AddCyl(17.0, 3.2, W(46, 102, WallTop + 1.6), TankMat);
		AddCyl(15.8, .10, W(46, 102, WallTop + 3.2), TankWater);
		Dress(GSize(34.0, .5, 1.2), W(46, 102, WallTop + 3.7), 22.0, Yellow);

		UMaterialInstanceDynamic* EggMat = Surface(HexColor(TEXT("9aa9ab")), .50f, .35f);
		for (const FVector2D& E : {FVector2D(-8, 130), FVector2D(20, 138)})
		{
			AddSph(1.0, W(E.X, E.Y, WallTop + 14.0), EggMat, FVector(10.0, 10.0, 15.0));
			AddCyl(4.5, 2.0, W(E.X, E.Y, WallTop + 1.0), DarkConcrete);
		}
		const TCHAR* PipeHex[3] = {TEXT("2f78b8"), TEXT("3f9a5d"), TEXT("d5aa2a")};
		for (int32 I = 0; I < 3; ++I)
		{
			Dress(GSize(220.0, .55, .55), W(0, 64.0 + I * .25, WallTop + 2.3 + I * .62), 0.0, Surface(HexColor(PipeHex[I]), .5f, .3f));
		}
		for (int32 K = 0; K < 28; ++K)
		{
			Dress(GSize(.35, 3.0, .9), W(-108.0 + K * 8.0, 64.4, WallTop + 1.5), 0.0, DarkConcrete);
		}
		constexpr double Front = -41.0;
		Dress(GSize(34.0, 9.0, 14.0), W(0, Front - 7.0, WallTop + 4.5), 0.0, Concrete);
		Dress(GSize(35.0, .6, 15.0), W(0, Front - 7.0, WallTop + 9.2), 0.0, DarkConcrete);
		for (int32 Row = 0; Row < 2; ++Row)
		{
			for (int32 Col = 0; Col < 11; ++Col)
			{
				Dress(GSize(1.7, 1.2, .1), W(-15.0 + Col * 3.0, Front - .06, WallTop + 2.6 + Row * 2.9), 0.0, WinGlow);
			}
		}
		Words(TEXT("WATER RECLAMATION WORKS"), W(0, Front + .05, WallTop + 8.0), -90.0, 88.f, HexColor(TEXT("e9f2f6")));
		for (int32 K = 0; K < 3; ++K)
		{
			const double SX = 60.0 + K * 8.0;
			AddCyl(3.2, 14.0, W(SX, -30, WallTop + 7.0), Galvanised);
			AddSph(.24, W(SX, -30, WallTop + 14.3), BeaconRed);
		}
		const TCHAR* StackBands[4] = {TEXT("d8dcdd"), TEXT("c9372c"), TEXT("d8dcdd"), TEXT("c9372c")};
		for (int32 K = 0; K < 4; ++K)
		{
			AddCyl(1.65 - .12 * K, 8.0, W(-70, -35, WallTop + 4.0 + 8.0 * K), Surface(HexColor(StackBands[K]), .8f, 0.f));
		}
		AddSph(.32, W(-70, -35, WallTop + 32.6), BeaconRed);
		return;
	}

	// ── 2. THE SILICON BUS (arena.gd add_circuit_board / bezel / skyline) ────────
	if (bCircuit)
	{
		if (KeyLight)
		{
			KeyLight->SetWorldRotation(GodotSunRot(-48.0, -24.0));
		}
		if (SkyBase)
		{
			UMaterialInstanceDynamic* SkyMat = UMaterialInstanceDynamic::Create(SkyBase, this);
			SkyMat->SetScalarParameterValue(TEXT("Glow"), SkyNits * .22f);
			FProcBuild SkyDome;
			BuildSkyDome(SkyDome, HexColor(TEXT("03080b")), HexColor(TEXT("092420")), HexColor(TEXT("020706")));
			SkyDome.Commit(DressMesh(SkyMat, false));
		}

		UMaterialInstanceDynamic* Epoxy = Surface(HexColor(TEXT("262f3b")), .34f, .20f);
		UMaterialInstanceDynamic* PcbGreen = Surface(HexColor(TEXT("0b3326")), .32f, .12f);
		UMaterialInstanceDynamic* Ceramic = Surface(HexColor(TEXT("cdb082")), .48f, .06f);
		UMaterialInstanceDynamic* Silver = Surface(HexColor(TEXT("dce6f0")), .18f, .92f);
		UMaterialInstanceDynamic* Gold = Surface(HexColor(TEXT("f0c250")), .16f, .95f, 95.f);
		UMaterialInstanceDynamic* Copper = Surface(HexColor(TEXT("d97a3a")), .20f, .92f);
		UMaterialInstanceDynamic* CapSleeve = Surface(HexColor(TEXT("1b7496")), .22f, .44f);
		UMaterialInstanceDynamic* CyanLed = Surface(HexColor(TEXT("44f6ff")), .18f, .05f, 750.f);
		UMaterialInstanceDynamic* AmberLed = Surface(HexColor(TEXT("ffc64a")), .18f, .05f, 680.f);
		UMaterialInstanceDynamic* Heatsink = Surface(HexColor(TEXT("4e5f72")), .26f, .78f);
		UMaterialInstanceDynamic* ResBrown = Surface(HexColor(TEXT("66381c")), .45f, .08f);
		UMaterialInstanceDynamic* ResRed = Surface(HexColor(TEXT("c92b2b")), .42f, .08f);
		UMaterialInstanceDynamic* ResBlack = Surface(HexColor(TEXT("171b20")), .45f, .14f);
		CircuitCyanMat = CyanLed;
		CircuitGoldMat = Gold;

		// Vast FR-4 emerald solder-mask motherboard plane + glowing ENIG gold & cyan bus trace lanes.
		Dress(GSize(380.0, .30, 380.0), G(0, -.18, 0), 0.0, PcbGreen);
		for (int32 GX = -24; GX <= 24; GX += 4)
		{
			Dress(GSize(.11, .012, 56.0), G(GX, .005, 0), 0.0, GX == 0 ? CyanLed : Gold);
		}
		for (int32 GZ = -24; GZ <= 24; GZ += 4)
		{
			Dress(GSize(56.0, .012, .11), G(0, .005, GZ), 0.0, GZ == 0 ? CyanLed : Gold);
		}

		// 1. Physical on-board electronic components at Venue.stones.
		if (bHasStones)
		{
			for (int32 I = 0; I < Stones->Num(); ++I)
			{
				const TSharedPtr<FJsonObject> St = (*Stones)[I]->AsObject();
				if (!St.IsValid()) continue;
				const double SX = St->GetNumberField(TEXT("x")), SY = St->GetNumberField(TEXT("y"));
				const double R = St->GetNumberField(TEXT("r")), H = St->GetNumberField(TEXT("height"));
				const double GX = SX, GZ = IceSimSpace::RinkCentreY - SY;
				AddCyl(R * 1.06, .04, G(GX, .02, GZ), I % 2 == 0 ? CyanLed : AmberLed);
				if (I == 0)
				{
					// U1: Stepped LGA processor socket + substrate + beveled silver IHS + gold die + MLCC caps.
					const double Side = R * 1.48;
					Dress(GSize(Side * 1.10, .18, Side * 1.10), G(GX, .09, GZ), 0.0, Gold, true);
					Dress(GSize(Side * 1.02, H * .42, Side * 1.02), G(GX, .18 + H * .21, GZ), 0.0, PcbGreen, true);
					Dress(GSize(Side * .92, H * .56, Side * .92), G(GX, .18 + H * .42 + H * .28, GZ), 0.0, Epoxy, true);
					Dress(GSize(Side * .78, .12, Side * .78), G(GX, H + .18, GZ), 0.0, Silver);
					Dress(GSize(Side * .64, .08, Side * .64), G(GX, H + .27, GZ), 0.0, Silver);
					Dress(GSize(Side * .36, .04, Side * .36), G(GX, H + .32, GZ), 0.0, Gold);
					Dress(GSize(Side * .56, .02, .06), G(GX, H + .33, GZ), 0.0, CyanLed);
					Dress(GSize(.06, .02, Side * .56), G(GX, H + .33, GZ), 0.0, CyanLed);
					AddCyl(.14, .06, G(GX - Side * .36, H + .22, GZ - Side * .36), CyanLed);
					for (int32 K = 0; K < 7; ++K)
					{
						const double Off = (double(K) - 3.0) * (Side / 7.2);
						for (const double Sgn : {-1.0, 1.0})
						{
							Dress(GSize(.10, .28, .42), G(GX + Off, .14, GZ + Sgn * (Side * .52 + .14)), 0.0, Silver);
							Dress(GSize(.42, .28, .10), G(GX + Sgn * (Side * .52 + .14), .14, GZ + Off), 0.0, Silver);
						}
					}
					for (const double CX : {-1.0, 1.0})
					{
						for (const double CZ : {-1.0, 1.0})
						{
							Dress(GSize(.24, .18, .14), G(GX + CX * Side * .58, .09, GZ + CZ * Side * .58), 0.0, Ceramic);
							Dress(GSize(.07, .19, .15), G(GX + CX * Side * .58 - .11, .09, GZ + CZ * Side * .58), 0.0, Gold);
							Dress(GSize(.07, .19, .15), G(GX + CX * Side * .58 + .11, .09, GZ + CZ * Side * .58), 0.0, Gold);
						}
					}
				}
				else if (I == 1)
				{
					// C1: Brushed sapphire-teal electrolytic capacitor with crimp groove, K-vent & polarity stripe.
					AddCyl(R * 1.00, .18, G(GX, .09, GZ), Gold);
					AddCyl(R * .84, .16, G(GX, .24, GZ), Epoxy);
					AddCyl(R * .92, H * .82, G(GX, .30 + H * .41, GZ), CapSleeve);
					AddCyl(R * .86, .10, G(GX, .30 + H * .82 + .04, GZ), Silver);
					AddCyl(R * .78, .08, G(GX, .30 + H * .82 + .11, GZ), Silver);
					Dress(GSize(R * 1.18, .035, .09), G(GX, .30 + H * .82 + .155, GZ), 0.0, Epoxy);
					Dress(GSize(.09, .035, R * 1.18), G(GX, .30 + H * .82 + .155, GZ), 0.0, Epoxy);
					AddCyl(R * .94, .09, G(GX, H * .72, GZ), CyanLed);
					for (const double Sgn : {-1.0, 1.0})
					{
						Dress(GSize(.26, H * .76, .10), G(GX, .30 + H * .40, GZ + Sgn * R * .90), 0.0, Silver);
					}
				}
				else if (I == 2)
				{
					// U2: Brushed-steel crystal clock oscillator on gold ceramic substrate with CLK & LOCK LEDs.
					Dress(GSize(R * 1.82, .12, R * 1.52), G(GX, .06, GZ), 0.0, Gold);
					Dress(GSize(R * 1.66, .20, R * 1.36), G(GX, .20, GZ), 0.0, Epoxy);
					Dress(GSize(R * 1.56, H * .72, R * 1.26), G(GX, .30 + H * .36, GZ), 0.0, Silver, true);
					Dress(GSize(R * 1.38, .12, R * 1.08), G(GX, .30 + H * .72 + .06, GZ), 0.0, Silver);
					Dress(GSize(R * 1.58, .08, R * 1.28), G(GX, .30 + H * .45, GZ), 0.0, Gold);
					Dress(GSize(.32, .10, .32), G(GX - R * .32, .30 + H * .72 + .14, GZ), 0.0, CyanLed);
					Dress(GSize(.24, .10, .24), G(GX + R * .36, .30 + H * .72 + .14, GZ), 0.0, AmberLed);
				}
				else
				{
					// L1: Upright dark ferrite toroid inductor wound with 16 gleaming enameled copper turns.
					Dress(GSize(R * 1.72, .12, R * 1.10), G(GX, .06, GZ), 0.0, Gold);
					Dress(GSize(R * 1.32, .28, R * .86), G(GX, .24, GZ), 0.0, Epoxy);
					const double RMajor = R * .52, RMinor = R * .24;
					const double CY = RMajor + RMinor + .14;
					for (int32 K = 0; K < 16; ++K)
					{
						const double Ang = UE_DOUBLE_TWO_PI * double(K) / 16.0;
						const double WX = GX + FMath::Cos(Ang) * RMajor;
						const double WY = CY + FMath::Sin(Ang) * RMajor;
						AddCyl(RMinor * .92, .16, G(WX, WY, GZ), Epoxy, FRotator(90, 0, 0));
						AddCyl(RMinor * 1.18, .11, G(WX, WY, GZ), Copper, FRotator(90, 0, 0));
					}
				}
			}
		}

		// 2. Low-profile gold-and-cyan fiber-optic motherboard bezel around RINK.
		const TArray<FVector2D> BezelPts = RoundedOutline(.08, 8);
		for (int32 I = 0; I < BezelPts.Num(); ++I)
		{
			const FVector S = W(BezelPts[I].X, BezelPts[I].Y);
			const FVector E = W(BezelPts[(I + 1) % BezelPts.Num()].X, BezelPts[(I + 1) % BezelPts.Num()].Y);
			const FVector D = (E - S) / Cm;
			const double Yaw = FMath::RadiansToDegrees(FMath::Atan2(D.Y, D.X));
			const FVector Mid((S.X + E.X) * .5, (S.Y + E.Y) * .5, 0.0);
			Dress(GSize(D.Size() + .05, .28, .26), Mid + FVector(0, 0, .14 * Cm), Yaw, Epoxy);
			Dress(GSize(D.Size() + .05, .08, .12), Mid + FVector(0, 0, .30 * Cm), Yaw, I % 3 == 0 ? CyanLed : Gold);
		}

		// 3. South PCIe gold-finger edge connector bar, North finned VRM heatsinks, East/West SMD rails.
		Dress(GSize(54.0, 1.35, 2.2), G(0, .68, 30.8), 0.0, Epoxy);
		Dress(GSize(53.4, .16, .24), G(0, 1.38, 29.8), 0.0, Gold);
		for (int32 K = 0; K < 36; ++K)
		{
			Dress(GSize(.72, .14, 1.85), G(-24.5 + K * 1.4, .08, 29.3), 0.0, Gold);
		}
		Dress(GSize(52.0, .42, .42), G(0, 2.2, -30.3), 0.0, Copper);
		for (int32 Bank = 0; Bank < 4; ++Bank)
		{
			const double BX = -21.0 + Bank * 14.0;
			Dress(GSize(10.5, .9, 3.8), G(BX, .45, -31.8), 0.0, Heatsink);
			for (int32 Fin = 0; Fin < 7; ++Fin)
			{
				const double FX = BX - 4.5 + Fin * 1.5;
				Dress(GSize(.42, 4.6, 3.5), G(FX, 2.6, -31.8), 0.0, Heatsink);
				Dress(GSize(.44, .12, 3.55), G(FX, 4.92, -31.8), 0.0, Silver);
			}
			Dress(GSize(9.8, .22, .26), G(BX, 5.08, -30.0), 0.0, Bank % 2 == 0 ? CyanLed : AmberLed);
		}
		for (const double Side : {-1.0, 1.0})
		{
			const double X = Side * 31.2;
			Dress(GSize(1.8, .35, 52.0), G(X, .18, 0), 0.0, Gold);
			for (int32 K = 0; K < 10; ++K)
			{
				const double Z = -22.5 + K * 5.0;
				Dress(GSize(2.2, 1.25, 2.8), G(X + Side * 1.5, .65, Z), 0.0, Epoxy);
				Dress(GSize(2.3, 1.28, .50), G(X + Side * 1.5, .65, Z - 1.3), 0.0, Silver);
				Dress(GSize(2.3, 1.28, .50), G(X + Side * 1.5, .65, Z + 1.3), 0.0, Silver);
				Dress(GSize(.46, .46, .46), G(X - Side * .3, .55, Z), 0.0, K % 2 == 0 ? CyanLed : AmberLed);
			}
		}

		// 4. Macro motherboard 30-tower skyline (seed 4096): DDR5 DIMM blades, finned CPU radiators, axial resistors.
		UMaterialInterface* ResistorBands[4] = {ResBrown, ResBlack, ResRed, Gold};
		FRandomStream Rng(4096);
		for (int32 I = 0; I < 30; ++I)
		{
			const double Ang = UE_DOUBLE_TWO_PI * double(I) / 30.0 + Rng.FRandRange(-.03f, .03f);
			const double Dist = Rng.FRandRange(58.f, 102.f);
			const double PX = FMath::Cos(Ang) * Dist, PZ = FMath::Sin(Ang) * Dist;
			const double Yaw = FMath::RadiansToDegrees(Ang) + 90.0;
			const FRotator Turn(0, Yaw, 0);
			auto LocalAt = [&](double LX, double LYUp, double LZ)
			{
				return G(PX, 0, PZ) + Turn.RotateVector(FVector(LX, LZ, LYUp) * Cm);
			};
			const int32 Kind = I % 3;
			if (Kind == 0)
			{
				const double Wd = Rng.FRandRange(12.f, 18.f), Ht = Rng.FRandRange(16.f, 28.f);
				Dress(GSize(Wd + 1.4, 2.2, 2.4), LocalAt(0, 1.1, 0), Yaw, Epoxy);
				Dress(GSize(Wd * .94, .45, 1.3), LocalAt(0, 2.35, 0), Yaw, Gold);
				Dress(GSize(Wd, Ht, .72), LocalAt(0, 2.4 + Ht * .5, 0), Yaw, PcbGreen);
				Dress(GSize(Wd * 1.02, 2.4, 1.18), LocalAt(0, 2.4 + Ht - 1.2, 0), Yaw, Heatsink);
				Dress(GSize(Wd * .98, .55, .95), LocalAt(0, 2.4 + Ht + .25, 0), Yaw, I % 6 == 0 ? CyanLed : AmberLed);
			}
			else if (Kind == 1)
			{
				const double Wd = Rng.FRandRange(8.5f, 12.5f), Dp = Rng.FRandRange(5.5f, 8.0f), Ht = Rng.FRandRange(18.f, 32.f);
				Dress(GSize(Wd * .85, 2.4, Dp * .85), LocalAt(0, 1.2, 0), Yaw, Epoxy);
				for (int32 F = 0; F < 9; ++F)
				{
					const double FY = 4.4 + double(F) * ((Ht - 5.2) / 8.0);
					Dress(GSize(Wd, .38, Dp), LocalAt(0, FY, 0), Yaw, F % 2 == 0 ? Silver : Heatsink);
				}
				for (int32 PIdx = 0; PIdx < 4; ++PIdx)
				{
					const double PipeX = (double(PIdx) - 1.5) * (Wd * .22);
					AddCyl(.48, Ht + 1.0, LocalAt(PipeX, (Ht + 1.0) * .5, 0), Copper);
				}
				Dress(GSize(Wd * .96, .34, .42), LocalAt(0, Ht + .25, -Dp * .46), Yaw, I % 2 == 1 ? CyanLed : AmberLed);
			}
			else
			{
				const double BodyLen = Rng.FRandRange(10.f, 15.f), BodyR = Rng.FRandRange(2.2f, 3.2f), Elev = Rng.FRandRange(8.5f, 13.5f);
				const FRotator Horiz(0, Yaw, 90);
				AddCyl(BodyR, BodyLen, LocalAt(0, Elev, 0), Ceramic, Horiz);
				for (int32 B = 0; B < 4; ++B)
				{
					AddCyl(BodyR * 1.04, BodyLen * .09, LocalAt((-.30 + B * .20) * BodyLen, Elev, 0), ResistorBands[B], Horiz);
				}
				for (const double Sgn : {-1.0, 1.0})
				{
					AddCyl(.44, Elev, LocalAt(Sgn * (BodyLen * .5 + 2.2), Elev * .5, 0), Silver);
					AddCyl(1.3, .40, LocalAt(Sgn * (BodyLen * .5 + 2.2), .20, 0), Gold);
				}
			}
		}
		return;
	}

	// ── 3. THE GLACIER FJORD (Arctic tidewater calving glacier wall & fjord cliffs) ─
	if (bFjord)
	{
		// Activate the wide 640x300 m natural clear-ice sheet refracting deep sapphire fjord water.
		Sheet->SetMeshSectionVisible(0, false);
		if (Sheet->GetNumSections() < 2)
		{
			const TArray<FVector> V = {G(-320, 0, -150), G(320, 0, -150), G(320, 0, 150), G(-320, 0, 150)};
			TArray<FVector> N;
			N.Init(FVector::UpVector, 4);
			const TArray<int32> T = {0, 2, 1, 0, 3, 2};
			Sheet->CreateMeshSection_LinearColor(1, V, T, N, {}, {}, {}, false);
			Sheet->SetMaterial(1, SheetMaterial);
		}
		Sheet->SetMeshSectionVisible(1, true);
		if (KeyLight)
		{
			KeyLight->SetWorldRotation(GodotSunRot(-16.0, -34.0));
			KeyLight->SetCastShadows(true);
			KeyLight->SetIntensity(KeyLight->Intensity * 7.5f);
		}
		if (SheetMaterial)
		{
			SheetMaterial->SetScalarParameterValue(TEXT("RiverMode"), 1.f);
			SheetMaterial->SetScalarParameterValue(TEXT("TarnMode"), 1.f);
			SheetMaterial->SetScalarParameterValue(TEXT("RiverDepth"), 3.4f);
			SheetMaterial->SetScalarParameterValue(TEXT("TracingStrength"), .08f);
			SheetMaterial->SetVectorParameterValue(TEXT("SkyTint"), HexColor(TEXT("78a6cc")));
			SheetMaterial->SetScalarParameterValue(TEXT("SkyGlow"), SkyNits);
			const int32 SCount = bHasStones ? FMath::Min(Stones->Num(), 4) : 0;
			SheetMaterial->SetScalarParameterValue(TEXT("StoneCount"), float(SCount));
			for (int32 I = 0; I < SCount; ++I)
			{
				const TSharedPtr<FJsonObject> S = (*Stones)[I]->AsObject();
				const double SX = S->GetNumberField(TEXT("x")), SY = S->GetNumberField(TEXT("y"));
				const double R = S->GetNumberField(TEXT("r")), H = S->GetNumberField(TEXT("height"));
				const double B = H + .35;
				const double A = R / FMath::Sqrt(1.0 - FMath::Square(.35 / B));
				SheetMaterial->SetVectorParameterValue(FName(*FString::Printf(TEXT("Stone%d"), I)), FLinearColor(SX, -.35f, IceSimSpace::RinkCentreY - SY, 0.f));
				SheetMaterial->SetVectorParameterValue(FName(*FString::Printf(TEXT("StoneRadii%d"), I)), FLinearColor(A, B, A, 0.f));
			}
		}

		if (SkyBase)
		{
			UMaterialInstanceDynamic* SkyMat = UMaterialInstanceDynamic::Create(SkyBase, this);
			SkyMat->SetScalarParameterValue(TEXT("Glow"), SkyNits);
			FProcBuild SkyDome;
			BuildSkyDome(SkyDome, HexColor(TEXT("1b4875")), HexColor(TEXT("9dc4e0")), HexColor(TEXT("26394d")));
			SkyDome.Commit(DressMesh(SkyMat, false));
		}

		UMaterialInstanceDynamic* GlacierDeep = Surface(HexColor(TEXT("2b78b8")), .26f, .04f, 45.f);
		UMaterialInstanceDynamic* GlacierTurq = Surface(HexColor(TEXT("62c4e8")), .22f, .04f, 85.f);
		UMaterialInstanceDynamic* GlacierSnow = Surface(HexColor(TEXT("eef7ff")), .75f, 0.f);
		UMaterialInstanceDynamic* FjordCliffMat = TintedBase ? UMaterialInstanceDynamic::Create(TintedBase, this) : Surface(HexColor(TEXT("263242")), .92f, 0.f);
		if (TintedBase && FjordCliffMat) FjordCliffMat->SetScalarParameterValue(TEXT("Roughness"), .92f);

		// 1. Towering calving tidewater glacier wall across the north head of the fjord (Godot Z = -82..-120 m).
		FRandomStream GlacierRng(7701);
		for (int32 K = -14; K <= 14; ++K)
		{
			const double GX = K * 8.2 + GlacierRng.FRandRange(-1.4f, 1.4f);
			const double GZ = -84.0 - FMath::Abs(K) * 1.15 + GlacierRng.FRandRange(-4.5f, 4.5f);
			const double Ht = GlacierRng.FRandRange(34.f, 56.f);
			const double Wd = GlacierRng.FRandRange(7.8f, 11.5f);
			const double Yaw = GlacierRng.FRandRange(-18.f, 18.f);
			Dress(GSize(Wd, Ht, 14.0), G(GX, Ht * .46, GZ), Yaw, K % 2 == 0 ? GlacierDeep : GlacierTurq, true);
			Dress(GSize(Wd * .72, Ht * .82, 4.5), G(GX + 1.4, Ht * .41, GZ + 5.8), Yaw + 12.0, GlacierTurq);
			Dress(GSize(Wd * 1.04, 3.6, 14.4), G(GX, Ht * .92, GZ), Yaw, GlacierSnow);
			// Calved brash-ice floes resting along the glacier waterline.
			if (K % 2 == 0)
			{
				const double FloeZ = GZ + GlacierRng.FRandRange(11.f, 22.f);
				Dress(GSize(GlacierRng.FRandRange(3.2f, 6.4f), GlacierRng.FRandRange(.45f, 1.15f), GlacierRng.FRandRange(2.6f, 5.2f)), G(GX, .25, FloeZ), GlacierRng.FRandRange(0.f, 180.f), GlacierSnow);
			}
		}

		// 2. Sheer dark Arctic granite fjord cliffs rising along port and starboard.
		FProcBuild Cliffs;
		const FLinearColor Basalt = HexColor(TEXT("1f2b3a")), Slate = HexColor(TEXT("3b4c61")), SnowLedge = HexColor(TEXT("e4eff8"));
		constexpr int32 Rows = 36;
		for (const double Side : {-1.0, 1.0})
		{
			const int32 Base = Cliffs.V.Num();
			for (int32 I = 0; I <= Rows; ++I)
			{
				const double Z = FMath::Lerp(-210.0, 210.0, double(I) / double(Rows));
				const double Bend = 5.5 * FMath::Sin(Z * .024 + Side);
				const double X0 = Side * (48.0 + Bend);
				const double X1 = Side * (66.0 + Bend);
				const double X2 = Side * (98.0 + Bend);
				const double X3 = Side * (155.0 + Bend);
				const double Crest = 78.0 + 36.0 * FMath::Abs(FMath::Sin(Z * .031 + Side * .7)) + 18.0 * FMath::Cos(Z * .073);
				Cliffs.Add(FVector(X0, -.5, Z), Basalt);
				Cliffs.Add(FVector(X1, Crest * .44, Z), Slate);
				Cliffs.Add(FVector(X2, Crest, Z), SnowLedge);
				Cliffs.Add(FVector(X3, Crest * .35, Z), Basalt);
			}
			for (int32 I = 0; I < Rows; ++I)
			{
				const int32 A = Base + I * 4, B = A + 4;
				const FVector In(-Side, .35, 0);
				for (int32 K = 0; K < 3; ++K)
				{
					Cliffs.Tri(A + K, A + K + 1, B + K, In);
					Cliffs.Tri(B + K, A + K + 1, B + K + 1, In);
				}
			}
		}
		Cliffs.Commit(DressMesh(FjordCliffMat, true));

		// 3. Three sculpted blue glacial icebergs at the exact Venue.stones coordinates.
		if (bHasStones)
		{
			for (int32 I = 0; I < Stones->Num(); ++I)
			{
				const TSharedPtr<FJsonObject> S = (*Stones)[I]->AsObject();
				if (!S.IsValid()) continue;
				const double SX = S->GetNumberField(TEXT("x")), SY = S->GetNumberField(TEXT("y"));
				const double R = S->GetNumberField(TEXT("r")), H = S->GetNumberField(TEXT("height"));
				const double Yaw = 24.0 + I * 53.0;
				AddCyl(R * 1.14, .22, W(SX, SY, .08), GlacierTurq);
				SpawnPrim(ConeMesh, W(SX, SY, H * .52), FVector(R * 1.75, R * 1.55, H * 1.05), GlacierDeep, FRotator(0, Yaw, 4.0), true);
				SpawnPrim(ConeMesh, W(SX + R * .28, SY - R * .18, H * .38), FVector(R * 1.25, R * 1.15, H * .78), GlacierTurq, FRotator(6.0, Yaw + 48.0, 0), true);
				Dress(GSize(R * 1.15, H * .28, R * .92), W(SX - R * .18, SY + R * .12, H * .16), Yaw - 22.0, GlacierSnow);
			}
		}
		return;
	}

	// ── 4. ALASKAN AURORA BOREALIS NIGHT LAKE ("aurora-lake") ────────────────────
	if (bAurora)
	{
		if (KeyLight)
		{
			KeyLight->SetWorldRotation(GodotSunRot(-24.0, 42.0));
		}
		if (SkyBase)
		{
			UMaterialInstanceDynamic* SkyMat = UMaterialInstanceDynamic::Create(SkyBase, this);
			SkyMat->SetScalarParameterValue(TEXT("Glow"), SkyNits * .16f);
			FProcBuild SkyDome;
			BuildSkyDome(SkyDome, HexColor(TEXT("020611")), HexColor(TEXT("0b233a")), HexColor(TEXT("030913")));
			SkyDome.Commit(DressMesh(SkyMat, false));
		}

		// Snow-rimmed midnight Alaskan lake apron around the 56 m clearing.
		UMaterialInstanceDynamic* NightSnow = Surface(HexColor(TEXT("14243b")), .88f, 0.f);
		UMaterialInstanceDynamic* AuroraTrim = Surface(HexColor(TEXT("5bf2c8")), .28f, .1f, 220.f);
		Dress(GSize(360.0, .28, 150.0), G(0, -.12, -104.0), 0.0, NightSnow);
		Dress(GSize(360.0, .28, 150.0), G(0, -.12, 104.0), 0.0, NightSnow);
		Dress(GSize(150.0, .28, 60.0), G(-104.0, -.12, 0), 0.0, NightSnow);
		Dress(GSize(150.0, .28, 60.0), G(104.0, -.12, 0), 0.0, NightSnow);

		const TArray<FVector2D> ShorePts = RoundedOutline(.45, 8);
		for (int32 I = 0; I < ShorePts.Num(); ++I)
		{
			const FVector S = W(ShorePts[I].X, ShorePts[I].Y);
			const FVector E = W(ShorePts[(I + 1) % ShorePts.Num()].X, ShorePts[(I + 1) % ShorePts.Num()].Y);
			const FVector D = (E - S) / Cm;
			const double Yaw = FMath::RadiansToDegrees(FMath::Atan2(D.Y, D.X));
			const FVector Mid((S.X + E.X) * .5, (S.Y + E.Y) * .5, 0.0);
			Dress(GSize(D.Size() + .15, .36, 1.45), Mid + FVector(0, 0, .14 * Cm), Yaw, NightSnow);
			if (I % 2 == 0)
			{
				Dress(GSize(D.Size() * .8, .05, .14), Mid + FVector(0, 0, .33 * Cm), Yaw, AuroraTrim);
			}
		}

		// 360-degree Alaskan snow-capped mountain range (Brooks / Chugach silhouette).
		UMaterialInstanceDynamic* RidgeMat = TintedBase ? UMaterialInstanceDynamic::Create(TintedBase, this) : NightSnow;
		if (TintedBase && RidgeMat) RidgeMat->SetScalarParameterValue(TEXT("Roughness"), .92f);
		FProcBuild Mountains;
		const FLinearColor FootCol = HexColor(TEXT("08111f")), MidCol = HexColor(TEXT("132640")), SnowPeak = HexColor(TEXT("7fb4dc"));
		constexpr int32 Segs = 144;
		for (int32 I = 0; I <= Segs; ++I)
		{
			const double A = UE_DOUBLE_TWO_PI * double(I) / double(Segs);
			const double Ca = FMath::Cos(A), Sa = FMath::Sin(A);
			const double PeakH = 32.0 + 26.0 * FMath::Pow(FMath::Abs(FMath::Sin(A * 3.0 + .6)), .82)
				+ 18.0 * FMath::Abs(FMath::Cos(A * 6.0 - .9)) + 9.5 * FMath::Abs(FMath::Sin(A * 11.0 + .3));
			Mountains.Add(FVector(Ca * 92.0, 1.5, Sa * 92.0), FootCol);
			Mountains.Add(FVector(Ca * 118.0, PeakH * .52, Sa * 118.0), MidCol);
			Mountains.Add(FVector(Ca * 142.0, PeakH, Sa * 142.0), SnowPeak);
			Mountains.Add(FVector(Ca * 185.0, 2.0, Sa * 185.0), FootCol);
		}
		for (int32 I = 0; I < Segs; ++I)
		{
			const int32 A = I * 4, B = A + 4;
			const FVector In(-FMath::Cos(UE_DOUBLE_TWO_PI * (I + .5) / Segs), .45, -FMath::Sin(UE_DOUBLE_TWO_PI * (I + .5) / Segs));
			for (int32 K = 0; K < 3; ++K)
			{
				Mountains.Tri(A + K, A + K + 1, B + K, In);
				Mountains.Tri(B + K, A + K + 1, B + K + 1, In);
			}
		}
		Mountains.Commit(DressMesh(RidgeMat, false));

		// 180 Alaskan boreal black-spruce trees ringing the snow-covered lake shore.
		if (ConeMesh)
		{
			FRandomStream SpruceRng(2049);
			UInstancedStaticMeshComponent* Spruces = NewObject<UInstancedStaticMeshComponent>(this);
			Spruces->SetStaticMesh(ConeMesh);
			Spruces->SetupAttachment(RootComponent);
			Spruces->SetMaterial(0, Surface(HexColor(TEXT("0c2026")), .92f));
			Spruces->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			Spruces->RegisterComponent();
			Dressing.Add(Spruces);
			for (int32 I = 0; I < 180; ++I)
			{
				const double A = SpruceRng.FRand() * UE_DOUBLE_TWO_PI;
				const double R = SpruceRng.FRandRange(4400.f, 8200.f);
				const double H = SpruceRng.FRandRange(750.f, 1650.f);
				const double Wd = H * SpruceRng.FRandRange(.22f, .30f);
				Spruces->AddInstance(FTransform(FRotator::ZeroRotator, HallMiddle + FVector(FMath::Cos(A) * R, FMath::Sin(A) * R, H * .5 - 12.0), FVector(Wd * 2.0 / 100.0, Wd * 2.0 / 100.0, H / 100.0)), true);
			}
		}

		// 520 sub-arctic stars across the Alaskan midnight sky.
		if (SphMesh)
		{
			FRandomStream StarRng(907);
			UInstancedStaticMeshComponent* Stars = NewObject<UInstancedStaticMeshComponent>(this);
			Stars->SetStaticMesh(SphMesh);
			Stars->SetupAttachment(RootComponent);
			Stars->SetMaterial(0, Surface(HexColor(TEXT("e4f2ff")), 1.f, 0.f, 3400.f));
			Stars->SetCastShadow(false);
			Stars->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			Stars->RegisterComponent();
			Dressing.Add(Stars);
			for (int32 I = 0; I < 520; ++I)
			{
				const double Az = StarRng.FRand() * UE_DOUBLE_TWO_PI;
				const double El = FMath::DegreesToRadians(StarRng.FRandRange(8.f, 86.f));
				const double Dist = 240000.0;
				const FVector Pos = HallMiddle + FVector(FMath::Cos(El) * FMath::Cos(Az), FMath::Cos(El) * FMath::Sin(Az), FMath::Sin(El)) * Dist;
				const double Scale = StarRng.FRandRange(2.4f, 5.8f);
				Stars->AddInstance(FTransform(FRotator::ZeroRotator, Pos, FVector(Scale)), true);
			}
		}

		// Three shimmering 3D Aurora Borealis sky curtains + emerald/violet lake-ice reflection pools.
		UMaterialInstanceDynamic* AuroraMat = SkyBase ? UMaterialInstanceDynamic::Create(SkyBase, this) : Surface(HexColor(TEXT("4affc8")), .4f, 0.f, 950.f);
		if (SkyBase && AuroraMat) AuroraMat->SetScalarParameterValue(TEXT("Glow"), SkyNits * 1.45f);
		AuroraCurtainMesh = DressMesh(AuroraMat, false);
		BuildAuroraCurtains(0.0);

		AddPoint(G(-14.0, 16.0, -18.0), HexColor(TEXT("3df5c4")), 24000.f, 6500.f);
		AddPoint(G(14.0, 18.0, 12.0), HexColor(TEXT("8a7cff")), 19000.f, 6500.f);
		AddPoint(G(0.0, 22.0, -4.0), HexColor(TEXT("38d8ff")), 18000.f, 7000.f);
		return;
	}

	// ── 5. THE OBSIDIAN CALDERA ("obsidian-caldera") ────────────────────────────
	if (bCaldera)
	{
		if (KeyLight)
		{
			KeyLight->SetWorldRotation(GodotSunRot(-18.0, -142.0));
		}
		if (SkyBase)
		{
			UMaterialInstanceDynamic* SkyMat = UMaterialInstanceDynamic::Create(SkyBase, this);
			SkyMat->SetScalarParameterValue(TEXT("Glow"), SkyNits * .34f);
			FProcBuild SkyDome;
			BuildSkyDome(SkyDome, HexColor(TEXT("080e1d")), HexColor(TEXT("8f3c26")), HexColor(TEXT("181216")));
			SkyDome.Commit(DressMesh(SkyMat, false));
		}

		UMaterialInstanceDynamic* ObsidianMat = Surface(HexColor(TEXT("151822")), .38f, .18f);
		UMaterialInstanceDynamic* BasaltMat = Surface(HexColor(TEXT("242a38")), .72f, .08f);
		UMaterialInstanceDynamic* EmberMat = Surface(HexColor(TEXT("ff6e24")), .35f, .05f, 320.f);
		UMaterialInstanceDynamic* MagmaMat = Surface(HexColor(TEXT("ff9234")), .25f, .02f, 680.f);

		// Dark volcanic basalt shelf surrounding the 56 m skating clearing.
		Dress(GSize(360.0, .28, 152.0), G(0, -.12, -104.05), 0.0, BasaltMat);
		Dress(GSize(360.0, .28, 152.0), G(0, -.12, 104.05), 0.0, BasaltMat);
		Dress(GSize(152.0, .28, 56.1), G(-104.05, -.12, 0), 0.0, BasaltMat);
		Dress(GSize(152.0, .28, 56.1), G(104.05, -.12, 0), 0.0, BasaltMat);

		const TArray<FVector2D> ShorePts = RoundedOutline(1.15, 8);
		for (int32 I = 0; I < ShorePts.Num(); ++I)
		{
			const FVector S = W(ShorePts[I].X, ShorePts[I].Y);
			const FVector E = W(ShorePts[(I + 1) % ShorePts.Num()].X, ShorePts[(I + 1) % ShorePts.Num()].Y);
			const FVector D = (E - S) / Cm;
			const double Yaw = FMath::RadiansToDegrees(FMath::Atan2(D.Y, D.X));
			const FVector Mid((S.X + E.X) * .5, (S.Y + E.Y) * .5, 0.0);
			Dress(GSize(D.Size() + .14, .42, 1.15), Mid + FVector(0, 0, .16 * Cm), Yaw, ObsidianMat);
			if (I % 3 == 0)
			{
				Dress(GSize(D.Size() * .65, .06, .12), Mid + FVector(0, 0, .38 * Cm), Yaw, EmberMat);
			}
		}

		// Helper: flat-faced hexagonal basalt prism appended into a procedural mesh.
		auto AddHexColumn = [](FProcBuild& B, const FVector& BaseGodotM, double BotR, double TopR, double H, double YawRad, const FLinearColor& SideCol, const FLinearColor& CapCol)
		{
			constexpr int32 Sides = 6;
			int32 BotIdx[Sides], TopIdx[Sides];
			for (int32 K = 0; K < Sides; ++K)
			{
				const double A = YawRad + UE_DOUBLE_TWO_PI * double(K) / double(Sides);
				const double Ca = FMath::Cos(A), Sa = FMath::Sin(A);
				BotIdx[K] = B.Add(BaseGodotM + FVector(Ca * BotR, 0.0, Sa * BotR), SideCol);
				TopIdx[K] = B.Add(BaseGodotM + FVector(Ca * TopR, H, Sa * TopR), SideCol);
			}
			for (int32 K = 0; K < Sides; ++K)
			{
				const int32 N = (K + 1) % Sides;
				const double MidA = YawRad + UE_DOUBLE_TWO_PI * (double(K) + .5) / double(Sides);
				const FVector Out(FMath::Cos(MidA), 0.0, FMath::Sin(MidA));
				B.Tri(BotIdx[K], BotIdx[N], TopIdx[K], Out);
				B.Tri(BotIdx[N], TopIdx[N], TopIdx[K], Out);
			}
			const int32 Center = B.Add(BaseGodotM + FVector(0.0, H, 0.0), CapCol);
			int32 CapRing[Sides];
			for (int32 K = 0; K < Sides; ++K)
			{
				const double A = YawRad + UE_DOUBLE_TWO_PI * double(K) / double(Sides);
				CapRing[K] = B.Add(BaseGodotM + FVector(FMath::Cos(A) * TopR, H, FMath::Sin(A) * TopR), CapCol);
			}
			for (int32 K = 0; K < Sides; ++K)
			{
				B.Tri(Center, CapRing[K], CapRing[(K + 1) % Sides], FVector(0.0, 1.0, 0.0));
			}
		};

		// 144 towering hexagonal basalt organ-pipe columns in staggered volcanic terraces (seed 8401).
		UMaterialInstanceDynamic* ColumnMat = TintedBase ? UMaterialInstanceDynamic::Create(TintedBase, this) : BasaltMat;
		if (TintedBase && ColumnMat) ColumnMat->SetScalarParameterValue(TEXT("Roughness"), .68f);
		FProcBuild Columns;
		FRandomStream BasaltRng(8401);
		const FLinearColor ObsCol = HexColor(TEXT("151822"));
		const FLinearColor BasCol = HexColor(TEXT("242a38"));
		const FLinearColor FrostCol = HexColor(TEXT("93a4ba"));
		for (int32 I = 0; I < 144; ++I)
		{
			const double Ang = UE_DOUBLE_TWO_PI * double(I) / 144.0 + BasaltRng.FRandRange(-.025f, .025f);
			const int32 Tier = I % 3;
			const double Rad = Tier == 0 ? (45.0 + BasaltRng.FRandRange(0.f, 7.5f))
				: (Tier == 1 ? (54.0 + BasaltRng.FRandRange(0.f, 9.5f)) : (64.0 + BasaltRng.FRandRange(0.f, 12.f)));
			const double Ht = Tier == 0 ? BasaltRng.FRandRange(12.f, 24.f)
				: (Tier == 1 ? BasaltRng.FRandRange(22.f, 36.f) : BasaltRng.FRandRange(32.f, 50.f));
			const double ColR = Tier == 0 ? BasaltRng.FRandRange(2.1f, 3.4f) : BasaltRng.FRandRange(2.6f, 4.1f);
			const double Yaw = BasaltRng.FRandRange(0.f, float(UE_DOUBLE_TWO_PI));
			const FLinearColor Side = (I % 2 == 0) ? ObsCol : BasCol;
			const FLinearColor Cap = (Tier >= 1 && I % 2 == 0) ? FrostCol : Side;
			AddHexColumn(Columns, FVector(FMath::Cos(Ang) * Rad, -.4, FMath::Sin(Ang) * Rad), ColR * 1.04, ColR, Ht, Yaw, Side, Cap);
		}
		Columns.Commit(DressMesh(ColumnMat, false));

		// 360-degree snow-dusted volcanic caldera rim peaks.
		UMaterialInstanceDynamic* RidgeMat = TintedBase ? UMaterialInstanceDynamic::Create(TintedBase, this) : BasaltMat;
		if (TintedBase && RidgeMat) RidgeMat->SetScalarParameterValue(TEXT("Roughness"), .92f);
		FProcBuild CalderaRim;
		const FLinearColor FootCol = HexColor(TEXT("121016")), GlowFlank = HexColor(TEXT("3b1e1c")), SnowCrest = HexColor(TEXT("a4b5c8"));
		constexpr int32 Segs = 144;
		for (int32 I = 0; I <= Segs; ++I)
		{
			const double A = UE_DOUBLE_TWO_PI * double(I) / double(Segs);
			const double Ca = FMath::Cos(A), Sa = FMath::Sin(A);
			const double PeakH = 44.0 + 24.0 * FMath::Pow(FMath::Abs(FMath::Sin(A * 4.0 + .5)), .78)
				+ 16.0 * FMath::Abs(FMath::Cos(A * 7.0 - 1.1)) + 8.0 * FMath::Abs(FMath::Sin(A * 13.0 + .4));
			CalderaRim.Add(FVector(Ca * 86.0, 1.0, Sa * 86.0), FootCol);
			CalderaRim.Add(FVector(Ca * 102.0, PeakH * .36, Sa * 102.0), GlowFlank);
			CalderaRim.Add(FVector(Ca * 124.0, PeakH * .76, Sa * 124.0), BasCol);
			CalderaRim.Add(FVector(Ca * 142.0, PeakH, Sa * 142.0), SnowCrest);
			CalderaRim.Add(FVector(Ca * 182.0, 2.0, Sa * 182.0), FootCol);
		}
		for (int32 I = 0; I < Segs; ++I)
		{
			const int32 A = I * 5, B = A + 5;
			const FVector In(-FMath::Cos(UE_DOUBLE_TWO_PI * (I + .5) / Segs), .45, -FMath::Sin(UE_DOUBLE_TWO_PI * (I + .5) / Segs));
			for (int32 K = 0; K < 4; ++K)
			{
				CalderaRim.Tri(A + K, A + K + 1, B + K, In);
				CalderaRim.Tri(B + K, A + K + 1, B + K + 1, In);
			}
		}
		CalderaRim.Commit(DressMesh(RidgeMat, false));

		// Eight glowing magma fissures recessed into the outer basalt caldera walls.
		for (int32 K = 0; K < 8; ++K)
		{
			const double Ang = UE_DOUBLE_TWO_PI * double(K) / 8.0 + .34;
			const double Rad = 54.0 + double(K % 2) * 9.0;
			const double Ht = 14.0 + double((K * 5) % 9) * 1.6;
			const double Px = FMath::Cos(Ang) * Rad, Pz = FMath::Sin(Ang) * Rad;
			const double YawDeg = FMath::RadiansToDegrees(FMath::Atan2(-Px, -Pz));
			Dress(GSize(2.4, Ht, .65), G(Px, Ht * .48 + 1.5, Pz), YawDeg, EmberMat);
			Dress(GSize(.95, Ht * .86, .85), G(Px - FMath::Cos(Ang) * .25, Ht * .48 + 1.5, Pz - FMath::Sin(Ang) * .25), YawDeg, MagmaMat);
		}

		// Three clustered hexagonal basalt spires standing at Venue.stones coordinates.
		if (bHasStones)
		{
			FProcBuild Spires;
			for (int32 I = 0; I < Stones->Num(); ++I)
			{
				const TSharedPtr<FJsonObject> St = (*Stones)[I]->AsObject();
				if (!St.IsValid()) continue;
				double SX = 0, SY = 18, R = 1.4, H = 2.2;
				St->TryGetNumberField(TEXT("x"), SX);
				St->TryGetNumberField(TEXT("y"), SY);
				St->TryGetNumberField(TEXT("r"), R);
				St->TryGetNumberField(TEXT("height"), H);
				const double ZSouth = IceSimSpace::RinkCentreY - SY;
				const double Yaw = FMath::DegreesToRadians(18.0 + double(I) * 57.0);
				AddCyl(R * 1.12, .18, W(SX, SY, .06), EmberMat);
				AddHexColumn(Spires, FVector(SX, -.12, ZSouth), R * .70, R * .66, H * 1.04, Yaw, ObsCol, FrostCol);
				AddHexColumn(Spires, FVector(SX + R * .34, -.12, ZSouth + R * .22), R * .48, R * .45, H * .74, Yaw + .62, BasCol, BasCol);
				AddHexColumn(Spires, FVector(SX - R * .30, -.12, ZSouth - R * .24), R * .46, R * .43, H * .42, Yaw - .49, ObsCol, ObsCol);
			}
			Spires.Commit(DressMesh(ColumnMat, true));
		}

		AddPoint(G(-24.0, 14.0, -26.0), HexColor(TEXT("ff6a2b")), 22000.f, 7000.f);
		AddPoint(G(26.0, 12.0, 10.0), HexColor(TEXT("ff8838")), 18000.f, 6800.f);
		AddPoint(G(0.0, 26.0, 4.0), HexColor(TEXT("5280c4")), 16000.f, 7600.f);
		return;
	}

	// Shared procedural ring-tube helper for acrobatic circus hoops and AI neural attention rings.
	auto AddTorusRing = [](FProcBuild& B, const FVector& CenterGodotM, double MajorR, double MinorR, int32 MajSegs, int32 MinSegs, const FQuat& GodotRot, const FLinearColor& Col)
	{
		const int32 Base = B.V.Num();
		for (int32 I = 0; I <= MajSegs; ++I)
		{
			const double U = UE_DOUBLE_TWO_PI * double(I) / double(MajSegs);
			const double Cu = FMath::Cos(U), Su = FMath::Sin(U);
			for (int32 J = 0; J <= MinSegs; ++J)
			{
				const double V = UE_DOUBLE_TWO_PI * double(J) / double(MinSegs);
				const double Cv = FMath::Cos(V), Sv = FMath::Sin(V);
				const double R = MajorR + MinorR * Cv;
				const FVector Local(Cu * R, MinorR * Sv, Su * R);
				B.Add(CenterGodotM + GodotRot.RotateVector(Local), Col);
			}
		}
		const int32 Stride = MinSegs + 1;
		for (int32 I = 0; I < MajSegs; ++I)
		{
			const double Um = UE_DOUBLE_TWO_PI * (double(I) + .5) / double(MajSegs);
			for (int32 J = 0; J < MinSegs; ++J)
			{
				const double Vm = UE_DOUBLE_TWO_PI * (double(J) + .5) / double(MinSegs);
				const FVector Out = GodotRot.RotateVector(FVector(FMath::Cos(Um) * FMath::Cos(Vm), FMath::Sin(Vm), FMath::Sin(Um) * FMath::Cos(Vm)));
				const int32 A = Base + I * Stride + J;
				const int32 C = A + Stride;
				B.Tri(A, A + 1, C, Out);
				B.Tri(C, A + 1, C + 1, Out);
			}
		}
	};

	// ── 6. THE BIG TOP CIRCUS ("big-top-circus") ────────────────────────────────
	if (bCircus)
	{
		if (KeyLight)
		{
			KeyLight->SetWorldRotation(GodotSunRot(-54.0, -28.0));
		}
		if (SkyBase)
		{
			UMaterialInstanceDynamic* SkyMat = UMaterialInstanceDynamic::Create(SkyBase, this);
			SkyMat->SetScalarParameterValue(TEXT("Glow"), SkyNits * .24f);
			FProcBuild SkyDome;
			BuildSkyDome(SkyDome, HexColor(TEXT("14070d")), HexColor(TEXT("5a1c28")), HexColor(TEXT("12070a")));
			SkyDome.Commit(DressMesh(SkyMat, false));
		}

		UMaterialInstanceDynamic* CrimsonMat = Surface(HexColor(TEXT("b81d2c")), .58f, .08f);
		UMaterialInstanceDynamic* CreamMat = Surface(HexColor(TEXT("f4e9d2")), .72f, .02f);
		UMaterialInstanceDynamic* VelvetMat = Surface(HexColor(TEXT("45111b")), .82f, .04f);
		UMaterialInstanceDynamic* TimberMat = Surface(HexColor(TEXT("5c3724")), .78f, .05f);
		UMaterialInstanceDynamic* GoldMat = Surface(HexColor(TEXT("f0c048")), .22f, .82f, 120.f);
		UMaterialInstanceDynamic* BulbGold = Surface(HexColor(TEXT("ffd468")), .25f, .05f, 950.f);
		UMaterialInstanceDynamic* BulbRose = Surface(HexColor(TEXT("ff4f7a")), .25f, .05f, 880.f);
		UMaterialInstanceDynamic* BulbTeal = Surface(HexColor(TEXT("42e3ff")), .25f, .05f, 880.f);

		// Burgundy velvet floor apron framing the 56 m skating clearing.
		Dress(GSize(240.0, .28, 120.0), G(0, -.12, -88.05), 0.0, VelvetMat);
		Dress(GSize(240.0, .28, 120.0), G(0, -.12, 88.05), 0.0, VelvetMat);
		Dress(GSize(120.0, .28, 56.1), G(-88.05, -.12, 0), 0.0, VelvetMat);
		Dress(GSize(120.0, .28, 56.1), G(88.05, -.12, 0), 0.0, VelvetMat);

		// Crimson-and-gold padded circus ring curb around the sheet perimeter.
		const TArray<FVector2D> RingPts = RoundedOutline(1.15, 8);
		for (int32 I = 0; I < RingPts.Num(); ++I)
		{
			const FVector S = W(RingPts[I].X, RingPts[I].Y);
			const FVector E = W(RingPts[(I + 1) % RingPts.Num()].X, RingPts[(I + 1) % RingPts.Num()].Y);
			const FVector D = (E - S) / Cm;
			const double Yaw = FMath::RadiansToDegrees(FMath::Atan2(D.Y, D.X));
			const FVector Mid((S.X + E.X) * .5, (S.Y + E.Y) * .5, 0.0);
			Dress(GSize(D.Size() + .14, .52, 1.1), Mid + FVector(0, 0, .24 * Cm), Yaw, CrimsonMat);
			Dress(GSize(D.Size() + .12, .10, .22), Mid + FVector(0, 0, .52 * Cm), Yaw, GoldMat);
		}

		// 36-panel crimson-and-cream striped conical Big Top tent canopy.
		UMaterialInstanceDynamic* TentMat = TintedBase ? UMaterialInstanceDynamic::Create(TintedBase, this) : CrimsonMat;
		if (TintedBase && TentMat) TentMat->SetScalarParameterValue(TEXT("Roughness"), .82f);
		FProcBuild Canopy;
		const FLinearColor RedCol = HexColor(TEXT("b81d2c")), CreamCol = HexColor(TEXT("f4e9d2"));
		const FLinearColor WallRed = HexColor(TEXT("7a1220")), WallCream = HexColor(TEXT("cbbda3"));
		constexpr int32 Panels = 36;
		for (int32 I = 0; I < Panels; ++I)
		{
			const double A0 = UE_DOUBLE_TWO_PI * double(I) / double(Panels);
			const double A1 = UE_DOUBLE_TWO_PI * double(I + 1) / double(Panels);
			const double Am = (A0 + A1) * .5;
			const FLinearColor RoofCol = (I % 2 == 0) ? RedCol : CreamCol;
			const FLinearColor WallCol = (I % 2 == 0) ? WallRed : WallCream;
			const FVector In(-FMath::Cos(Am), -.35, -FMath::Sin(Am));
			auto AddPanelQuad = [&](const FVector& Q0, const FVector& Q1, const FVector& Q2, const FVector& Q3, const FLinearColor& Col)
			{
				const int32 V0 = Canopy.Add(Q0, Col), V1 = Canopy.Add(Q1, Col), V2 = Canopy.Add(Q2, Col), V3 = Canopy.Add(Q3, Col);
				Canopy.Tri(V0, V1, V2, In);
				Canopy.Tri(V0, V2, V3, In);
			};
			const FVector P0(FMath::Cos(A0) * 56.0, 0.0, FMath::Sin(A0) * 56.0), P1(FMath::Cos(A1) * 56.0, 0.0, FMath::Sin(A1) * 56.0);
			const FVector E0(FMath::Cos(A0) * 56.0, 15.0, FMath::Sin(A0) * 56.0), E1(FMath::Cos(A1) * 56.0, 15.0, FMath::Sin(A1) * 56.0);
			const FVector M0(FMath::Cos(A0) * 34.0, 27.5, FMath::Sin(A0) * 34.0), M1(FMath::Cos(A1) * 34.0, 27.5, FMath::Sin(A1) * 34.0);
			const FVector T0(FMath::Cos(A0) * 10.0, 39.0, FMath::Sin(A0) * 10.0), T1(FMath::Cos(A1) * 10.0, 39.0, FMath::Sin(A1) * 10.0);
			AddPanelQuad(P0, P1, E1, E0, WallCol);
			AddPanelQuad(E0, E1, M1, M0, RoofCol);
			AddPanelQuad(M0, M1, T1, T0, RoofCol);
		}
		Canopy.Commit(DressMesh(TentMat, false));

		// Four gilded king-poles standing outside the 56 m skating sheet at (+-34, +-34).
		for (double PX : {-34.0, 34.0})
		{
			for (double PZ : {-34.0, 34.0})
			{
				AddCyl(.58, 34.0, G(PX, 17.0, PZ), GoldMat);
				AddCyl(1.15, .5, G(PX, 34.2, PZ), CrimsonMat);
				Dress(GSize(3.2, 1.4, .18), G(PX + (PX < 0 ? 1.8 : -1.8), 32.5, PZ), 0.0, CreamMat);
			}
		}

		// Four stepped concentric circular wooden circus bleachers.
		constexpr int32 BenchSegs = 32;
		for (int32 Tier = 0; Tier < 4; ++Tier)
		{
			const double Rad = 37.5 + double(Tier) * 2.4;
			const double H = 1.0 + double(Tier) * 1.35;
			UMaterialInterface* TierMat = (Tier % 2 == 0) ? TimberMat : CrimsonMat;
			for (int32 I = 0; I < BenchSegs; ++I)
			{
				const double A = UE_DOUBLE_TWO_PI * double(I) / double(BenchSegs);
				const double Px = FMath::Cos(A) * Rad, Pz = FMath::Sin(A) * Rad;
				const double YawDeg = FMath::RadiansToDegrees(FMath::Atan2(-Px, -Pz));
				Dress(GSize(UE_DOUBLE_TWO_PI * Rad / double(BenchSegs) * .96, H, 2.1), G(Px, H * .5, Pz), YawDeg, TierMat);
			}
		}

		// 48 carnival fairy-light bunting bulbs slung around the upper circus ring.
		if (SphMesh)
		{
			UMaterialInterface* BulbMats[3] = {BulbGold, BulbRose, BulbTeal};
			for (int32 K = 0; K < 3; ++K)
			{
				UInstancedStaticMeshComponent* Bulbs = NewObject<UInstancedStaticMeshComponent>(this);
				Bulbs->SetStaticMesh(SphMesh);
				Bulbs->SetupAttachment(RootComponent);
				Bulbs->SetMaterial(0, BulbMats[K]);
				Bulbs->SetCastShadow(false);
				Bulbs->SetCollisionEnabled(ECollisionEnabled::NoCollision);
				Bulbs->RegisterComponent();
				Dressing.Add(Bulbs);
				for (int32 I = K; I < 48; I += 3)
				{
					const double A = UE_DOUBLE_TWO_PI * double(I) / 48.0;
					const double Sag = FMath::Sin(double(I % 6) / 6.0 * UE_DOUBLE_PI) * 1.4;
					Bulbs->AddInstance(FTransform(FRotator::ZeroRotator, G(FMath::Cos(A) * 32.5, 12.6 - Sag, FMath::Sin(A) * 32.5), FVector(.72)), true);
				}
			}
		}

		// Three striped circus ring pedestals with acrobatic hoops / Ringmaster's star crown.
		if (bHasStones)
		{
			FProcBuild Hoops;
			for (int32 I = 0; I < Stones->Num(); ++I)
			{
				const TSharedPtr<FJsonObject> St = (*Stones)[I]->AsObject();
				if (!St.IsValid()) continue;
				double SX = 0, SY = 18, R = 1.45, H = 2.3;
				St->TryGetNumberField(TEXT("x"), SX);
				St->TryGetNumberField(TEXT("y"), SY);
				St->TryGetNumberField(TEXT("r"), R);
				St->TryGetNumberField(TEXT("height"), H);
				AddCyl(R * 1.02, .24, W(SX, SY, .10), GoldMat);
				AddCyl(R * .88, H * .48, W(SX, SY, H * .24 + .12), CrimsonMat);
				AddCyl(R * .92, H * .14, W(SX, SY, H * .26 + .12), CreamMat);
				AddCyl(R * .94, .14, W(SX, SY, H * .50 + .12), GoldMat);
				if (I < 2)
				{
					const FQuat Upright = FQuat(FVector::UpVector, FMath::DegreesToRadians(I == 0 ? 25.0 : -25.0)) * FQuat(FVector::ForwardVector, UE_DOUBLE_HALF_PI);
					AddTorusRing(Hoops, FVector(SX, H * .76, IceSimSpace::RinkCentreY - SY), R * .54, R * .08, 28, 10, Upright, HexColor(TEXT("ffd468")));
				}
				else
				{
					AddCyl(R * .56, H * .30, W(SX, SY, H * .68), CreamMat);
					Dress(GSize(R * .65, R * .65, .28), W(SX, SY, H * .95), 45.0, BulbGold);
				}
			}
			Hoops.Commit(DressMesh(BulbGold, false));
		}

		AddPoint(G(0.0, 22.0, 0.0), HexColor(TEXT("ffd479")), 28000.f, 7400.f);
		AddPoint(G(-20.0, 15.0, -14.0), HexColor(TEXT("ff5277")), 19000.f, 6200.f);
		AddPoint(G(20.0, 15.0, 14.0), HexColor(TEXT("46d9ff")), 19000.f, 6200.f);
		return;
	}

	// ── 7. AI ON ICE SPECIAL ("ai-on-ice") ──────────────────────────────────────
	if (bAiSpecial)
	{
		if (KeyLight)
		{
			KeyLight->SetWorldRotation(GodotSunRot(-42.0, 30.0));
		}
		if (SkyBase)
		{
			UMaterialInstanceDynamic* SkyMat = UMaterialInstanceDynamic::Create(SkyBase, this);
			SkyMat->SetScalarParameterValue(TEXT("Glow"), SkyNits * .22f);
			FProcBuild SkyDome;
			BuildSkyDome(SkyDome, HexColor(TEXT("040614")), HexColor(TEXT("181d4a")), HexColor(TEXT("040510")));
			SkyDome.Commit(DressMesh(SkyMat, false));
		}

		UMaterialInstanceDynamic* ChassisMat = Surface(HexColor(TEXT("0d1020")), .28f, .42f);
		UMaterialInstanceDynamic* RackMat = Surface(HexColor(TEXT("161c36")), .38f, .32f);
		UMaterialInstanceDynamic* CyanMat = Surface(HexColor(TEXT("32f0ff")), .18f, .15f, 920.f);
		UMaterialInstanceDynamic* VioletMat = Surface(HexColor(TEXT("b45cff")), .18f, .15f, 840.f);
		UMaterialInstanceDynamic* GoldMat = Surface(HexColor(TEXT("ffd166")), .22f, .35f, 650.f);

		// Obsidian broadcast soundstage apron framing the 56 m sheet.
		Dress(GSize(260.0, .28, 120.0), G(0, -.12, -88.05), 0.0, ChassisMat);
		Dress(GSize(260.0, .28, 120.0), G(0, -.12, 88.05), 0.0, ChassisMat);
		Dress(GSize(120.0, .28, 56.1), G(-88.05, -.12, 0), 0.0, ChassisMat);
		Dress(GSize(120.0, .28, 56.1), G(88.05, -.12, 0), 0.0, ChassisMat);

		// Glowing cyan/violet LED broadcast curb outside the rounded sheet.
		const TArray<FVector2D> StagePts = RoundedOutline(1.15, 8);
		for (int32 I = 0; I < StagePts.Num(); ++I)
		{
			const FVector S = W(StagePts[I].X, StagePts[I].Y);
			const FVector E = W(StagePts[(I + 1) % StagePts.Num()].X, StagePts[(I + 1) % StagePts.Num()].Y);
			const FVector D = (E - S) / Cm;
			const double Yaw = FMath::RadiansToDegrees(FMath::Atan2(D.Y, D.X));
			const FVector Mid((S.X + E.X) * .5, (S.Y + E.Y) * .5, 0.0);
			Dress(GSize(D.Size() + .14, .44, 1.0), Mid + FVector(0, 0, .20 * Cm), Yaw, RackMat);
			Dress(GSize(D.Size() * .86, .08, .16), Mid + FVector(0, 0, .45 * Cm), Yaw, (I % 2 == 0) ? CyanMat : VioletMat);
		}

		// 24 obsidian accelerator server monoliths ringing the soundstage (seed 9201).
		FRandomStream AiRng(9201);
		for (int32 I = 0; I < 24; ++I)
		{
			const double A = UE_DOUBLE_TWO_PI * double(I) / 24.0 + .12;
			const double Rad = 45.0 + double(I % 3) * 4.5;
			const double Ht = AiRng.FRandRange(16.f, 32.f);
			const double Wd = AiRng.FRandRange(3.6f, 5.4f);
			const double Px = FMath::Cos(A) * Rad, Pz = FMath::Sin(A) * Rad;
			const double YawDeg = FMath::RadiansToDegrees(FMath::Atan2(-Px, -Pz));
			Dress(GSize(Wd, Ht, 3.2), G(Px, Ht * .5, Pz), YawDeg, ChassisMat);
			for (int32 S = 0; S < 3; ++S)
			{
				const double Sy = Ht * (.24 + double(S) * .26);
				UMaterialInterface* Led = ((I + S) % 3 == 0) ? CyanMat : (((I + S) % 3 == 1) ? VioletMat : GoldMat);
				Dress(GSize(Wd * .82, .38, .18), G(Px - FMath::Cos(A) * 1.66, Sy, Pz - FMath::Sin(A) * 1.66), YawDeg, Led);
			}
		}

		// North prime-time "AI ON ICE" broadcast stage proscenium arch.
		constexpr double ArchZ = -42.0;
		Dress(GSize(3.4, 22.0, 3.4), G(-20.0, 11.0, ArchZ), 0.0, RackMat);
		Dress(GSize(3.4, 22.0, 3.4), G(20.0, 11.0, ArchZ), 0.0, RackMat);
		Dress(GSize(.45, 21.0, .45), G(-18.2, 11.0, ArchZ + 1.6), 0.0, CyanMat);
		Dress(GSize(.45, 21.0, .45), G(18.2, 11.0, ArchZ + 1.6), 0.0, VioletMat);
		Dress(GSize(44.0, 4.4, 3.0), G(0.0, 21.5, ArchZ), 0.0, RackMat);
		Dress(GSize(44.4, .42, 3.2), G(0.0, 23.8, ArchZ), 0.0, CyanMat);
		Dress(GSize(44.4, .36, 3.2), G(0.0, 19.2, ArchZ), 0.0, GoldMat);

		// Suspended 3D neural-network attention rings + 28 glowing neural token nodes overhead.
		FProcBuild CyanRings, VioletRings, GoldRings;
		AddTorusRing(CyanRings, FVector(0.0, 24.0, 0.0), 16.0, .26, 48, 10, FQuat(FRotator(10.0, 0.0, -8.0)), HexColor(TEXT("32f0ff")));
		AddTorusRing(VioletRings, FVector(0.0, 28.5, 0.0), 24.0, .26, 48, 10, FQuat(FRotator(-9.0, 0.0, 11.0)), HexColor(TEXT("b45cff")));
		AddTorusRing(GoldRings, FVector(0.0, 32.5, 0.0), 10.5, .26, 40, 10, FQuat(FRotator(6.0, 0.0, 6.0)), HexColor(TEXT("ffd166")));
		CyanRings.Commit(DressMesh(CyanMat, false));
		VioletRings.Commit(DressMesh(VioletMat, false));
		GoldRings.Commit(DressMesh(GoldMat, false));

		if (SphMesh)
		{
			UInstancedStaticMeshComponent* Nodes = NewObject<UInstancedStaticMeshComponent>(this);
			Nodes->SetStaticMesh(SphMesh);
			Nodes->SetupAttachment(RootComponent);
			Nodes->SetMaterial(0, CyanMat);
			Nodes->SetCastShadow(false);
			Nodes->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			Nodes->RegisterComponent();
			Dressing.Add(Nodes);
			for (int32 I = 0; I < 28; ++I)
			{
				const double A = UE_DOUBLE_TWO_PI * double(I) / 28.0;
				const double Rad = 11.0 + double(I % 3) * 6.8;
				const double Ny = 22.5 + double((I * 5) % 9) * 1.25;
				Nodes->AddInstance(FTransform(FRotator::ZeroRotator, G(FMath::Cos(A) * Rad, Ny, FMath::Sin(A) * Rad), FVector(1.3)), true);
			}
		}

		// Three glowing Attention Core / Attention Beacon / Mainframe monoliths at Venue.stones.
		if (bHasStones)
		{
			FProcBuild BeaconHalos;
			for (int32 I = 0; I < Stones->Num(); ++I)
			{
				const TSharedPtr<FJsonObject> St = (*Stones)[I]->AsObject();
				if (!St.IsValid()) continue;
				double SX = 0, SY = 18, R = 1.4, H = 2.5;
				St->TryGetNumberField(TEXT("x"), SX);
				St->TryGetNumberField(TEXT("y"), SY);
				St->TryGetNumberField(TEXT("r"), R);
				St->TryGetNumberField(TEXT("height"), H);
				UMaterialInterface* Accent = I == 0 ? CyanMat : (I == 1 ? VioletMat : GoldMat);
				AddCyl(R * 1.06, .18, W(SX, SY, .07), Accent);
				AddCyl(R * .72, H * .82, W(SX, SY, H * .41), ChassisMat);
				AddCyl(R * .28, H * .96, W(SX, SY, H * .50), Accent);
				AddTorusRing(BeaconHalos, FVector(SX, H * .76, IceSimSpace::RinkCentreY - SY), R * .73, R * .06, 28, 8, FQuat(FRotator(22.0, double(I) * 45.0, -16.0)), HexColor(TEXT("32f0ff")));
				Dress(GSize(R * .42, R * .42, R * .42), W(SX, SY, H * 1.02), 45.0, (I == 2) ? GoldMat : Accent);
			}
			BeaconHalos.Commit(DressMesh(CyanMat, false));
		}

		AddPoint(G(-18.0, 18.0, -22.0), HexColor(TEXT("32f0ff")), 24000.f, 7200.f);
		AddPoint(G(18.0, 18.0, 14.0), HexColor(TEXT("b45cff")), 22000.f, 7200.f);
		AddPoint(G(0.0, 24.0, -34.0), HexColor(TEXT("ffd166")), 19000.f, 6800.f);
	}
}
