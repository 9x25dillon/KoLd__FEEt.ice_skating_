#pragma once

#include "CoreMinimal.h"
#include "GameFramework/HUD.h"
#include "IceRunGameMode.h"
#include "IceRunHUD.generated.h"

/**
 * The live readout of scripts/main.gd update_hud: the move and speed, the
 * edges, the running jump TES and last spin level, the coach line for the
 * mode being skated, and the result when a run ends. Words come from the
 * engine; nothing here recalculates a score.
 */
UCLASS()
class AIceRunHUD : public AHUD
{
	GENERATED_BODY()

public:
	virtual void DrawHUD() override;

private:
	void Line(const FString& Text, float X, float& Y, const FLinearColor& Color, float Scale, UFont* Font);
	void Paragraph(const FString& Text, float X, float& Y, float Width, const FLinearColor& Color, float Scale, UFont* Font);
	void Panel(float X, float Y, float W, float H, const FLinearColor& Color);
	/** A lesson's card (game/tutorial.ts via the bridge): the step, its words on this pad, its hold. */
	void TutorialCard(const TSharedPtr<FJsonObject>& Tutorial, float U);
	void PauseMenu(const class AIceRunGameMode* Mode, float U);
	void DrawPage(const class AIceRunGameMode* Mode, float U);
	/** result_reveal.gd parity: skippable Kiss & Cry lower-third score reveal synced to the reaction clock. */
	void ResultReveal(const class AIceRunGameMode* Mode, float U);
	/** broadcast.gd draw_replay_hud: the letterbox, the replay bug with its angle, the highlight's title, the keys and the scrubber. */
	void DrawReplay(const class AIceRunGameMode* Mode, float U);
	/** The music page's program on its bars; Focused is the cue under the list's focus, or out of range. */
	void Strip(const AIceRunGameMode::FMenuStrip& S, int32 Focused, float X, float& Y, float W, float U);
	/** The balance meter: the lean now against what this speed's edge can hold, the hand's limit, where she falls. */
	void BalanceMeter(const TSharedPtr<FJsonObject>& Balance, const TSharedPtr<FJsonObject>& Steady, float U);
	/** main.gd broadcast's meters: wind and legs, each blade's share of the load, the knee, and the coil where the setup winds one. */
	void Meters(const FIceFrame& F, float X, float& Y, float U);
	/** main.gd broadcast's YOUR LINE: the rink from above, the line skated since the run began, where she is and which way she faces; and a lesson's next target. */
	void RinkMap(const class AIceRunGameMode* Mode, const FIceFrame& F, float U);
	/** The element card (game/elementstats.ts via the bridge): a broadcast graphic that slides in from the right after a jump, spin or step. Display only. */
	void ElementCard(const TSharedPtr<FJsonObject>& Raw, float U);
	/** pad_overlay.gd parity: the computer's pilot pad, drawn only when the bridge supplies pilotPad. */
	void ComputerPad(const TSharedPtr<FJsonObject>& Pad, float U);
	/** broadcast.gd parity: a two-person commentary lower-third in the safe centre band. */
	void Commentary(const TSharedPtr<FJsonObject>& Cue, float U);
	void Bar(float X, float Y, float W, float Fill, const FLinearColor& Color, float U);
	void Stroke(const FVector2D& A, const FVector2D& B, const FLinearColor& Color, float Thickness);
	/** True while laying a card out to measure it: Line and Paragraph only advance, Panel draws nothing. */
	bool bMeasuring = false;
	/** While measuring: the furthest right any Line reached, so a plate can fit its words. */
	float MeasuredRight = 0.f;
	/** The line skated, in sim metres, thinned to one point every eight ticks; a new run starts it again. */
	TArray<FVector2D> LinePath;
	int32 LineTick = -1;
	/** The card on screen: its id and tick, and when it appeared (seconds of world time). */
	FString CardKey;
	double CardAt = -1000.0;
};
