#pragma once

#include "CoreMinimal.h"
#include "IceFrame.h"

/**
 * scripts/instant_replay.gd: the broadcast slow-motion replay, presentation
 * only. It keeps the last few seconds of presented frames, locks a highlight
 * a moment after a clean landing (the check-out tail), and plays it back at
 * 0.32x across three television angles: the takeoff crane, the apex orbit and
 * the blade close-up, cut by an automatic director or held on one.
 *
 * Godot counts its 60 Hz physics frames; Unreal is fed one frame per bridge
 * reply, at the render rate, so the same spans are kept in sim seconds
 * (state.tick at 120 Hz): the ring 220/60 s, the tail 34/60 s, a highlight
 * 18 frames, a passage 24. Playback runs the same 0.32 sim seconds a second.
 */
class FIceInstantReplay
{
public:
	struct FSnap
	{
		FIceFrame Frame;
		/** Where the skater is, at the jump's height (cm). */
		FVector At = FVector::ZeroVector;
		double Time = 0.0;
	};

	/** Where the broadcast camera wants to be, what it looks at, its field of view. */
	struct FShot
	{
		FVector At = FVector::ZeroVector;
		FVector Look = FVector::ZeroVector;
		double Fov = 34.0;
	};

	static constexpr double RingSeconds = 220.0 / 60.0;
	static constexpr double TailSeconds = 34.0 / 60.0;
	static constexpr double HighlightSeconds = 17.0 / 60.0;
	static constexpr double PassageSeconds = 23.0 / 60.0;
	static constexpr double SlowRate = .32;
	static constexpr double ReadySeconds = 6.5;
	/** instant_replay.gd scrub(4.0): four 60 Hz frames a press. */
	static constexpr double ScrubSeconds = 4.0 / 60.0;
	static constexpr int32 Angles = 4;
	static const TCHAR* AngleName(int32 Angle);

	void Clear();
	bool HasClip() const;
	void Record(const FIceFrame& Frame);
	void MarkHighlight(const FString& Title, const FString& Detail);
	void TickBanner(double Dt);
	bool Start();
	void Stop();
	void TogglePause();
	void CycleAngle();
	void Scrub(double Seconds);
	/**
	 * Advances the playhead and works out the camera. Returns the snapshot to
	 * show, or null when not playing; bChanged when it is a different one from
	 * the last call's, bFirst when it is the clip's first (to snap the pose).
	 */
	const FSnap* Step(double Dt, bool& bChanged, bool& bFirst);

	bool Active() const { return bActive; }
	bool Paused() const { return bPaused; }
	double Progress() const { return CurrentProgress; }
	int32 Angle() const { return AngleMode; }
	/** The angle on screen now: the director's cut, or the one held. */
	int32 Cut() const { return CurrentCut; }
	const FShot& Shot() const { return CurrentShot; }
	const FString& Title() const { return HighlightTitle; }
	const FString& Detail() const { return HighlightDetail; }
	double ReadyLeft() const { return ReadyBanner; }

private:
	static double Span(const TArray<FSnap>& Snaps);

	TArray<FSnap> Ring;
	TArray<FSnap> Highlight;
	FString HighlightTitle;
	FString HighlightDetail;
	double PendingUntil = -1.0;
	FString PendingTitle;
	FString PendingDetail;
	double ReadyBanner = 0.0;

	bool bActive = false;
	bool bPaused = false;
	double Playhead = 0.0;
	int32 AngleMode = 0;
	int32 LastIndex = -1;
	int32 CurrentCut = 1;
	double CurrentProgress = 0.0;
	FShot CurrentShot;
};
