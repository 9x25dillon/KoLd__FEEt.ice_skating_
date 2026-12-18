#include "IceRunHUD.h"
#include "IceRunGameMode.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/Font.h"
#include "CanvasItem.h"

namespace
{
	const FLinearColor Ink(.92f, .96f, 1.f, 1.f);
	const FLinearColor Soft(.72f, .80f, .88f, 1.f);
	const FLinearColor Champagne(.86f, .76f, .58f, 1.f);
	// broadcast.gd plate(): INK under the words, a faint steel line along the top; text 16 px in.
	const FLinearColor ReadoutPlate(.035f, .065f, .10f, .82f);
	const FLinearColor ReadoutEdge(.4f, .6f, .7f, .35f);
	constexpr float ReadoutInset = 16.f;
	const FLinearColor Warning(1.f, .62f, .48f, 1.f);

	FString Clock(double Seconds)
	{
		const int32 S = FMath::Max(0, FMath::FloorToInt32(Seconds));
		return FString::Printf(TEXT("%02d:%02d"), S / 60, S % 60);
	}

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
}

void AIceRunHUD::Line(const FString& Text, float X, float& Y, const FLinearColor& Color, float Scale, UFont* Font)
{
	if (Text.IsEmpty())
	{
		return;
	}
	if (!bMeasuring)
	{
		FCanvasTextItem Item(FVector2D(X, Y), FText::FromString(Text), Font, Color);
		Item.Scale = FVector2D(Scale, Scale);
		Item.EnableShadow(FLinearColor(0.f, 0.f, 0.f, .65f));
		Canvas->DrawItem(Item);
	}
	float W = 0.f, H = 0.f;
	Canvas->StrLen(Font, Text, W, H);
	if (bMeasuring)
	{
		MeasuredRight = FMath::Max(MeasuredRight, X + W * Scale);
	}
	Y += H * Scale * 1.15f;
}

void AIceRunHUD::Panel(float X, float Y, float W, float H, const FLinearColor& Color)
{
	if (bMeasuring)
	{
		// A card's measuring pass lays out at the top of the screen: its bars must not paint there.
		return;
	}
	FCanvasTileItem Tile(FVector2D(X, Y), FVector2D(W, H), Color);
	Tile.BlendMode = SE_BLEND_Translucent;
	Canvas->DrawItem(Tile);
}

void AIceRunHUD::TutorialCard(const TSharedPtr<FJsonObject>& T, float U)
{
	UFont* Large = GEngine->GetLargeFont();
	UFont* Medium = GEngine->GetMediumFont();
	const float Margin = 36.f * U;
	const float Width = FMath::Min(Canvas->ClipX * .34f, 560.f * U);
	// Laid out once to measure, then drawn, so the card fits its words and sits on the bottom edge.
	float Height = 0.f;
	for (const bool bDraw : {false, true})
	{
		bMeasuring = !bDraw;
		const float Top = bDraw ? Canvas->ClipY - Margin - 40.f * U - Height : 0.f;
		if (bDraw)
		{
			Panel(Margin - 14.f * U, Top - 12.f * U, Width + 28.f * U, Height + 20.f * U, FLinearColor(.02f, .04f, .07f, .5f));
		}
		float Y = Top;
	const int32 Index = int32(Num(T, TEXT("index")));
	const int32 Total = int32(Num(T, TEXT("total")));
	const FString Stage = Str(T, TEXT("stage")).ToUpper();
	Line(FString::Printf(TEXT("STEP %d OF %d%s%s"), FMath::Min(Index + 1, Total), Total, Stage.IsEmpty() ? TEXT("") : TEXT("   ·   "), *Stage), Margin, Y, Champagne, .85f * U, Medium);
	Line(Str(T, TEXT("title")), Margin, Y, Ink, 1.3f * U, Large);
	Paragraph(Str(T, TEXT("prose")), Margin, Y, Width, Soft, .9f * U, Medium);
	Y += 6.f * U;
	const FString Message = Str(T, TEXT("message"));
	if (!Message.IsEmpty())
	{
		Paragraph(TEXT("✓ ") + Message, Margin, Y, Width, Champagne, 1.f * U, Medium);
	}
	Paragraph(Str(T, TEXT("how")), Margin, Y, Width, Ink, 1.f * U, Medium);
	Paragraph(Str(T, TEXT("keys")), Margin, Y, Width, Soft, .85f * U, Medium);
	Paragraph(Str(T, TEXT("unproven")), Margin, Y, Width, Warning, .85f * U, Medium);
	Paragraph(Str(T, TEXT("offer")), Margin, Y, Width, Champagne, .9f * U, Medium);
	// The hold: how long the step's condition has held, of how long it must.
	Y += 8.f * U;
	const float Fraction = FMath::Clamp(float(Num(T, TEXT("fraction"))), 0.f, 1.f);
	if (bDraw)
	{
		Panel(Margin, Y, Width, 8.f * U, FLinearColor(1.f, 1.f, 1.f, .14f));
		Panel(Margin, Y, Width * Fraction, 8.f * U, FLinearColor(.86f, .76f, .58f, .95f));
	}
	Y += 16.f * U;
	Paragraph(Str(T, TEXT("status")) + TEXT("    ·    Esc / Menu: skip or change lesson"), Margin, Y, Width, Soft, .85f * U, Medium);
	Height = Y - Top;
	}
	bMeasuring = false;
}

void AIceRunHUD::PauseMenu(const AIceRunGameMode* Mode, float U)
{
	DrawPage(Mode, U);
}

void AIceRunHUD::DrawPage(const AIceRunGameMode* Mode, float U)
{
	UFont* Large = GEngine->GetLargeFont();
	UFont* Medium = GEngine->GetMediumFont();
	const AIceRunGameMode::FMenuPage& Page = Mode->Page();
	const float W = Canvas->ClipX, H = Canvas->ClipY;
	// The list on the left, the story and tables on the right; the skater turns in the gap.
	const float LeftX = W * .035f, LeftW = W * .36f, RightX = W * .62f, RightW = W * .345f;
	Panel(0.f, 0.f, LeftX + LeftW + 24.f * U, H, FLinearColor(.01f, .02f, .04f, .72f));
	Panel(RightX - 24.f * U, 0.f, W - RightX + 24.f * U, H, FLinearColor(.01f, .02f, .04f, .55f));
	// The page's mode colour (game/modes.ts): an edge down the list, a rule under the title, the focus and the headings.
	const FLinearColor Tint = Page.Accent.A > 0.f ? FLinearColor(Page.Accent.R, Page.Accent.G, Page.Accent.B, 1.f) : Champagne;
	if (Page.Accent.A > 0.f)
	{
		Panel(0.f, 0.f, 5.f * U, H, FLinearColor(Tint.R, Tint.G, Tint.B, .9f));
		Panel(RightX - 24.f * U, 0.f, 2.f * U, H, FLinearColor(Tint.R, Tint.G, Tint.B, .35f));
	}
	float Y = H * .07f;
	if (!Page.Kicker.IsEmpty())
	{
		// Small capitals, spaced, over the title.
		FString Spaced;
		for (const TCHAR C : Page.Kicker) { Spaced.AppendChar(C); Spaced.AppendChar(TEXT(' ')); }
		Line(Spaced.TrimEnd(), LeftX, Y, Tint, .72f * U, Medium);
		Y += 2.f * U;
	}
	Line(Page.Title, LeftX, Y, Ink, 1.7f * U, Large);
	Panel(LeftX, Y + 2.f * U, 64.f * U, 2.f * U, Tint);
	Y += 10.f * U;
	Paragraph(Page.Subtitle, LeftX, Y, LeftW, Tint, .95f * U, Medium);
	Y += 14.f * U;
	// The list scrolls to keep the focus in view.
	const float RowH = 31.f * U;
	const float ListTop = Y, ListBottom = H * .74f;
	const int32 Fits = FMath::Max(1, int32((ListBottom - ListTop) / RowH));
	const int32 Focus = Mode->MenuIndex();
	const int32 First = FMath::Clamp(Focus - Fits / 2, 0, FMath::Max(0, Page.Items.Num() - Fits));
	for (int32 I = First; I < Page.Items.Num() && I < First + Fits; ++I)
	{
		const AIceRunGameMode::FMenuItem& Item = Page.Items[I];
		float RY = ListTop + (I - First) * RowH;
		if (Item.bHeader)
		{
			float HY = RY + 8.f * U;
			Line(Item.Label.ToUpper(), LeftX, HY, Tint, .8f * U, Medium);
			Panel(LeftX, RY + RowH - 6.f * U, LeftW, 1.f * U, FLinearColor(Tint.R, Tint.G, Tint.B, .25f));
			continue;
		}
		const bool bAt = I == Focus;
		if (bAt)
		{
			Panel(LeftX - 12.f * U, RY - 3.f * U, LeftW + 24.f * U, RowH - 2.f * U, FLinearColor(Tint.R, Tint.G, Tint.B, .22f));
			Panel(LeftX - 12.f * U, RY - 3.f * U, 3.f * U, RowH - 2.f * U, Tint);
		}
		float X = LeftX;
		if (Item.Chip.A > 0.f)
		{
			Panel(X, RY + 2.f * U, 18.f * U, 18.f * U, FLinearColor(Item.Chip.R, Item.Chip.G, Item.Chip.B, 1.f));
			X += 26.f * U;
		}
		const FLinearColor Colour = !Item.bEnabled ? FLinearColor(.5f, .55f, .6f, 1.f) : bAt ? Ink : Soft;
		float LY = RY;
		Line(Item.Label, X, LY, Colour, 1.02f * U, Medium);
		if (Item.Meter >= 0.f)
		{
			// A stat bar across the middle of the row: 50 is the reference skater, marked.
			const float BX = LeftX + LeftW * .42f, BW = LeftW * .42f, BY = RY + RowH * .42f;
			Panel(BX, BY, BW, 5.f * U, FLinearColor(.19f, .26f, .31f, .9f));
			Panel(BX, BY, BW * FMath::Clamp(Item.Meter, 0.f, 1.f), 5.f * U, FLinearColor(Tint.R, Tint.G, Tint.B, bAt ? 1.f : .8f));
			Panel(BX + BW * .5f - .5f * U, BY - 3.f * U, 1.f * U, 11.f * U, FLinearColor(1.f, 1.f, 1.f, .45f));
		}
		if (!Item.Value.IsEmpty())
		{
			float VW = 0.f, VH = 0.f;
			Canvas->StrLen(Medium, Item.Value, VW, VH);
			float VY = RY + 2.f * U;
			Line(Item.Value, LeftX + LeftW - VW * .9f * U, VY, Item.bEnabled ? Champagne : FLinearColor(.5f, .55f, .6f, 1.f), .9f * U, Medium);
		}
	}
	if (First > 0)
	{
		float AY = ListTop - 18.f * U;
		Line(TEXT("▲"), LeftX + LeftW * .5f, AY, Soft, .8f * U, Medium);
	}
	if (First + Fits < Page.Items.Num())
	{
		float AY = ListTop + Fits * RowH;
		Line(TEXT("▼"), LeftX + LeftW * .5f, AY, Soft, .8f * U, Medium);
	}
	// The focused line's words, under the list.
	float DY = H * .77f;
	if (Page.Items.IsValidIndex(Focus))
	{
		Paragraph(Page.Items[Focus].Detail, LeftX, DY, LeftW, Soft, .9f * U, Medium);
	}
	float KY = H - 34.f * U;
	Line(TEXT("A / Enter chooses   ·   ◀ ▶ changes   ·   B / Esc back"), LeftX, KY, FLinearColor(.6f, .66f, .72f, 1.f), .8f * U, Medium);
	// The right side: the story, then notes, then a table.
	float SY = H * .07f;
	if (!Page.Story.IsEmpty())
	{
		Paragraph(Page.Story, RightX, SY, RightW, Ink, .95f * U, Medium);
		SY += 12.f * U;
	}
	for (const FString& Note : Page.Notes)
	{
		Paragraph(Note, RightX, SY, RightW, Champagne, .9f * U, Medium);
		SY += 4.f * U;
	}
	if (Page.Strip.Bars > 0 && Page.Strip.Seconds > 0.0)
	{
		// Room above the band for the names that sit over it.
		SY += 26.f * U;
		Strip(Page.Strip, Mode->MenuIndex() - Page.Strip.FirstCueItem, RightX, SY, RightW, U);
	}
	if (!Page.RowsTitle.IsEmpty() && Page.Rows.Num() > 0)
	{
		SY += 14.f * U;
		Line(Page.RowsTitle.ToUpper(), RightX, SY, Tint, .8f * U, Medium);
		for (const AIceRunGameMode::FMenuRow& Row : Page.Rows)
		{
			if (SY > H - 60.f * U)
			{
				break;
			}
			const FLinearColor C = Row.bYou ? Champagne : Soft;
			float RY = SY;
			Line(Row.Left, RightX, RY, C, .9f * U, Medium);
			float MY = SY;
			Line(Row.Middle, RightX + 34.f * U, MY, C, .9f * U, Medium);
			if (!Row.Right.IsEmpty())
			{
				float RW = 0.f, RH = 0.f;
				Canvas->StrLen(Medium, Row.Right, RW, RH);
				float TY = SY;
				Line(Row.Right, RightX + RightW - RW * .9f * U, TY, C, .9f * U, Medium);
			}
			SY = FMath::Max(RY, MY);
		}
	}
}

void AIceRunHUD::Strip(const AIceRunGameMode::FMenuStrip& S, int32 Focused, float X, float& Y, float W, float U)
{
	// main.gd timeline_strip: the program's seconds across, a tick per bar (taller each phrase), the half-time line, a block per element.
	UFont* Medium = GEngine->GetMediumFont();
	const float Top = Y, Band = 40.f * U;
	auto XOf = [&](double T) { return X + float(FMath::Clamp(T / S.Seconds, 0.0, 1.0)) * W; };
	Panel(X, Top, W, Band, FLinearColor(.04f, .08f, .12f, .9f));
	const float Half = XOf(S.Seconds * .5);
	Panel(Half - .5f * U, Top - 4.f * U, 1.f * U, Band + 8.f * U, FLinearColor(.86f, .76f, .58f, .5f));
	for (int32 B = 0; B <= S.Bars; ++B)
	{
		const bool bPhrase = B % S.BarsPerPhrase == 0;
		const float BX = XOf(S.Offset + B * S.BarSeconds);
		const float From = bPhrase ? 0.f : Band * .6f;
		Panel(BX, Top + From, (bPhrase ? 2.f : 1.f) * U, Band - From, FLinearColor(1.f, 1.f, 1.f, bPhrase ? .35f : .12f));
	}
	const FLinearColor Asked = S.bOk ? FLinearColor(.62f, .85f, .77f, 1.f) : FLinearColor(.94f, .54f, .48f, 1.f);
	const float BarW = FMath::Max(4.f * U, XOf(S.BarSeconds) - X - 2.f * U);
	for (int32 I = 0; I < S.Cues.Num(); ++I)
	{
		const AIceRunGameMode::FMenuStrip::FCue& C = S.Cues[I];
		const float CX = XOf(C.At);
		if (I == Focused)
		{
			Panel(CX - 2.f * U, Top + 2.f * U, BarW + 4.f * U, Band - 4.f * U, FLinearColor(1.f, 1.f, 1.f, .9f));
		}
		Panel(CX, Top + 4.f * U, BarW, Band - 8.f * U, C.bRequired ? Asked : Champagne);
		// Names alternate above and below the band so neighbours two bars apart stay readable.
		float TY = I % 2 == 0 ? Top + Band + 3.f * U : Top - 18.f * U;
		Line(C.Title.Len() > 16 ? C.Title.Left(15) + TEXT("…") : C.Title, CX, TY, I == Focused ? Ink : Soft, .7f * U, Medium);
	}
	Y = Top + Band + 26.f * U;
}

void AIceRunHUD::Paragraph(const FString& Text, float X, float& Y, float Width, const FLinearColor& Color, float Scale, UFont* Font)
{
	// Word-wrapped to Width, line by line; the engine's coaching runs to a sentence or three.
	TArray<FString> Paragraphs;
	Text.ParseIntoArray(Paragraphs, TEXT("\n"), false);
	for (const FString& P : Paragraphs)
	{
		TArray<FString> Words;
		P.ParseIntoArrayWS(Words);
		FString Current;
		for (const FString& Word : Words)
		{
			const FString Next = Current.IsEmpty() ? Word : Current + TEXT(" ") + Word;
			float W = 0.f, H = 0.f;
			Canvas->StrLen(Font, Next, W, H);
			if (W * Scale > Width && !Current.IsEmpty())
			{
				Line(Current, X, Y, Color, Scale, Font);
				Current = Word;
			}
			else
			{
				Current = Next;
			}
		}
		Line(Current, X, Y, Color, Scale, Font);
	}
}

void AIceRunHUD::DrawHUD()
{
	Super::DrawHUD();
	const AIceRunGameMode* Mode = GetWorld() ? GetWorld()->GetAuthGameMode<AIceRunGameMode>() : nullptr;
	if (!Mode || !Canvas)
	{
		return;
	}
	UFont* Large = GEngine->GetLargeFont();
	UFont* Medium = GEngine->GetMediumFont();
	const float U = Canvas->ClipY / 900.f;
	const float Margin = 36.f * U;
	const FIceFrame& F = Mode->Frame();

	float Y = Margin;
	if (!F.bValid)
	{
		Line(Mode->Faulted() ? TEXT("The skating engine stopped.") : TEXT("Starting Ice Lab…"), Margin, Y, Ink, 1.6f * U, Large);
		Paragraph(Mode->Notice(), Margin, Y, Canvas->ClipX - 2 * Margin, Warning, 1.1f * U, Medium);
		return;
	}
	if (Mode->InstantReplay().Active())
	{
		// The replay has the whole screen, over a menu if it was started from one.
		DrawReplay(Mode, U);
		return;
	}
	if (Mode->PhotoMode())
	{
		// main.gd photo mode: a clean frame, with only the toast (the controls, then what was saved), centred at the top.
		const FString Toast = Mode->PhotoToast();
		if (!Toast.IsEmpty())
		{
			const float Scale = 1.0f * U;
			float W = 0.f, H = 0.f;
			Canvas->StrLen(Medium, Toast, W, H);
			FCanvasTextItem Item(FVector2D((Canvas->ClipX - W * Scale) * .5f, 40.f * U), FText::FromString(Toast), Medium, Ink);
			Item.Scale = FVector2D(Scale, Scale);
			Item.bOutlined = true;
			Item.OutlineColor = FLinearColor(0.03f, 0.06f, 0.1f, .9f);
			Canvas->DrawItem(Item);
		}
		return;
	}
	if (Mode->Paused())
	{
		// A menu page is the whole screen's words; the skating readouts wait underneath.
		DrawPage(Mode, U);
		return;
	}
	FVector CeremonyFocus;
	if (Mode->PodiumFocus(CeremonyFocus))
	{
		// Kiss & Cry and the podium own the whole frame: no gameplay meters or balance bar over the athletes.
		ResultReveal(Mode, U);
		return;
	}
	const FIceState& S = F.State;
	const TSharedPtr<FJsonObject>& Raw = F.Raw;

	// Top left: the move and the speed, the edges, the technical running total.
	// game/easy.ts: a run laid with Easy mode says so beside the speed (main.gd's move line).
	bool bRunEasy = false;
	const bool bEasyRun = Raw.IsValid() && Raw->TryGetBoolField(TEXT("easy"), bRunEasy) && bRunEasy;
	FString Move = FString::Printf(TEXT("%s   ·   %.1f m/s%s"), *F.MoveLabel, S.Vel.Size(), bEasyRun ? TEXT("   ·   EASY") : TEXT(""));
	bool bFootChange = false;
	if (Raw->TryGetBoolField(TEXT("footChange"), bFootChange) && bFootChange)
	{
		Move += TEXT("   ·   FOOT CHANGE!");
	}
	if (!F.Combo.IsEmpty())
	{
		Move += FString::Printf(TEXT("   ·   COMBINATION %s"), *F.Combo);
	}
	FString Technical = FString::Printf(TEXT("Jump TES %.2f"), F.Technical);
	if (F.SpinLevel >= 0)
	{
		Technical += FString::Printf(TEXT("   ·   Last spin: level %s"), F.SpinLevel > 0 ? *FString::FromInt(F.SpinLevel) : TEXT("B"));
	}
	const TSharedPtr<FJsonObject> Routine = Obj(Raw, TEXT("routine"));
	const TSharedPtr<FJsonObject> Pcs = Obj(Routine, TEXT("pcsScore"));
	if (Pcs.IsValid())
	{
		Technical += FString::Printf(TEXT("   ·   PCS %.2f"), Num(Pcs, TEXT("total")));
	}
	const TSharedPtr<FJsonObject> Pairs = Obj(Raw, TEXT("pairs"));
	if (Pairs.IsValid())
	{
		// main.gd: the pairs score and how much of it you skated in unison.
		Technical = FString::Printf(TEXT("Pairs %d   ·   unison %.0f%%"), int32(Num(Pairs, TEXT("score"))), Num(Pairs, TEXT("sync")) * 100.0);
	}
	FString LastJump;
	const TSharedPtr<FJsonObject> Landed = Obj(Raw, TEXT("jump"));
	if (Landed.IsValid())
	{
		bool bClean = false;
		Landed->TryGetBoolField(TEXT("clean"), bClean);
		LastJump = FString::Printf(TEXT("Last jump: %s, %.2f rev, %s"), *Str(Landed, TEXT("kind")), Num(Landed, TEXT("rotations")), bClean ? TEXT("clean") : TEXT("not clean"));
	}
	// broadcast.gd plate() (0c007e0): the readout sits on an ink plate, as YOUR LINE does, so the
	// boards' rail and bright ice never run through the spin level or the scores. Measured, then drawn.
	{
		const float Top = Y;
		float Height = 0.f;
		MeasuredRight = Margin;
		for (const bool bDraw : {false, true})
		{
			bMeasuring = !bDraw;
			if (bDraw)
			{
				const float PlateX = Margin - ReadoutInset * U, PlateW = MeasuredRight - Margin + 2.f * ReadoutInset * U;
				Panel(PlateX, Top - 10.f * U, PlateW, Height + 18.f * U, ReadoutPlate);
				Panel(PlateX, Top - 10.f * U, PlateW, 2.f * U, ReadoutEdge);
			}
			Y = Top;
			Line(Move, Margin, Y, Ink, 1.25f * U, Large);
			Line(FString::Printf(TEXT("Left %s   ·   Right %s"), *F.Edge[0], *F.Edge[1]), Margin, Y, Soft, 1.05f * U, Medium);
			Line(Technical, Margin, Y, Champagne, 1.05f * U, Medium);
			Meters(F, Margin, Y, U);
			Line(LastJump, Margin, Y, Soft, .95f * U, Medium);
			Height = Y - Top;
		}
		bMeasuring = false;
	}

	// Top right: what is being skated, on what, through which camera, and the clock.
	{
		const FString Setup = Mode->Setup().IsEmpty() ? FString(TEXT("Original schemes")) : Mode->Setup();
		bool bChallenge = false;
		if (Pairs.IsValid()) Pairs->TryGetBoolField(TEXT("challenge"), bChallenge);
		const double Seconds = Routine.IsValid() ? Num(Routine, TEXT("seconds")) : bChallenge ? Num(Pairs, TEXT("seconds")) : F.Elapsed;
		const FString Right = FString::Printf(TEXT("%s   ·   %s   ·   %s camera   ·   %s"), *F.Mode, *Setup, *Mode->CameraName(), *Clock(Seconds));
		float W = 0.f, H = 0.f;
		Canvas->StrLen(Medium, Right, W, H);
		float RY = Margin;
		Line(Right, Canvas->ClipX - Margin - W * 1.05f * U, RY, Soft, 1.05f * U, Medium);
	}

	// Bottom: the coach line for this mode, as main.gd update_hud chooses it.
	FString Title, Tip, Progress, Cue;
	const TSharedPtr<FJsonObject> Result = Obj(Raw, TEXT("result"));
	if (F.bFinished && Result.IsValid())
	{
		Title = Str(Result, TEXT("title"));
		Tip = Str(Result, TEXT("detail"));
		const FString BodyNote = Str(Result, TEXT("body"));
		if (!BodyNote.IsEmpty())
		{
			Tip += TEXT("\n") + BodyNote;
		}
		Progress = TEXT("R to skate again   ·   M for another mode");
	}
	else if (Routine.IsValid())
	{
		const TArray<TSharedPtr<FJsonValue>>* Sequence = nullptr;
		const int32 Index = int32(Num(Routine, TEXT("index")));
		const int32 Count = Routine->TryGetArrayField(TEXT("sequence"), Sequence) ? Sequence->Num() : 0;
		if (Index < Count)
		{
			Title = Mode->ElementTitle((*Sequence)[Index]->AsString());
			Tip = Str(Routine, TEXT("how"));
			Progress = FString::Printf(TEXT("%02d / %02d    ·    %s"), Index + 1, Count, *Str(Routine, TEXT("title")));
			// On its music: when this element's bar comes round, and how the last one went (main.gd cue_line; shown, not scored).
			const TArray<TSharedPtr<FJsonValue>>* Cues = nullptr;
			if (Routine->TryGetArrayField(TEXT("cues"), Cues) && Cues->IsValidIndex(Index))
			{
				const TSharedPtr<FJsonObject> Next = (*Cues)[Index]->AsObject();
				const double Elapsed = Num(Routine, TEXT("elapsed"));
				const double Wait = Num(Next, TEXT("at")) - Elapsed;
				Cue = Wait > .5 ? FString::Printf(TEXT("♪  Your bar in %d s"), FMath::CeilToInt32(Wait))
					: Elapsed <= Num(Next, TEXT("late")) ? FString(TEXT("♪  Your bar is now")) : FString(TEXT("♪  Past your bar"));
				const FString Last = Index > 0 ? Str((*Cues)[Index - 1]->AsObject(), TEXT("result")) : FString();
				const TCHAR* Said = Last == TEXT("on") ? TEXT("on the music") : Last == TEXT("early") ? TEXT("early") : Last == TEXT("late") ? TEXT("late") : nullptr;
				if (Said)
				{
					Cue += FString::Printf(TEXT("   ·   last: %s"), Said);
				}
			}
		}
		else
		{
			Title = TEXT("Program skated");
			Tip = TEXT("Skate it out to the end of the music.");
		}
	}
	else if (F.Mode == TEXT("pairs") && Pairs.IsValid())
	{
		// main.gd update_hud: the phrase, its hint, where you are in it, and what your partner says.
		Title = Str(Pairs, TEXT("title"));
		Tip = Str(Pairs, TEXT("hint"));
		Progress = FString::Printf(TEXT("%s   ·   phrase %d / %d"), *Str(Pairs, TEXT("status")), FMath::Min(int32(Num(Pairs, TEXT("phrase"))) + 1, int32(Num(Pairs, TEXT("phrases")))), int32(Num(Pairs, TEXT("phrases"))));
		Cue = Str(Pairs, TEXT("message"));
	}
	else if (F.Mode == TEXT("rookie"))
	{
		const TSharedPtr<FJsonObject> Rookie = Obj(Raw, TEXT("rookie"));
		Title = Str(Rookie, TEXT("title"));
		// main.gd update_hud: the rings' colours explained, and what the next gate asks for.
		Tip = Str(Rookie, TEXT("hint")) + TEXT("\nBlue ring: carve · amber ring: jump.");
		const int32 GateIndex = int32(Num(Rookie, TEXT("index")));
		bool bJumpGate = false;
		const TSharedPtr<FJsonObject> RookieTarget = Obj(Rookie, TEXT("target"));
		if (RookieTarget.IsValid()) RookieTarget->TryGetBoolField(TEXT("jump"), bJumpGate);
		const TCHAR* GateLabel = GateIndex >= 8 ? TEXT("COURSE COMPLETE") : bJumpGate ? TEXT("JUMP GATE") : TEXT("CARVE GATE");
		Progress = FString::Printf(TEXT("%d / 8 gates · %d clean\nNEXT · %s"), GateIndex, int32(Num(Rookie, TEXT("cleared"))), GateLabel);
	}
	else if (F.Mode == TEXT("timed"))
	{
		const TSharedPtr<FJsonObject> Run = Obj(Raw, TEXT("run"));
		Title = TEXT("Follow the lights");
		Tip = TEXT("Carve toward the next marker. Push through the curve and keep your line.");
		Progress = FString::Printf(TEXT("%d lights · %d points"), int32(Num(Run, TEXT("collected"))), int32(Num(Run, TEXT("score"))));
	}
	else if (F.Mode == TEXT("circuit"))
	{
		const TSharedPtr<FJsonObject> Circuit = Obj(Raw, TEXT("circuit"));
		const double Charge = Num(Circuit, TEXT("charge"), 25.0);
		bool bOverload = false;
		if (Circuit.IsValid()) Circuit->TryGetBoolField(TEXT("overloaded"), bOverload);
		Title = Str(Circuit, TEXT("title"));
		Tip = Str(Circuit, TEXT("hint"));
		Progress = FString::Printf(TEXT("BUS CHARGE %.0f%%%s   ·   %d / %d nodes   ·   %d pts"),
			Charge,
			bOverload ? TEXT("  ⚡ VOLTAGE OVERLOAD") : TEXT(""),
			int32(Num(Circuit, TEXT("cleared"))),
			FMath::Max(8, int32(Num(Circuit, TEXT("total"), 8.0))),
			int32(Num(Circuit, TEXT("score"))));
		Cue = Str(Circuit, TEXT("message"));
	}
	else if (F.Mode == TEXT("floating"))
	{
		// game/floating.ts: beacons reached, the slope she is on, the tilt, and the best on this machine.
		const TSharedPtr<FJsonObject> Floating = Obj(Raw, TEXT("floating"));
		const double Best = Mode ? Mode->FloatingBestTime() : 0.0;
		Title = Str(Floating, TEXT("title"));
		Tip = Str(Floating, TEXT("hint"));
		Progress = FString::Printf(TEXT("Beacons %d / %d   ·   %s   ·   tilt %.1f°%s"),
			FMath::Min(int32(Num(Floating, TEXT("index"))), int32(Num(Floating, TEXT("total"), 8.0))),
			int32(Num(Floating, TEXT("total"), 8.0)),
			*Str(Floating, TEXT("slope")),
			FMath::RadiansToDegrees(Num(Floating, TEXT("angle"))),
			Best > 0.0 ? *FString::Printf(TEXT("   ·   best %.1f s%s"), Best, Mode->FloatingBestEasy() ? TEXT(" (Easy)") : TEXT("")) : TEXT(""));
	}
	else if (F.Mode == TEXT("carvefeel"))
	{
		// game/carvefeel.ts: the stage, the edge it asks for, the drift, the share on edge and the time left.
		const TSharedPtr<FJsonObject> Carve = Obj(Raw, TEXT("carve"));
		Title = Str(Carve, TEXT("title"));
		Tip = Str(Carve, TEXT("hint"));
		Progress = FString::Printf(TEXT("Stage %d / 3   ·   %s   ·   RMS %.2f m   ·   on edge %d%%   ·   %.1f s left"),
			FMath::Min(int32(Num(Carve, TEXT("stage"))) + 1, 3),
			*Str(Carve, TEXT("requiredEdge")),
			Num(Carve, TEXT("rms")),
			FMath::RoundToInt32(Num(Carve, TEXT("edgeShare")) * 100.0),
			FMath::Max(0.0, Num(Carve, TEXT("seconds"), 30.0)));   // game/carvefeel.ts: the time left already
	}
	else if (F.Mode == TEXT("aurora"))
	{
		const TSharedPtr<FJsonObject> Aurora = Obj(Raw, TEXT("aurora"));
		const FString RefName = Str(Aurora, TEXT("reference"));
		Title = Str(Aurora, TEXT("title"));
		Tip = Str(Aurora, TEXT("hint"));
		Progress = FString::Printf(TEXT("%d / %d star gates   ·   %d pts   ·   %s"),
			int32(Num(Aurora, TEXT("cleared"))),
			FMath::Max(8, int32(Num(Aurora, TEXT("total"), 8.0))),
			int32(Num(Aurora, TEXT("score"))),
			RefName.IsEmpty() ? TEXT("Constellation partner") : *RefName);
		Cue = Str(Aurora, TEXT("message"));
	}
	else if (F.Mode == TEXT("free"))
	{
		const TSharedPtr<FJsonObject> Lesson = Obj(Raw, TEXT("lesson"));
		Title = Str(Lesson, TEXT("title"));
		Tip = Str(Lesson, TEXT("hint"));
		int32 Learned = 0;
		const TArray<TSharedPtr<FJsonValue>>* Done = nullptr;
		if (Lesson.IsValid() && Lesson->TryGetArrayField(TEXT("done"), Done))
		{
			for (const TSharedPtr<FJsonValue>& D : *Done)
			{
				Learned += D->AsBool() ? 1 : 0;
			}
		}
		Progress = FString::Printf(TEXT("%02d / 07  practice elements"), Learned);
		const TSharedPtr<FJsonObject> GhostObj = Obj(Raw, TEXT("ghost"));
		if (GhostObj.IsValid())
		{
			Cue = FString::Printf(TEXT("AI Ghost  ·  %s"), *Str(GhostObj, TEXT("name")));
		}
	}
	if (S.bFallen && !F.bFinished)
	{
		Title = TEXT("Find your feet.");
		Tip = TEXT("A fall is part of skating. ") + F.Recover;
	}
	const float Width = FMath::Min(Canvas->ClipX * .34f, 520.f * U);
	const TSharedPtr<FJsonObject> Tutorial = Obj(Raw, TEXT("tutorial"));
	if (Tutorial.IsValid() && !F.bFinished)
	{
		TutorialCard(Tutorial, U);
	}
	else if (!Title.IsEmpty() || !Tip.IsEmpty() || !Progress.IsEmpty() || !Cue.IsEmpty())
	{
		// Measure first, then paint a translucent scrim so bottom-left coach/routine text stays legible over bright ice.
		float Height = 0.f;
		for (const bool bDraw : {false, true})
		{
			bMeasuring = !bDraw;
			const float Top = bDraw ? Canvas->ClipY - Margin - 40.f * U - Height : 0.f;
			if (bDraw)
			{
				Panel(Margin - 14.f * U, Top - 12.f * U, Width + 28.f * U, Height + 20.f * U, FLinearColor(.02f, .04f, .07f, .72f));
				Panel(Margin - 14.f * U, Top - 12.f * U, Width + 28.f * U, 2.f * U, Champagne);
			}
			float BY = Top;
			Line(Title, Margin, BY, Ink, 1.3f * U, Large);
			Paragraph(Tip, Margin, BY, Width, Soft, 1.0f * U, Medium);
			// Line by line, keeping each line's own spacing (the rookie's "NEXT ·" sits under its count).
			TArray<FString> ProgressLines;
			Progress.ParseIntoArray(ProgressLines, TEXT("\n"), false);
			for (const FString& ProgressLine : ProgressLines)
			{
				Line(ProgressLine, Margin, BY, Champagne, .95f * U, Medium);
			}
			Line(Cue, Margin, BY, Ink, .95f * U, Medium);
			Height = BY - Top;
		}
		bMeasuring = false;
	}

	// game/choreo.ts names each animation as it begins (an exit, a fall, a rise, the bow): a caption above the balance meter.
	if (Mode->CaptionLeft() > 0.0 && !Mode->Caption().IsEmpty())
	{
		const float Fade = FMath::Clamp(float(Mode->CaptionLeft()) / .5f, 0.f, 1.f);
		float CW = 0.f, CH = 0.f;
		Canvas->StrLen(Medium, Mode->Caption(), CW, CH);
		float CY = Canvas->ClipY - 104.f * U;
		Line(Mode->Caption(), (Canvas->ClipX - CW * .85f * U) * .5f, CY, FLinearColor(Champagne.R, Champagne.G, Champagne.B, Fade), .85f * U, Medium);
	}
	const TSharedPtr<FJsonObject>* IntroObj = nullptr;
	if (Raw.IsValid() && Raw->TryGetObjectField(TEXT("intro"), IntroObj) && IntroObj->IsValid())
	{
		const TSharedPtr<FJsonObject> Who = Obj(Raw, TEXT("who"));
		const TSharedPtr<FJsonObject> IntroRoutine = Obj(Raw, TEXT("routine"));
		const FString SkaterTitle = Who.IsValid() && !Str(Who, TEXT("name")).IsEmpty() ? Str(Who, TEXT("name")) : TEXT("Your career skater");
		const FString ProgramDetail = IntroRoutine.IsValid() && !Str(IntroRoutine, TEXT("title")).IsEmpty() ? Str(IntroRoutine, TEXT("title")) : TEXT("Your program");
		const FString Hint = TEXT("A  Begin");
		float TW = 0.f, TH = 0.f, DW = 0.f, DH = 0.f, HW = 0.f, HH = 0.f;
		Canvas->StrLen(Large, SkaterTitle, TW, TH);
		Canvas->StrLen(Medium, ProgramDetail, DW, DH);
		Canvas->StrLen(Medium, Hint, HW, HH);
		const float PW = FMath::Max(360.f * U, FMath::Max(TW * 1.25f, FMath::Max(DW * .85f, HW * .75f)) * U + 44.f * U);
		const float PH = (TH * 1.25f + DH * .85f + HH * .75f) * 1.15f * U + 28.f * U;
		const float PX = (Canvas->ClipX - PW) * .5f, PY = 96.f * U;
		Panel(PX, PY, PW, PH, FLinearColor(.035f, .065f, .10f, .9f));
		Panel(PX, PY, PW, 2.f * U, Champagne);
		float AY = PY + 12.f * U;
		Line(SkaterTitle, PX + 22.f * U, AY, Champagne, 1.25f * U, Large);
		Line(ProgramDetail, PX + 22.f * U, AY, Ink, .85f * U, Medium);
		Line(Hint, PX + 22.f * U, AY, Soft, .75f * U, Medium);
	}
	// main.gd's broadcast plate: TAKE THE ICE, CLEAN LANDING, FIND YOUR EDGE, for three and a half seconds.
	else if (Mode->AnnouncementLeft() > 0.0 && !Mode->AnnouncementTitle().IsEmpty())
	{
		const float Fade = FMath::Clamp(float(Mode->AnnouncementLeft()) / .4f, 0.f, 1.f);
		// Sized to its words: a title and a detail line, with a margin round them.
		float TW = 0.f, TH = 0.f, DW = 0.f, DH = 0.f;
		Canvas->StrLen(Large, Mode->AnnouncementTitle(), TW, TH);
		Canvas->StrLen(Medium, Mode->AnnouncementDetail(), DW, DH);
		const float PW = FMath::Max(360.f * U, FMath::Max(TW * 1.25f, DW * .85f) * U + 44.f * U);
		const float PH = (TH * 1.25f + DH * .85f) * 1.15f * U + 24.f * U;
		const float PX = (Canvas->ClipX - PW) * .5f, PY = 96.f * U;
		Panel(PX, PY, PW, PH, FLinearColor(.035f, .065f, .10f, .9f * Fade));
		Panel(PX, PY, PW, 2.f * U, FLinearColor(Champagne.R, Champagne.G, Champagne.B, Fade));
		float AY = PY + 12.f * U;
		Line(Mode->AnnouncementTitle(), PX + 22.f * U, AY, FLinearColor(Champagne.R, Champagne.G, Champagne.B, Fade), 1.25f * U, Large);
		Line(Mode->AnnouncementDetail(), PX + 22.f * U, AY, FLinearColor(Ink.R, Ink.G, Ink.B, Fade), .85f * U, Medium);
		// The judges' marks: a tile each, green above zero, red below, brighter the further.
		const TArray<double>& Marks = Mode->AnnouncementPanel();
		for (int32 J = 0; J < Marks.Num(); ++J)
		{
			const double G = FMath::Clamp(Marks[J] / 5.0, -1.0, 1.0);
			const FLinearColor C = G >= 0.0 ? FLinearColor(.25f, .55f + .4f * float(G), .38f, Fade) : FLinearColor(.6f + .35f * float(-G), .22f, .2f, Fade);
			const float TX = PX + 22.f * U + J * 30.f * U, TY = PY + PH + 6.f * U;
			Panel(TX, TY, 26.f * U, 20.f * U, C);
			float NY = TY + 2.f * U;
			Line(FString::Printf(TEXT("%+.0f"), Marks[J]), TX + 4.f * U, NY, FLinearColor(1.f, 1.f, 1.f, Fade), .65f * U, Medium);
		}
	}
	const TSharedPtr<FJsonObject> PilotPad = Obj(Raw, TEXT("pilotPad"));
	if (PilotPad.IsValid()) ComputerPad(PilotPad, U);
	const TSharedPtr<FJsonObject> CommentaryCue = Obj(Raw, TEXT("commentary"));
	if (CommentaryCue.IsValid()) Commentary(CommentaryCue, U);
	ElementCard(Raw, U);
	float NY = Canvas->ClipY - Margin - 20.f * U;
	if (!Mode->Notice().IsEmpty())
	{
		float NoteY = Canvas->ClipY - Margin - 190.f * U;
		Paragraph(Mode->Notice(), Margin, NoteY, Width, Mode->Faulted() ? Warning : Soft, .95f * U, Medium);
	}
	if (Mode->InstantReplay().ReadyLeft() > 0.0 && !F.bFinished)
	{
		// broadcast.gd: a clean landing's highlight is ready, for a few seconds.
		const float RW = 312.f * U, RX = Canvas->ClipX - RW - 32.f * U, RY = 76.f * U;
		Panel(RX, RY, RW, 30.f * U, FLinearColor(.02f, .03f, .05f, .82f));
		Panel(RX, RY, RW, 2.f * U, Champagne);
		float TY = RY + 7.f * U;
		Line(TEXT("HIGHLIGHT READY  ·  PRESS F9 FOR REPLAY"), RX + 12.f * U, TY, Champagne, .72f * U, Medium);
	}
	const FString Keys = TEXT("Esc / Menu: lessons and more  ·  Tab setup  ·  M mode  ·  R restart  ·  V camera  ·  F9 instant replay  ·  F11 fullscreen");
	float W = 0.f, H = 0.f;
	Canvas->StrLen(Medium, Keys, W, H);
	Line(Keys, Canvas->ClipX - Margin - W * .85f * U, NY, FLinearColor(.6f, .66f, .72f, 1.f), .85f * U, Medium);
	BalanceMeter(Obj(Raw, TEXT("balance")), Obj(Raw, TEXT("steady")), U);
	RinkMap(Mode, F, U);
}

void AIceRunHUD::ElementCard(const TSharedPtr<FJsonObject>& Raw, float U)
{
	// broadcast.gd's element card. Every number was read from the solver by the bridge; the style words are authored (game/elementstats.ts STYLE_RULES).
	const TSharedPtr<FJsonObject> Card = Obj(Raw, TEXT("elementCard"));
	if (!Card.IsValid())
	{
		CardKey.Empty();
		return;
	}
	const double Now = GetWorld() ? GetWorld()->GetTimeSeconds() : 0.0;
	const FString Key = FString::Printf(TEXT("%d:%d"), int32(Num(Card, TEXT("id"))), int32(Num(Card, TEXT("tick"))));
	if (Key != CardKey)
	{
		CardKey = Key;
		CardAt = Now;
	}
	const float Slide = .4f, Hold = 8.f;
	const float Age = float(Now - CardAt);
	if (Age >= Hold + 2.f * Slide)
	{
		return;
	}
	const TArray<TSharedPtr<FJsonValue>>* Rows = nullptr;
	const TArray<TSharedPtr<FJsonValue>>* Words = nullptr;
	Card->TryGetArrayField(TEXT("rows"), Rows);
	Card->TryGetArrayField(TEXT("style"), Words);
	const int32 NRows = Rows ? Rows->Num() : 0;
	const bool bWords = Words && Words->Num() > 0;
	UFont* Large = GEngine->GetLargeFont();
	UFont* Medium = GEngine->GetMediumFont();
	float MW = 0.f, MH = 0.f;
	Canvas->StrLen(Medium, TEXT("Ag"), MW, MH);
	const float RowH = (MH * 1.15f + 4.f) * U;
	const float W = 380.f * U, H = 56.f * U + NRows * RowH + (bWords ? MH * U * .85f * 1.15f + 20.f * U : 8.f * U);
	float T = FMath::Clamp(Age / Slide, 0.f, 1.f);
	if (Age > Hold + Slide)
	{
		T = FMath::Clamp((Hold + 2.f * Slide - Age) / Slide, 0.f, 1.f);
	}
	T = 1.f - FMath::Pow(1.f - T, 3.f);
	const float X = Canvas->ClipX - W - 32.f * U + (1.f - T) * (W + 40.f * U);
	const float Y0 = 96.f * U;
	Panel(X, Y0, W, H, FLinearColor(.01f, .02f, .035f, .95f));
	Panel(X, Y0, W, 2.f * U, Champagne);
	float Y = Y0 + 8.f * U;
	Line(Str(Card, TEXT("name")), X + 16.f * U, Y, Champagne, 1.f * U, Large);
	const FString Call = Str(Card, TEXT("call"));
	float CW = 0.f, CH = 0.f;
	Canvas->StrLen(Medium, Call, CW, CH);
	float CY = Y0 + 12.f * U;
	Line(Call, X + W - 16.f * U - CW * 1.f * U, CY, Ink, 1.f * U, Medium);
	Panel(X + 16.f * U, Y0 + 40.f * U, W - 32.f * U, 1.f * U, FLinearColor(.4f, .6f, .7f, .35f));
	Y = Y0 + 48.f * U;
	for (int32 I = 0; I < NRows; ++I)
	{
		const TArray<TSharedPtr<FJsonValue>>* Pair = nullptr;
		if (!(*Rows)[I]->TryGetArray(Pair) || Pair->Num() < 2)
		{
			continue;
		}
		const FString Label = (*Pair)[0]->AsString(), Value = (*Pair)[1]->AsString();
		float VW = 0.f, VH = 0.f, RY = Y;
		Canvas->StrLen(Medium, Value, VW, VH);
		Line(Label, X + 16.f * U, RY, Soft, .75f * U, Medium);
		Line(Value, X + W - 16.f * U - VW * 1.f * U, Y, Ink, 1.f * U, Medium);
		Y += 4.f * U;
	}
	if (bWords)
	{
		float WX = X + 16.f * U;
		for (const TSharedPtr<FJsonValue>& V : *Words)
		{
			const FString Word = V->AsString();
			float TW = 0.f, TH = 0.f;
			Canvas->StrLen(Medium, Word, TW, TH);
			const float ChipW = TW * .85f * U + 14.f * U;
			if (WX + ChipW > X + W - 12.f * U)
			{
				break;
			}
			Panel(WX, Y + 4.f * U, ChipW, MH * U * .85f * 1.15f + 6.f * U, FLinearColor(Champagne.R, Champagne.G, Champagne.B, .18f));
			float WY = Y + 7.f * U;
			Line(Word, WX + 7.f * U, WY, Champagne, .85f * U, Medium);
			WX += ChipW + 6.f * U;
		}
	}
}


void AIceRunHUD::ComputerPad(const TSharedPtr<FJsonObject>& Pad, float U)
{
	if (!Pad.IsValid())
	{
		return;
	}
	UFont* Medium = GEngine->GetMediumFont();
	const float Scale = .82f * U;
	const float Width = FMath::Min(Canvas->ClipX * .30f, 420.f * U);
	auto Wrap = [this, Medium, Scale](const FString& Text, float MaxWidth)
	{
		TArray<FString> Words;
		Text.ParseIntoArray(Words, TEXT(" "), true);
		TArray<FString> Lines;
		FString Current;
		for (const FString& Word : Words)
		{
			const FString Candidate = Current.IsEmpty() ? Word : Current + TEXT(" ") + Word;
			float W = 0.f, H = 0.f;
			Canvas->StrLen(Medium, Candidate, W, H);
			if (!Current.IsEmpty() && W * Scale > MaxWidth)
			{
				if (Lines.Num() + 1 >= 2)
				{
					Lines.Add(Current + TEXT("…"));
					return Lines;
				}
				Lines.Add(Current);
				Current = Word;
			}
			else
			{
				Current = Candidate;
			}
		}
		if (!Current.IsEmpty()) Lines.Add(Current);
		return Lines;
	};
	const TArray<FString> Doing = Wrap(Str(Pad, TEXT("doing")), Width - 32.f * U);
	TArray<FString> Used;
	const TCHAR* const Roles[] = {TEXT("A  push · get up"), TEXT("B  three-turn"), TEXT(""), TEXT("Y  spin"), TEXT(""), TEXT(""), TEXT("LT  left knee"), TEXT("RT  right knee"), TEXT(""), TEXT(""), TEXT("L3  toe · load"), TEXT("R3")};
	const TArray<TSharedPtr<FJsonValue>>* Buttons = nullptr;
	if (Pad->TryGetArrayField(TEXT("buttons"), Buttons))
	{
		for (int32 I : {0, 1, 3, 6, 7, 10, 11})
		{
			if (Buttons->IsValidIndex(I) && (*Buttons)[I]->AsNumber() > .05 && Roles[I][0] != 0) Used.Add(Roles[I]);
		}
	}
	const TArray<TSharedPtr<FJsonValue>>* Axes = nullptr;
	if (Pad->TryGetArrayField(TEXT("axes"), Axes) && Axes->IsValidIndex(0) && FMath::Abs(float((*Axes)[0]->AsNumber())) > .05)
	{
		Used.Insert(TEXT("Sticks  lean"), 0);
	}
	const FString Legend = Used.Num() == 0 ? TEXT("Hands off: the skater glides") : FString::Join(Used, TEXT("   ·   "));
	const TArray<FString> LegendLines = Wrap(Legend, Width - 32.f * U);
	const float Height = (72.f + (Doing.Num() + LegendLines.Num()) * 22.f) * U;
	const float X = Canvas->ClipX - Width - 36.f * U;
	const float Y = Canvas->ClipY - Height - 54.f * U;
	Panel(X, Y, Width, Height, FLinearColor(.035f, .06f, .095f, .97f));
	Panel(X, Y, Width, 4.f * U, FLinearColor(.40f, .82f, .77f, 1.f));
	float At = Y + 18.f * U;
	Line(TEXT("THE COMPUTER'S HANDS  ·  SIMULATION"), X + 16.f * U, At, FLinearColor(.40f, .82f, .77f, 1.f), .68f * U, Medium);
	for (const FString& Text : Doing) Line(Text, X + 16.f * U, At, Ink, Scale, Medium);
	At += 4.f * U;
	for (const FString& Text : LegendLines) Line(Text, X + 16.f * U, At, Used.Num() > 0 ? Ink : Soft, .70f * U, Medium);
}

void AIceRunHUD::Commentary(const TSharedPtr<FJsonObject>& Cue, float U)
{
	if (!Cue.IsValid())
	{
		return;
	}
	const FString Text = Str(Cue, TEXT("text"));
	const float Alpha = FMath::Clamp(float(Num(Cue, TEXT("alpha"), 1.0)), 0.f, 1.f);
	if (Text.IsEmpty() || Alpha <= .02f)
	{
		return;
	}
	UFont* Medium = GEngine->GetMediumFont();
	const float Scale = .78f * U;
	const float SafeLeft = 412.f * U;
	const float SafeRight = Canvas->ClipX - 230.f * U;
	const float Width = FMath::Min(560.f * U, FMath::Max(320.f * U, SafeRight - SafeLeft));
	auto Wrap = [this, Medium, Scale](const FString& Value, float MaxWidth)
	{
		TArray<FString> Words;
		Value.ParseIntoArray(Words, TEXT(" "), true);
		TArray<FString> Lines;
		FString Current;
		for (const FString& Word : Words)
		{
			const FString Candidate = Current.IsEmpty() ? Word : Current + TEXT(" ") + Word;
			float W = 0.f, H = 0.f;
			Canvas->StrLen(Medium, Candidate, W, H);
			if (!Current.IsEmpty() && W * Scale > MaxWidth)
			{
				if (Lines.Num() + 1 >= 2)
				{
					Lines.Add(Current + TEXT("…"));
					return Lines;
				}
				Lines.Add(Current);
				Current = Word;
			}
			else
			{
				Current = Candidate;
			}
		}
		if (!Current.IsEmpty()) Lines.Add(Current);
		return Lines;
	};
	const TArray<FString> Lines = Wrap(Text, Width - 32.f * U);
	if (Lines.Num() == 0)
	{
		return;
	}
	const FString Speaker = Str(Cue, TEXT("speakerName")).IsEmpty() ? TEXT("BOOTH") : Str(Cue, TEXT("speakerName")).ToUpper();
	const FString Role = Str(Cue, TEXT("role")).ToUpper();
	const FString Header = Role.IsEmpty() ? Speaker : Speaker + TEXT("  ·  ") + Role;
	const bool bColour = Str(Cue, TEXT("speaker")) == TEXT("color");
	const FLinearColor Accent = bColour ? FLinearColor(.49f, .77f, .85f, Alpha) : FLinearColor(Champagne.R, Champagne.G, Champagne.B, Alpha);
	const float Height = (28.f + Lines.Num() * 17.f) * U;
	const float X = FMath::Clamp(Canvas->ClipX * .5f - Width * .5f, SafeLeft, FMath::Max(SafeLeft, SafeRight - Width));
	const float Y = FMath::Max(212.f * U, Canvas->ClipY * .65f - Height);
	Panel(X, Y, Width, Height, FLinearColor(.035f, .065f, .10f, .9f * Alpha));
	Panel(X, Y, Width, 2.f * U, Accent);
	float At = Y + 10.f * U;
	Line(Header, X + 16.f * U, At, Accent, .66f * U, Medium);
	for (const FString& LineText : Lines) Line(LineText, X + 16.f * U, At, FLinearColor(Ink.R, Ink.G, Ink.B, Alpha), Scale, Medium);
}

void AIceRunHUD::Bar(float X, float Y, float W, float Fill, const FLinearColor& Color, float U)
{
	if (bMeasuring)
	{
		MeasuredRight = FMath::Max(MeasuredRight, X + W);
	}
	Panel(X, Y, W, 3.f * U, FLinearColor(.19f, .26f, .31f, .9f));
	Panel(X, Y, W * FMath::Clamp(Fill, 0.f, 1.f), 3.f * U, Color);
}

void AIceRunHUD::Stroke(const FVector2D& A, const FVector2D& B, const FLinearColor& Color, float Thickness)
{
	FCanvasLineItem Item(A, B);
	Item.SetColor(Color);
	// Under a pixel and a half, a hairline: a thin quad can fall between pixel rows and vanish.
	Item.LineThickness = Thickness < 1.5f ? 0.f : Thickness;
	Canvas->DrawItem(Item);
}

void AIceRunHUD::Meters(const FIceFrame& F, float X, float& Y, float U)
{
	// main.gd broadcast: the presentation reads the solver; none of these meters alters skating.
	UFont* Medium = GEngine->GetMediumFont();
	const FLinearColor Muted(.62f, .71f, .76f, 1.f);
	const TSharedPtr<FJsonObject> S = Obj(F.Raw, TEXT("state"));
	if (!S.IsValid())
	{
		return;
	}
	Y += 6.f * U;
	const float Label = 54.f * U, Long = 110.f * U, Gap = 30.f * U;
	auto Row = [&](const TCHAR* LeftName, float LeftFill, const FLinearColor& LeftColor, const FString& RightName, float RightFill, const FLinearColor& RightColor)
	{
		float LY = Y - 7.f * U;
		Line(LeftName, X, LY, Muted, .78f * U, Medium);
		Bar(X + Label, Y, Long, LeftFill, LeftColor, U);
		if (!RightName.IsEmpty())
		{
			float RY = Y - 7.f * U;
			const float RX = X + Label + Long + Gap;
			Line(RightName, RX, RY, Muted, .78f * U, Medium);
			Bar(RX + Label, Y, Long, RightFill, RightColor, U);
		}
		Y += 18.f * U;
	};
	// Wind and legs: what the program has left in her (1 is fresh).
	Row(TEXT("WIND"), float(Num(S, TEXT("wind"), 1.0)), Ink, TEXT("LEGS"), float(Num(S, TEXT("legs"), 1.0)), Champagne);
	// Each blade's actual share of the support load.
	Row(TEXT("LEFT"), float(F.State.Blade[0].Weight), Champagne, TEXT("RIGHT"), float(F.State.Blade[1].Weight), Champagne);
	Row(TEXT("KNEE"), float(F.State.Knee), Ink, FString(), 0.f, Ink);
	// The shoulders against the hips (the sim's own twist), left or right of centre by which way they
	// are wound; dim while the feet pivot, when the wind is going nowhere.
	double Twist = 0.0;
	if (S->TryGetNumberField(TEXT("twist"), Twist))
	{
		const bool bHolding = FMath::Abs(Num(S, TEXT("yawDev"))) < 1.5;
		const float Wound = FMath::Clamp(float(Twist / .8), -1.f, 1.f);
		const FLinearColor C = bHolding ? Champagne : Muted;
		float LY = Y - 7.f * U;
		Line(TEXT("COIL"), X, LY, C, .78f * U, Medium);
		const float Mid = X + Label + Long;
		Panel(X + Label, Y, Long * 2.f, 3.f * U, FLinearColor(.19f, .26f, .31f, .9f));
		Panel(FMath::Min(Mid, Mid + Long * Wound), Y, Long * FMath::Abs(Wound), 3.f * U, C);
		Panel(Mid - 1.f, Y - 2.f * U, 2.f, 7.f * U, Muted);
		Y += 18.f * U;
	}
}

void AIceRunHUD::RinkMap(const AIceRunGameMode* Mode, const FIceFrame& F, float U)
{
	const TSharedPtr<FJsonObject> R = Mode->RinkShape();
	if (!R.IsValid())
	{
		return;
	}
	UFont* Medium = GEngine->GetMediumFont();
	const double MinX = Num(R, TEXT("minX")), MaxX = Num(R, TEXT("maxX")), MinY = Num(R, TEXT("minY")), MaxY = Num(R, TEXT("maxY"));
	const double Corner = Num(R, TEXT("corner"));
	// A new run starts the line again: the tick goes back.
	const int32 Tick = F.State.Tick;
	if (Tick < LineTick)
	{
		LinePath.Reset();
		LineTick = -1;
	}
	if (LineTick < 0 || Tick >= LineTick + 8)
	{
		LinePath.Add(F.State.Pos);
		LineTick = Tick;
		if (LinePath.Num() > 900)
		{
			LinePath.RemoveAt(0);
		}
	}
	// The plate, over the keys line at the bottom right.
	const float Side = 170.f * U, PW = Side + 32.f * U, PH = Side + 48.f * U;
	const float PX = Canvas->ClipX - 36.f * U - PW, PY = Canvas->ClipY - 36.f * U - 40.f * U - PH;
	Panel(PX, PY, PW, PH, ReadoutPlate);
	Panel(PX, PY, PW, 2.f * U, ReadoutEdge);
	float TY = PY + 8.f * U;
	Line(TEXT("YOUR LINE"), PX + 16.f * U, TY, Champagne, .7f * U, Medium);
	// The rink from above, the same way round as the arena: sim x to the right, sim y up the screen.
	const double Scale = Side / FMath::Max(MaxX - MinX, MaxY - MinY);
	const FVector2D Centre(PX + PW * .5f, PY + 34.f * U + Side * .5f);
	const FVector2D Middle((MinX + MaxX) * .5, (MinY + MaxY) * .5);
	auto At = [&](const FVector2D& P) { return Centre + FVector2D(P.X - Middle.X, -(P.Y - Middle.Y)) * Scale; };
	TArray<FVector2D> Outline;
	const FVector2D Centres[4] = {{MaxX - Corner, MaxY - Corner}, {MinX + Corner, MaxY - Corner}, {MinX + Corner, MinY + Corner}, {MaxX - Corner, MinY + Corner}};
	for (int32 C = 0; C < 4; ++C)
	{
		for (int32 J = 0; J <= 12; ++J)
		{
			const double A = C * UE_DOUBLE_PI * .5 + J * UE_DOUBLE_PI * .5 / 12.0;
			Outline.Add(At(Centres[C] + FVector2D(FMath::Cos(A), FMath::Sin(A)) * Corner));
		}
	}
	for (int32 I = 0; I < Outline.Num(); ++I)
	{
		Stroke(Outline[I], Outline[(I + 1) % Outline.Num()], FLinearColor(.39f, .49f, .57f, 1.f), 1.f * U);
	}
	for (int32 I = 1; I < LinePath.Num(); ++I)
	{
		Stroke(At(LinePath[I - 1]), At(LinePath[I]), FLinearColor(.6f, .77f, .83f, .55f), 1.f * U);
	}
	// A lesson's targets: the next one marked as the ice marks it, the rest dim.
	const TSharedPtr<FJsonObject> Tutorial = Obj(F.Raw, TEXT("tutorial"));
	const TSharedPtr<FJsonObject> Next = Obj(Tutorial, TEXT("target"));
	const TArray<TSharedPtr<FJsonValue>>* Targets = nullptr;
	if (Tutorial.IsValid() && Tutorial->TryGetArrayField(TEXT("targets"), Targets))
	{
		for (const TSharedPtr<FJsonValue>& V : *Targets)
		{
			const TSharedPtr<FJsonObject> T = V->AsObject();
			const FVector2D P = At(FVector2D(Num(T, TEXT("x")), Num(T, TEXT("y"))));
			const bool bNext = Next.IsValid() && Num(Next, TEXT("x")) == Num(T, TEXT("x")) && Num(Next, TEXT("y")) == Num(T, TEXT("y"));
			const float D = (bNext ? 5.f : 3.f) * U;
			const FLinearColor C = bNext ? Champagne : FLinearColor(.6f, .66f, .72f, .6f);
			Stroke(P + FVector2D(0, -D), P + FVector2D(D, 0), C, 1.5f * U);
			Stroke(P + FVector2D(D, 0), P + FVector2D(0, D), C, 1.5f * U);
			Stroke(P + FVector2D(0, D), P + FVector2D(-D, 0), C, 1.5f * U);
			Stroke(P + FVector2D(-D, 0), P + FVector2D(0, -D), C, 1.5f * U);
		}
	}
	// Physical venue obstacles (stones/icebergs/piers/ICs) and Silicon Bus / Aurora Drift nodes on the mini-map.
	const TSharedPtr<FJsonObject> Cat = Mode->CatalogObject();
	if (Cat.IsValid())
	{
		const FString VenueNow = Str(F.Raw, TEXT("venue"));
		const TArray<TSharedPtr<FJsonValue>>* Venues = nullptr;
		if (Cat->TryGetArrayField(TEXT("venues"), Venues))
		{
			for (const TSharedPtr<FJsonValue>& VV : *Venues)
			{
				const TSharedPtr<FJsonObject> VObj = VV.IsValid() ? VV->AsObject() : nullptr;
				if (!VObj.IsValid() || Str(VObj, TEXT("id")) != VenueNow) continue;
				const TArray<TSharedPtr<FJsonValue>>* VStones = nullptr;
				if (VObj->TryGetArrayField(TEXT("stones"), VStones))
				{
					for (const TSharedPtr<FJsonValue>& SV : *VStones)
					{
						const TSharedPtr<FJsonObject> SObj = SV->AsObject();
						const FVector2D SP = At(FVector2D(Num(SObj, TEXT("x")), Num(SObj, TEXT("y"))));
						const float SR = FMath::Max(2.5f * U, float(Num(SObj, TEXT("r"), 1.3) * Scale));
						Canvas->K2_DrawPolygon(nullptr, SP, FVector2D(SR, SR), 12, FLinearColor(.78f, .84f, .90f, .52f));
					}
				}
				break;
			}
		}
		auto DrawCourseDots = [&](const TCHAR* CatKey, const TCHAR* FrameKey, const FLinearColor& DoneCol, const FLinearColor& AheadCol)
		{
			const TSharedPtr<FJsonObject> StateObj = Obj(F.Raw, FrameKey);
			const TArray<TSharedPtr<FJsonValue>>* Nodes = nullptr;
			if (!StateObj.IsValid() || !Cat->TryGetArrayField(CatKey, Nodes)) return;
			const int32 CurIdx = int32(Num(StateObj, TEXT("index")));
			for (int32 NI = 0; NI < Nodes->Num(); ++NI)
			{
				const TSharedPtr<FJsonObject> NObj = (*Nodes)[NI]->AsObject();
				const FVector2D NP = At(FVector2D(Num(NObj, TEXT("x")), Num(NObj, TEXT("y"))));
				const float NR = (NI == CurIdx ? 3.8f : 2.6f) * U;
				Canvas->K2_DrawPolygon(nullptr, NP, FVector2D(NR, NR), 10, NI < CurIdx ? DoneCol : AheadCol);
			}
		};
		if (F.Mode == TEXT("circuit"))
		{
			DrawCourseDots(TEXT("circuitNodes"), TEXT("circuit"), FLinearColor(.94f, .76f, .31f, .9f), FLinearColor(.27f, .96f, 1.f, .85f));
		}
		else if (F.Mode == TEXT("aurora"))
		{
			DrawCourseDots(TEXT("auroraGates"), TEXT("aurora"), FLinearColor(.36f, .95f, .78f, .9f), FLinearColor(.72f, .64f, 1.f, .85f));
		}
		else if (F.Mode == TEXT("floating"))
		{
			DrawCourseDots(TEXT("floatingBeacons"), TEXT("floating"), FLinearColor(.94f, .76f, .31f, .9f), FLinearColor(1.f, .70f, .28f, .85f));
		}
		else if (F.Mode == TEXT("carvefeel"))
		{
			const TArray<TSharedPtr<FJsonValue>>* Circles = nullptr;
			const int32 Lobe = int32(Num(Obj(F.Raw, TEXT("carve")), TEXT("lobe")));
			if (Cat->TryGetArrayField(TEXT("carveCircles"), Circles))
			{
				for (int32 CI = 0; CI < Circles->Num(); ++CI)
				{
					const TSharedPtr<FJsonObject> CObj = (*Circles)[CI]->AsObject();
					const double CX = Num(CObj, TEXT("x")), CY = Num(CObj, TEXT("y")), CR = Num(CObj, TEXT("r"), 6.0);
					const FLinearColor CCol = CI == Lobe ? FLinearColor(.50f, .83f, 1.f, .95f) : FLinearColor(.24f, .35f, .42f, .8f);
					constexpr int32 Segs = 40;
					for (int32 K = 0; K < Segs; ++K)
					{
						const double A0 = K * UE_DOUBLE_TWO_PI / Segs, A1 = (K + 1) * UE_DOUBLE_TWO_PI / Segs;
						Stroke(At(FVector2D(CX + CR * FMath::Cos(A0), CY + CR * FMath::Sin(A0))), At(FVector2D(CX + CR * FMath::Cos(A1), CY + CR * FMath::Sin(A1))), CCol, (CI == Lobe ? 1.6f : 1.f) * U);
					}
				}
			}
		}
	}
	// Where she is, and which way she faces.
	const FVector2D Here = At(F.State.Pos);
	const FVector2D Facing = FVector2D(F.State.Heading.X, -F.State.Heading.Y).GetSafeNormal();
	Panel(Here.X - 3.f * U, Here.Y - 3.f * U, 6.f * U, 6.f * U, Champagne);
	Stroke(Here, Here + Facing * 9.f * U, Ink, 1.5f * U);
}

void AIceRunHUD::BalanceMeter(const TSharedPtr<FJsonObject>& B, const TSharedPtr<FJsonObject>& Steady, float U)
{
	if (!B.IsValid())
	{
		return;
	}
	UFont* Medium = GEngine->GetMediumFont();
	const double FallLean = FMath::Max(.1, Num(B, TEXT("fallLean"), 1.13));
	const double Lean = Num(B, TEXT("lean"));
	const double Edge = FMath::Min(Num(B, TEXT("edge")), FallLean);
	double Limit = -1.0;
	B->TryGetNumberField(TEXT("limit"), Limit);
	const float W = 420.f * U, H = 10.f * U;
	const float X0 = (Canvas->ClipX - W) * .5f, Y0 = Canvas->ClipY - 70.f * U;
	const float Mid = X0 + W * .5f;
	// The sim's lean is positive toward her left: from behind, the screen's left.
	auto At = [&](double L) { return Mid - float(FMath::Clamp(L / FallLean, -1.0, 1.0)) * W * .5f; };
	Panel(X0, Y0, W, H, FLinearColor(.9f, .35f, .3f, .35f));
	Panel(At(Edge), Y0, At(-Edge) - At(Edge), H, FLinearColor(.45f, .85f, .6f, .55f));
	if (Limit > 0.0)
	{
		for (const double L : {Limit, -Limit})
		{
			Panel(At(L) - 1.f * U, Y0 - 4.f * U, 2.f * U, H + 8.f * U, FLinearColor(.86f, .76f, .58f, .95f));
		}
	}
	Panel(Mid - .5f * U, Y0 - 2.f * U, 1.f * U, H + 4.f * U, FLinearColor(1.f, 1.f, 1.f, .5f));
	const bool bOver = FMath::Abs(Lean) > Edge;
	Panel(At(Lean) - 4.f * U, Y0 - 5.f * U, 8.f * U, H + 10.f * U, bOver ? FLinearColor(1.f, .55f, .45f, 1.f) : FLinearColor(1.f, 1.f, 1.f, 1.f));
	FString Label = TEXT("Balance: green is the lean your speed can hold");
	if (Steady.IsValid())
	{
		const double Held = Num(Steady, TEXT("held"));
		Label += FString::Printf(TEXT("   ·   steadying hand: %s%s"), *Str(Steady, TEXT("name")), Held > .01 ? TEXT(", holding") : TEXT(""));
	}
	float LW = 0.f, LH = 0.f;
	Canvas->StrLen(Medium, Label, LW, LH);
	float LY = Y0 + H + 6.f * U;
	Line(Label, Mid - LW * .8f * U * .5f, LY, Soft, .8f * U, Medium);
}

void AIceRunHUD::DrawReplay(const AIceRunGameMode* Mode, float U)
{
	const FIceInstantReplay& R = Mode->InstantReplay();
	UFont* Medium = GEngine->GetMediumFont();
	const float W = Canvas->ClipX, H = Canvas->ClipY, Bar = 56.f * U;
	const FLinearColor Letterbox(.02f, .03f, .05f, .94f);
	const FLinearColor Seam(Champagne.R, Champagne.G, Champagne.B, .55f);
	Panel(0.f, 0.f, W, Bar, Letterbox);
	Panel(0.f, H - Bar, W, Bar, Letterbox);
	Panel(0.f, Bar - U, W, 2.f * U, Seam);
	Panel(0.f, H - Bar - U, W, 2.f * U, Seam);
	// The live red dot of a broadcast's replay bug, blinking.
	const double Clock = GetWorld() ? GetWorld()->GetRealTimeSeconds() : 0.0;
	const float Dot = .45f + .55f * FMath::Abs(FMath::Sin(float(Clock) * 3.8f));
	Canvas->K2_DrawPolygon(nullptr, FVector2D(36.f * U, 28.f * U), FVector2D(5.5f * U, 5.5f * U), 16, FLinearColor(.95f, .22f, .22f, Dot));
	const FString Bug = FString::Printf(TEXT("INSTANT REPLAY   ·   %s   ·   %s"), R.Paused() ? TEXT("PAUSED") : TEXT("0.32x SLOW-MO"), FIceInstantReplay::AngleName(R.Cut()));
	float TW = 0.f, TH = 0.f;
	Canvas->StrLen(Medium, Bug, TW, TH);
	float Y = 28.f * U - TH * .9f * U * .5f;
	Line(Bug, 50.f * U, Y, Ink, .9f * U, Medium);
	// The highlight's title and detail, and the keys, in the lower bar above the scrubber.
	const FString Title = R.Detail().IsEmpty() ? R.Title() : FString::Printf(TEXT("%s   /   %s"), *R.Title(), *R.Detail());
	Y = H - Bar + 10.f * U;
	Line(Title, 36.f * U, Y, Champagne, .95f * U, Medium);
	const FString Keys = TEXT("SPACE / A PAUSE   ·   LEFT / RIGHT SCRUB   ·   V ANGLE   ·   ESC / B EXIT");
	Canvas->StrLen(Medium, Keys, TW, TH);
	Y = H - Bar + 12.f * U;
	Line(Keys, W - 36.f * U - TW * .78f * U, Y, Soft, .78f * U, Medium);
	const float Track = W - 72.f * U;
	const float Progress = float(FMath::Clamp(R.Progress(), 0.0, 1.0));
	Panel(36.f * U, H - 14.f * U, Track, 4.f * U, FLinearColor(1.f, 1.f, 1.f, .16f));
	Panel(36.f * U, H - 14.f * U, Track * Progress, 4.f * U, Champagne);
	Canvas->K2_DrawPolygon(nullptr, FVector2D(36.f * U + Track * Progress, H - 12.f * U), FVector2D(4.5f * U, 4.5f * U), 16, Ink);
}

void AIceRunHUD::ResultReveal(const AIceRunGameMode* Mode, float U)
{
	if (!Mode || !Mode->ResultRevealActive() || !Mode->Frame().Raw.IsValid())
	{
		return;
	}
	UFont* Large = GEngine->GetLargeFont();
	UFont* Medium = GEngine->GetMediumFont();
	const float W = Canvas->ClipX, H = Canvas->ClipY;
	const float PlateX = W * .06f, PlateW = W * .88f;
	const float PlateH = 228.f * U;
	const float PlateY = H - 40.f * U - PlateH;
	const float Inset = 24.f * U;

	const FLinearColor RevealInk(.051f, .094f, .145f, .96f);
	const FLinearColor Gold(.851f, .737f, .518f, 1.f);
	const FLinearColor Cyan(.486f, .773f, .847f, 1.f);
	const FLinearColor Muted(.624f, .714f, .765f, 1.f);
	const FLinearColor TrackBg(.188f, .259f, .310f, 1.f);
	const FLinearColor PillBg(.125f, .204f, .278f, 1.f);

	Panel(PlateX, PlateY, PlateW, PlateH, RevealInk);
	Panel(PlateX, PlateY, PlateW, 2.5f * U, Gold);

	const double ClockSec = Mode->KissCryClock();
	const double RevealAt = Mode->KissCryMarksAt();
	const bool bRevealed = ClockSec >= RevealAt;
	const float Progress = bRevealed ? 1.f : FMath::Clamp(float(ClockSec / FMath::Max(RevealAt, .001)), 0.f, 1.f);

	const TSharedPtr<FJsonObject> Result = Obj(Mode->Frame().Raw, TEXT("result"));
	const TSharedPtr<FJsonObject> Protocol = Obj(Result, TEXT("protocol"));

	float Y = PlateY + 18.f * U;
	Line(bRevealed ? TEXT("KISS & CRY  /  YOUR MARKS") : TEXT("KISS & CRY  /  AWAITING THE MARKS"), PlateX + Inset, Y, Gold, .82f * U, Medium);

	const float NameY = Y;
	Line(Mode->AthleteDisplayName(), PlateX + Inset, Y, Ink, 1.35f * U, Large);

	if (bRevealed && Result.IsValid())
	{
		FString PlaceText;
		bool bComplete = true;
		Result->TryGetBoolField(TEXT("complete"), bComplete);
		if (!bComplete)
		{
			PlaceText = TEXT("UNFINISHED");
		}
		else
		{
			const TArray<TSharedPtr<FJsonValue>>* Standings = nullptr;
			if (Result->TryGetArrayField(TEXT("standings"), Standings))
			{
				for (const TSharedPtr<FJsonValue>& V : *Standings)
				{
					const TSharedPtr<FJsonObject> Row = V.IsValid() ? V->AsObject() : nullptr;
					bool bYou = false;
					double PlaceVal = 0.0;
					if (Row.IsValid() && Row->TryGetBoolField(TEXT("you"), bYou) && bYou && Row->TryGetNumberField(TEXT("place"), PlaceVal))
					{
						PlaceText = FString::Printf(TEXT("PLACE %02d"), int32(PlaceVal));
						break;
					}
				}
			}
		}
		if (!PlaceText.IsEmpty())
		{
			float PW = 0.f, PH = 0.f;
			Canvas->StrLen(Large, PlaceText, PW, PH);
			float PY = NameY + 2.f * U;
			Line(PlaceText, PlateX + PlateW - Inset - PW * 1.1f * U, PY, Gold, 1.1f * U, Large);
		}
	}

	Y += 8.f * U;
	static const TCHAR* const Captions[4] = {
		TEXT("TECHNICAL · TES"),
		TEXT("COMPONENTS · PCS"),
		TEXT("DEDUCTIONS"),
		TEXT("SEGMENT TOTAL"),
	};
	FString Values[4] = {TEXT("—"), TEXT("—"), TEXT("—"), TEXT("—")};
	if (bRevealed && Protocol.IsValid())
	{
		auto ScoreText = [&Protocol](const TCHAR* Key) -> FString
		{
			double V = 0.0;
			return Protocol->TryGetNumberField(Key, V) && FMath::IsFinite(V) ? FString::Printf(TEXT("%.2f"), V) : TEXT("—");
		};
		Values[0] = ScoreText(TEXT("tes"));
		double PcsVal = 0.0;
		Values[1] = Protocol->TryGetNumberField(TEXT("pcs"), PcsVal) && FMath::IsFinite(PcsVal) ? FString::Printf(TEXT("%.2f"), PcsVal) : TEXT("Not available");
		double DedVal = 0.0;
		if (Protocol->TryGetNumberField(TEXT("deductions"), DedVal) && FMath::IsFinite(DedVal))
		{
			Values[2] = DedVal > 0.0 ? FString::Printf(TEXT("−%.2f"), DedVal) : FString::Printf(TEXT("%.2f"), DedVal);
		}
		Values[3] = ScoreText(TEXT("total"));
	}

	const float ColW = (PlateW - Inset * 2.f) / 4.f;
	float MaxColBottom = Y;
	for (int32 C = 0; C < 4; ++C)
	{
		float CY = Y;
		const float CX = PlateX + Inset + ColW * float(C);
		Line(Captions[C], CX, CY, Muted, .76f * U, Medium);
		const bool bSmallPcs = (C == 1 && Values[1] == TEXT("Not available"));
		Line(Values[C], CX, CY, C == 3 ? Gold : Ink, (bSmallPcs ? 1.0f : 1.55f) * U, Large);
		MaxColBottom = FMath::Max(MaxColBottom, CY);
	}

	const float BarY = MaxColBottom + 8.f * U;
	const float BarW = PlateW - Inset * 2.f;
	Panel(PlateX + Inset, BarY, BarW, 3.5f * U, TrackBg);
	Panel(PlateX + Inset, BarY, BarW * Progress, 3.5f * U, Cyan);

	float FooterY = BarY + 14.f * U;
	Line(bRevealed ? TEXT("A / Enter  ·  full results and jump protocol") : TEXT("With your coach  ·  A / Enter or B / Esc to skip"), PlateX + Inset, FooterY, Muted, .85f * U, Medium);

	const FString ButtonText = bRevealed ? TEXT("Continue to results") : TEXT("Skip to results");
	const float BtnW = 216.f * U, BtnH = 34.f * U;
	const float BtnX = PlateX + PlateW - Inset - BtnW;
	const float BtnY = BarY + 9.f * U;
	Panel(BtnX, BtnY, BtnW, BtnH, PillBg);
	Panel(BtnX, BtnY, BtnW, 1.5f * U, Gold);
	Panel(BtnX, BtnY + BtnH - 1.5f * U, BtnW, 1.5f * U, Gold);
	float BW = 0.f, BH = 0.f;
	Canvas->StrLen(Medium, ButtonText, BW, BH);
	float BY = BtnY + (BtnH - BH * .9f * U) * .5f;
	Line(ButtonText, BtnX + (BtnW - BW * .9f * U) * .5f, BY, Ink, .9f * U, Medium);
}
