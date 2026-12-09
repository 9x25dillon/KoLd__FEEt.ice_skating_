#include "IceInstantReplay.h"
#include "IceSimSpace.h"

namespace
{
	constexpr double M = IceSimSpace::CmPerM;
	/** The sim steps at 120 Hz (main.gd _physics_process; IceRunGameMode's tick debt). */
	constexpr double TicksPerSecond = 120.0;
}

const TCHAR* FIceInstantReplay::AngleName(int32 Angle)
{
	static const TCHAR* Names[Angles] = {TEXT("AUTO DIRECTOR"), TEXT("TAKEOFF CRANE"), TEXT("APEX ORBIT"), TEXT("BLADE CLOSE-UP")};
	return Names[FMath::Clamp(Angle, 0, Angles - 1)];
}

double FIceInstantReplay::Span(const TArray<FSnap>& Snaps)
{
	return Snaps.Num() < 2 ? 0.0 : Snaps.Last().Time - Snaps[0].Time;
}

void FIceInstantReplay::Clear()
{
	Ring.Reset();
	Highlight.Reset();
	HighlightTitle.Reset();
	HighlightDetail.Reset();
	PendingUntil = -1.0;
	PendingTitle.Reset();
	PendingDetail.Reset();
	ReadyBanner = 0.0;
	bActive = false;
	bPaused = false;
	Playhead = 0.0;
	LastIndex = -1;
	CurrentProgress = 0.0;
}

bool FIceInstantReplay::HasClip() const
{
	return Span(Highlight) >= HighlightSeconds || Span(Ring) >= PassageSeconds;
}

void FIceInstantReplay::Record(const FIceFrame& Frame)
{
	if (bActive || !Frame.bValid)
	{
		return;
	}
	const FIceState& S = Frame.State;
	const double Time = S.Tick / TicksPerSecond;
	if (Ring.Num() > 0 && Time <= Ring.Last().Time)
	{
		// The same tick again keeps the newer frame; an earlier one is a new run.
		if (Time < Ring.Last().Time)
		{
			Ring.Reset();
			PendingUntil = -1.0;
		}
		else
		{
			Ring.Pop();
		}
	}
	FSnap& Snap = Ring.AddDefaulted_GetRef();
	Snap.Frame = Frame;
	Snap.At = IceSimSpace::Point(S.Pos.X, S.Pos.Y, FMath::Max(0.0, S.JumpZ));
	Snap.Time = Time;
	int32 Old = 0;
	while (Old < Ring.Num() - 1 && Ring[Old].Time < Time - RingSeconds)
	{
		++Old;
	}
	if (Old > 0)
	{
		Ring.RemoveAt(0, Old);
	}
	if (PendingUntil >= 0.0 && Time >= PendingUntil)
	{
		PendingUntil = -1.0;
		Highlight = Ring;
		HighlightTitle = PendingTitle;
		HighlightDetail = PendingDetail;
		ReadyBanner = ReadySeconds;
	}
}

void FIceInstantReplay::MarkHighlight(const FString& Title, const FString& Detail)
{
	if (bActive)
	{
		return;
	}
	PendingTitle = Title;
	PendingDetail = Detail;
	PendingUntil = (Ring.Num() > 0 ? Ring.Last().Time : 0.0) + TailSeconds;
}

void FIceInstantReplay::TickBanner(double Dt)
{
	ReadyBanner = FMath::Max(0.0, ReadyBanner - Dt);
}

bool FIceInstantReplay::Start()
{
	if (!HasClip())
	{
		return false;
	}
	if (Span(Highlight) < HighlightSeconds)
	{
		Highlight = Ring;
		if (HighlightTitle.IsEmpty())
		{
			HighlightTitle = TEXT("INSTANT REPLAY");
			HighlightDetail = TEXT("LAST PASSAGE");
		}
	}
	bActive = true;
	bPaused = false;
	Playhead = 0.0;
	AngleMode = 0;
	LastIndex = -1;
	ReadyBanner = 0.0;
	return true;
}

void FIceInstantReplay::Stop()
{
	bActive = false;
	bPaused = false;
	LastIndex = -1;
}

void FIceInstantReplay::TogglePause()
{
	if (bActive)
	{
		bPaused = !bPaused;
	}
}

void FIceInstantReplay::CycleAngle()
{
	if (bActive)
	{
		AngleMode = (AngleMode + 1) % Angles;
	}
}

void FIceInstantReplay::Scrub(double Seconds)
{
	if (!bActive || Highlight.Num() == 0)
	{
		return;
	}
	bPaused = true;
	Playhead = FMath::Clamp(Playhead + Seconds, 0.0, Span(Highlight));
}

const FIceInstantReplay::FSnap* FIceInstantReplay::Step(double Dt, bool& bChanged, bool& bFirst)
{
	bChanged = bFirst = false;
	if (!bActive || Highlight.Num() == 0)
	{
		return nullptr;
	}
	const double Length = FMath::Max(Span(Highlight), 1.0 / TicksPerSecond);
	if (!bPaused)
	{
		Playhead += Dt * SlowRate;
		if (Playhead >= Length)
		{
			Playhead = 0.0;
		}
	}
	// The last snapshot at or before the playhead.
	const double At = Highlight[0].Time + Playhead;
	int32 Index = 0;
	while (Index + 1 < Highlight.Num() && Highlight[Index + 1].Time <= At)
	{
		++Index;
	}
	const FSnap& Snap = Highlight[Index];
	bChanged = Index != LastIndex;
	bFirst = Index == 0;
	LastIndex = Index;
	const double Progress = FMath::Clamp(Playhead / Length, 0.0, 1.0);
	CurrentProgress = Progress;

	// instant_replay.gd step: along the line of travel, or the heading when slow.
	const FIceState& S = Snap.Frame.State;
	const FVector Pos = Snap.At;
	const FVector Vel = IceSimSpace::Direction(S.Vel.X, S.Vel.Y);
	FVector Fwd = Vel.Size() > .35 ? Vel.GetSafeNormal() : IceSimSpace::Direction(S.Heading.X, S.Heading.Y).GetSafeNormal();
	if (Fwd.SizeSquared() < .01)
	{
		Fwd = FVector(1.0, 0.0, 0.0);
	}
	// Godot's fwd.cross(UP): the skater's right, in Unreal's left-handed axes.
	const FVector Right = FVector::CrossProduct(FVector::UpVector, Fwd).GetSafeNormal();
	const FVector Up = FVector::UpVector * M;

	int32 Cut = AngleMode;
	if (Cut == 0)
	{
		Cut = Progress < .38 ? 1 : (Progress < .72 ? 2 : 3);
	}
	CurrentCut = Cut;
	FShot Shot;
	if (Cut == 1)
	{
		// Takeoff crane: low rinkside, tracking the entry edge and the spring.
		const double Sweep = AngleMode == 0 ? Progress / .38 : Progress;
		Shot.At = Pos - Fwd * (3.5 - Sweep * .5) * M + Right * (1.85 - Sweep * .45) * M + Up * (.58 + Sweep * .28);
		Shot.Look = Pos + Fwd * .45 * M + Up * .78;
		Shot.Fov = 34.0;
	}
	else if (Cut == 2)
	{
		// Apex orbit: a 135-degree sweep around the airborne skater. Godot's
		// rotation about +Y is anticlockwise from above; Unreal's about +Z is not.
		const double T = AngleMode == 0 ? FMath::Clamp((Progress - .38) / .34, 0.0, 1.0) : Progress;
		const double Theta = -.75 + T * 2.35;
		const FVector Orbit = Fwd.RotateAngleAxis(-FMath::RadiansToDegrees(Theta), FVector::UpVector);
		Shot.At = Pos + Orbit * 3.75 * M + Up * (1.18 + FMath::Sin(T * PI) * .22);
		Shot.Look = Pos + Up * 1.02;
		Shot.Fov = 36.0;
	}
	else
	{
		// Blade close-up: skimming the ice for the spray and the check-out.
		const double T = AngleMode == 0 ? FMath::Clamp((Progress - .72) / .28, 0.0, 1.0) : Progress;
		Shot.At = Pos + Fwd * (2.35 + T * .55) * M + Right * (1.35 - T * .35) * M + Up * (.28 + T * .14);
		Shot.Look = Pos + Up * (.48 + T * .35);
		Shot.Fov = 31.0;
	}
	CurrentShot = Shot;
	return &Snap;
}
