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

int32 UIceSound::OnGeneratePCMAudio(TArray<uint8>& OutAudio, int32 NumSamples)
{
	OutAudio.Reset();
	OutAudio.AddZeroed(NumSamples * sizeof(float));
	float* Out = reinterpret_cast<float*>(OutAudio.GetData());
	if (!bStarted)
	{
		bStarted = true;
		UE_LOG(LogIceRun, Log, TEXT("Blade and crowd sound: made live, %d Hz, %d samples a call."), Rate, NumSamples);
	}
	const float NowSpeed = Speed.load(std::memory_order_relaxed);
	const float NowLevel = Level.load(std::memory_order_relaxed);
	const float NowScrape = Scrape.load(std::memory_order_relaxed);
	const float NowHush = Hush.load(std::memory_order_relaxed);
	const float NowFallSilence = FallSilence.load(std::memory_order_relaxed);
	const float NowInteriority = Interiority.load(std::memory_order_relaxed);
	const float NowEdgeGain = EdgeGain.load(std::memory_order_relaxed);
	const float NowEdgeHz = EdgeHz.load(std::memory_order_relaxed);
	const float NowCloth = ClothRush.load(std::memory_order_relaxed);
	const float NowBreathGain = BreathGain.load(std::memory_order_relaxed);
	const float NowBreathHz = BreathHz.load(std::memory_order_relaxed);
	const float NowToe = ToePick.load(std::memory_order_relaxed);
	const float NowClap = ClapPulse.load(std::memory_order_relaxed);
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
	// The thud is sin(Phase * .7): Phase wraps on its period, so a long session keeps its precision.
	const float Period = UE_TWO_PI / .7f;
	for (int32 I = 0; I + 1 < NumSamples; I += 2)
	{
		Phase += Step;
		if (Phase > Period)
		{
			Phase -= Period;
		}
		const float N = Noise.FRandRange(-1.f, 1.f);
		BladeFilter += (N - BladeFilter) * .25f;
		CrowdFilter += (N - CrowdFilter) * .014f;
		CrowdSwell = FMath::Max(0.f, CrowdSwell - 1.f / Rate / 4.f);
		LandingEnvelope = FMath::Max(0.f, LandingEnvelope - 1.f / Rate);
		const float Blade = (N - BladeFilter) * NowLevel * (.35f + NowScrape);
		const float CrowdScale = FMath::Clamp((1.f - NowHush * .72f) * (1.f - NowFallSilence * .88f) * (1.f - NowInteriority * .65f), 0.f, 1.f);
		const float Crowd = bNowLive ? CrowdFilter * (.16f + CrowdSwell * 2.3f) * CrowdScale : 0.f;
		const float Thud = bNowLive ? FMath::Sin(Phase * .7f) * LandingEnvelope * 1.5f : 0.f;
		EdgePhase += NowEdgeHz * UE_TWO_PI / float(Rate);
		if (EdgePhase > UE_TWO_PI) EdgePhase -= UE_TWO_PI;
		BreathPhase += NowBreathHz * UE_TWO_PI / float(Rate);
		if (BreathPhase > UE_TWO_PI) BreathPhase -= UE_TWO_PI;
		RoomFilter += (N - RoomFilter) * .14f;
		const float Edge = FMath::Sin(EdgePhase) * NowEdgeGain * .055f;
		const float Cloth = (N - RoomFilter) * NowCloth * .11f;
		const float Breath = RoomFilter * FMath::Max(0.f, FMath::Sin(BreathPhase)) * NowBreathGain * .16f;
		const float Toe = (N - BladeFilter) * NowToe * .22f;
		const float Clap = (CrowdFilter - RoomFilter) * NowClap * .18f;
		const float Supplement = Edge + Cloth + Breath + Toe + Clap;
		Out[I] = Blade + Crowd + Thud + Supplement;
		Out[I + 1] = Blade * .92f + Crowd + Thud + Supplement * .96f;
	}
	return NumSamples;
}
