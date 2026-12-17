#include "IceSound.h"
#include "IceRun.h"

UIceSound::UIceSound(const FObjectInitializer& ObjectInitializer)
	: Super(ObjectInitializer)
{
	// As the engine's own synth sounds are set up: two channels, endless, and still made while quiet.
	NumChannels = 2;
	SampleRate = Rate;
	Duration = INDEFINITELY_LOOPING_DURATION;
	bLooping = true;
	bCanProcessAsync = true;
	VirtualizationMode = EVirtualizationMode::PlayWhenSilent;
	Noise.Initialize(0x1CE);
}

void UIceSound::Set(float InSpeed, float InLevel, float InScrape, bool bInLive)
{
	Speed.store(InSpeed, std::memory_order_relaxed);
	Level.store(InLevel, std::memory_order_relaxed);
	Scrape.store(InScrape, std::memory_order_relaxed);
	bLive.store(bInLive, std::memory_order_relaxed);
}

void UIceSound::Land(bool bClean)
{
	bLastClean.store(bClean, std::memory_order_relaxed);
	Landings.fetch_add(1, std::memory_order_release);
}

void UIceSound::SetSoundscape(float InMusicDuckDb, float InHush, float InFallSilence, float InInteriority, float InEdgeGain, float InEdgeHz, float InClothRush, float InBreathGain, float InBreathHz, float InToePick, float InClapPulse)
{
	MusicDuckDb.store(FMath::Clamp(InMusicDuckDb, -10.5f, 0.f), std::memory_order_relaxed);
	Hush.store(FMath::Clamp(InHush, 0.f, 1.f), std::memory_order_relaxed);
	FallSilence.store(FMath::Clamp(InFallSilence, 0.f, 1.f), std::memory_order_relaxed);
	Interiority.store(FMath::Clamp(InInteriority, 0.f, 1.f), std::memory_order_relaxed);
	EdgeGain.store(FMath::Clamp(InEdgeGain, 0.f, 1.f), std::memory_order_relaxed);
	EdgeHz.store(FMath::Clamp(InEdgeHz, 280.f, 1100.f), std::memory_order_relaxed);
	ClothRush.store(FMath::Clamp(InClothRush, 0.f, 1.f), std::memory_order_relaxed);
	BreathGain.store(FMath::Clamp(InBreathGain, 0.f, .55f), std::memory_order_relaxed);
	BreathHz.store(FMath::Clamp(InBreathHz, .2f, 1.2f), std::memory_order_relaxed);
	ToePick.store(FMath::Clamp(InToePick, 0.f, 1.f), std::memory_order_relaxed);
	ClapPulse.store(FMath::Clamp(InClapPulse, 0.f, 1.f), std::memory_order_relaxed);
}

void UIceSound::SetStudioMix(float InSkidGain, float InReverbWet, float InReverbTailSec, int32 InVenueKind, float InCircuitChargeNorm)
{
	SkidGain.store(FMath::Clamp(InSkidGain, 0.f, 1.f), std::memory_order_relaxed);
	ReverbWet.store(FMath::Clamp(InReverbWet, 0.f, .55f), std::memory_order_relaxed);
	ReverbTailSec.store(FMath::Clamp(InReverbTailSec, .1f, 4.5f), std::memory_order_relaxed);
	VenueKind.store(InVenueKind, std::memory_order_relaxed);
	CircuitCharge.store(FMath::Clamp(InCircuitChargeNorm, 0.f, 1.f), std::memory_order_relaxed);
}

int32 UIceSound::OnGeneratePCMAudio(TArray<uint8>& OutAudio, int32 NumSamples)
{
	OutAudio.Reset();
	OutAudio.AddZeroed(NumSamples * sizeof(float));
	float* Out = reinterpret_cast<float*>(OutAudio.GetData());
	if (!bStarted)
	{
		bStarted = true;
		UE_LOG(LogIceRun, Log, TEXT("Blade and crowd sound: studio Schroeder DSP live, %d Hz, %d samples a call."), Rate, NumSamples);
	}
	const float NowSpeed = Speed.load(std::memory_order_relaxed);
	const float NowLevel = Level.load(std::memory_order_relaxed);
	const float NowScrape = Scrape.load(std::memory_order_relaxed);
	const float NowHush = Hush.load(std::memory_order_relaxed);
	const float NowFallSilence = FallSilence.load(std::memory_order_relaxed);
	const float NowInteriority = Interiority.load(std::memory_order_relaxed);
	const float NowEdgeGain = EdgeGain.load(std::memory_order_relaxed);
	const float NowEdgeHz = EdgeHz.load(std::memory_order_relaxed);
	const float NowSkidGain = SkidGain.load(std::memory_order_relaxed);
	const float NowCloth = ClothRush.load(std::memory_order_relaxed);
	const float NowBreathGain = BreathGain.load(std::memory_order_relaxed);
	const float NowBreathHz = BreathHz.load(std::memory_order_relaxed);
	const float NowToe = ToePick.load(std::memory_order_relaxed);
	const float NowClap = ClapPulse.load(std::memory_order_relaxed);
	const float NowReverbWet = ReverbWet.load(std::memory_order_relaxed);
	const float NowReverbTail = ReverbTailSec.load(std::memory_order_relaxed);
	const int32 NowVenue = VenueKind.load(std::memory_order_relaxed);
	const float NowCharge = CircuitCharge.load(std::memory_order_relaxed);
	const bool bNowLive = bLive.load(std::memory_order_relaxed);
	const int32 Count = Landings.load(std::memory_order_acquire);
	if (Count != Heard)
	{
		// main.gd on a landing: the thud's envelope, and the crowd's swell by how clean it was.
		Heard = Count;
		LandingEnvelope = .32f;
		CrowdSwell = bLastClean.load(std::memory_order_relaxed) ? 1.f : .35f;
	}
	const float Step = .045f + NowSpeed * .0008f;
	const float Period = UE_TWO_PI / .7f;
	const float TargetWet = NowReverbWet * (1.f - NowInteriority * .7f) * .48f;
	const float Fb = FMath::Clamp(.16f + (NowReverbTail / 4.5f) * .54f, .12f, .70f);
	const float Damp = FMath::Clamp(.52f - (NowReverbTail / 4.5f) * .18f, .28f, .52f);
	constexpr float ParamSmooth = .015f;
	constexpr float ApGain = .55f;
	constexpr float DcR = .995f;

	for (int32 I = 0; I + 1 < NumSamples; I += 2)
	{
		Phase += Step;
		if (Phase > Period) Phase -= Period;

		SmEdge = FMath::Lerp(SmEdge, bNowLive ? NowEdgeGain : 0.f, ParamSmooth);
		SmSkid = FMath::Lerp(SmSkid, bNowLive ? NowSkidGain : 0.f, ParamSmooth);
		SmCloth = FMath::Lerp(SmCloth, bNowLive ? NowCloth : 0.f, ParamSmooth);
		SmBreath = FMath::Lerp(SmBreath, bNowLive ? NowBreathGain : 0.f, ParamSmooth);
		SmWet = FMath::Lerp(SmWet, bNowLive ? TargetWet : 0.f, ParamSmooth);

		const float N = Noise.FRandRange(-1.f, 1.f);
		BladeFilter += (N - BladeFilter) * .25f;
		CrowdFilter += (N - CrowdFilter) * .014f;
		CrowdSwell = FMath::Max(0.f, CrowdSwell - 1.f / Rate / 4.f);
		LandingEnvelope = FMath::Max(0.f, LandingEnvelope - 1.f / Rate);
		const float Blade = (N - BladeFilter) * NowLevel * (.35f + NowScrape);
		const float CrowdScale = FMath::Clamp((1.f - NowHush * .72f) * (1.f - NowFallSilence * .88f) * (1.f - NowInteriority * .65f), 0.f, 1.f);
		const float Crowd = bNowLive ? CrowdFilter * (.16f + CrowdSwell * 2.3f) * CrowdScale : 0.f;
		const float Thud = bNowLive ? FMath::Sin(Phase * .7f) * LandingEnvelope * 1.5f : 0.f;

		// 1. Singing clean-edge fundamental + harmonic fifth (soundscape_audio.gd parity).
		EdgePhase += NowEdgeHz * UE_TWO_PI / float(Rate);
		if (EdgePhase > UE_TWO_PI) EdgePhase -= UE_TWO_PI;
		SubPhase += (NowEdgeHz * 1.498f) * UE_TWO_PI / float(Rate);
		if (SubPhase > UE_TWO_PI) SubPhase -= UE_TWO_PI;
		const float EdgeSing = (FMath::Sin(EdgePhase) * .72f + FMath::Sin(SubPhase) * .28f) * SmEdge * .055f;

		// 2. Lateral skid grit.
		SkidFilter += (N - SkidFilter) * .34f;
		const float SkidGrit = (N - SkidFilter) * (.72f + .28f * FMath::Abs(FMath::Sin(EdgePhase * .37f))) * SmSkid * .14f;

		// 3. Natural black-ice resonance & sub-arctic breeze (river=1, tarn=2, fjord=3, aurora=4, caldera=6).
		float NaturalIce = 0.f;
		float AirWhisper = 0.f;
		if ((NowVenue >= 1 && NowVenue <= 4) || NowVenue == 6)
		{
			const float PingScale = NowVenue == 6 ? .34f : (NowVenue == 3 ? .38f : NowVenue == 4 ? .46f : .42f);
			const float PingHz = FMath::Clamp(NowEdgeHz * PingScale, 125.f, 380.f);
			IcePingPhase += PingHz * UE_TWO_PI / float(Rate);
			if (IcePingPhase > UE_TWO_PI) IcePingPhase -= UE_TWO_PI;
			const float PingGain = NowVenue == 6 ? .058f : (NowVenue == 3 ? .054f : NowVenue == 2 ? .048f : NowVenue == 4 ? .044f : .032f);
			NaturalIce = FMath::Sin(IcePingPhase) * SmEdge * PingGain;
			WindPhase += (NowVenue == 6 ? .09f : .14f) * UE_TWO_PI / float(Rate);
			if (WindPhase > UE_TWO_PI) WindPhase -= UE_TWO_PI;
			WindFilter += (N - WindFilter) * (NowVenue == 6 ? .016f : .028f);
			const float Gust = .65f + .35f * FMath::Sin(WindPhase);
			const float WindGain = NowVenue == 6 ? .034f : (NowVenue == 3 ? .042f : NowVenue == 2 ? .038f : NowVenue == 4 ? .018f : .022f);
			AirWhisper = WindFilter * Gust * WindGain * (1.f - NowInteriority * .6f) * (bNowLive ? 1.f : .35f);
		}

		// 3b. Silicon Bus electronic sweep (circuit=5), Big Top warm organ fifth (circus=7), and AI on Ice neural chord (ai=8).
		float CircuitSig = 0.f;
		if (NowVenue == 5 && bNowLive)
		{
			const float BusHz = FMath::Clamp(110.f + NowEdgeHz * .35f + NowCharge * 90.f, 110.f, 560.f);
			BusPhase += BusHz * UE_TWO_PI / float(Rate);
			if (BusPhase > UE_TWO_PI) BusPhase -= UE_TWO_PI;
			const float BusHum = (FMath::Sin(BusPhase) * .65f + FMath::Sin(BusPhase * 2.f) * .35f) * (.014f + SmEdge * .042f + NowCharge * .018f);
			ArcFilter += (N - ArcFilter) * .48f;
			const float ArcSnap = (N - ArcFilter) * FMath::Clamp(SmSkid * .85f + NowToe * .9f, 0.f, 1.f) * .14f;
			CircuitSig = BusHum + ArcSnap;
		}
		else if ((NowVenue == 7 || NowVenue == 8) && bNowLive)
		{
			const float BaseHz = NowVenue == 7 ? FMath::Clamp(220.f + NowEdgeHz * .25f, 220.f, 480.f) : FMath::Clamp(165.f + NowEdgeHz * .40f, 165.f, 520.f);
			BusPhase += BaseHz * UE_TWO_PI / float(Rate);
			if (BusPhase > UE_TWO_PI) BusPhase -= UE_TWO_PI;
			const float Overtone = NowVenue == 7 ? FMath::Sin(BusPhase * 1.5f) : FMath::Sin(BusPhase * 2.5f);
			CircuitSig = (FMath::Sin(BusPhase) * .6f + Overtone * .4f) * (.008f + SmEdge * .034f);
		}

		// 4. Cloth rush, rhythmic breath, toe-pick transient, and earned clap-along.
		RoomFilter += (N - RoomFilter) * .14f;
		const float Cloth = (N - RoomFilter) * SmCloth * .11f;
		BreathPhase += NowBreathHz * UE_TWO_PI / float(Rate);
		if (BreathPhase > UE_TWO_PI) BreathPhase -= UE_TWO_PI;
		BreathFilter += (N - BreathFilter) * .06f;
		const float Breath = BreathFilter * FMath::Max(0.f, FMath::Sin(BreathPhase)) * SmBreath * .16f;
		ToeFilter += (N - ToeFilter) * .42f;
		const float Toe = bNowLive ? (N - ToeFilter) * NowToe * .22f : 0.f;
		ClapFilter += (N - ClapFilter) * .22f;
		const float Clap = bNowLive ? (ClapFilter - RoomFilter) * NowClap * .18f : 0.f;

		const float DryL = Blade + Crowd + Thud + EdgeSing + NaturalIce + CircuitSig + SkidGrit + AirWhisper + Cloth + Breath + Toe + Clap;
		const float DryR = Blade * .92f + Crowd + Thud + EdgeSing * .96f + NaturalIce * 1.04f + CircuitSig * 1.04f + SkidGrit * .94f + AirWhisper * .92f + Cloth * .92f + Breath + Toe * .94f + Clap * 1.04f;

		// 5. Schroeder allpass stereo diffuser + cross-coupled stereo delay tail.
		const float SendL = Blade * .55f + EdgeSing + NaturalIce + CircuitSig * .75f + SkidGrit * .60f + Toe + Clap;
		const float SendR = Blade * .52f + EdgeSing * .96f + NaturalIce * 1.04f + CircuitSig * .78f + SkidGrit * .55f + Toe * .94f + Clap * 1.04f;
		const float ApDelL = ApBufL[ApIdxL];
		const float DiffL = -ApGain * SendL + ApDelL;
		ApBufL[ApIdxL] = FMath::Clamp(SendL + ApGain * DiffL, -1.f, 1.f);
		ApIdxL = (ApIdxL + 1) % ApL;
		const float ApDelR = ApBufR[ApIdxR];
		const float DiffR = -ApGain * SendR + ApDelR;
		ApBufR[ApIdxR] = FMath::Clamp(SendR + ApGain * DiffR, -1.f, 1.f);
		ApIdxR = (ApIdxR + 1) % ApR;

		const float WetL = DelayBufL[DelayIdxL];
		const float WetR = DelayBufR[DelayIdxR];
		TailLpL = FMath::Lerp(TailLpL, WetL, Damp);
		TailLpR = FMath::Lerp(TailLpR, WetR, Damp);
		DelayBufL[DelayIdxL] = FMath::Clamp(DiffL + TailLpR * Fb, -1.f, 1.f);
		DelayBufR[DelayIdxR] = FMath::Clamp(DiffR + TailLpL * Fb, -1.f, 1.f);
		DelayIdxL = (DelayIdxL + 1) % DelayL;
		DelayIdxR = (DelayIdxR + 1) % DelayR;

		// 6. Stereo 1st-order DC blocker + smooth tanh soft-clipper.
		const float MixL = DryL + WetL * SmWet;
		const float MixR = DryR + WetR * SmWet;
		DcYL = MixL - DcXL + DcR * DcYL;
		DcXL = MixL;
		DcYR = MixR - DcXR + DcR * DcYR;
		DcXR = MixR;
		Out[I] = FMath::Tanh(DcYL);
		Out[I + 1] = FMath::Tanh(DcYR);
	}
	return NumSamples;
}
