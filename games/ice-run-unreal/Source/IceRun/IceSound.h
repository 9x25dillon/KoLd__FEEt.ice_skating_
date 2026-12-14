#pragma once

#include "CoreMinimal.h"
#include "Sound/SoundWaveProcedural.h"
#include <atomic>
#include "IceSound.generated.h"

/**
 * main.gd fill_audio, made live on the audio thread: the blade on the ice (white noise less its
 * low end, louder with speed and when an edge slips sideways), the hall's crowd (the low end of
 * the same noise, swelling after a landing), and a landing's thud. It reads only what the game
 * thread last handed it, and nothing here reaches the sim.
 */
UCLASS()
class UIceSound : public USoundWaveProcedural
{
	GENERATED_BODY()

public:
	UIceSound(const FObjectInitializer& ObjectInitializer);

	/**
	 * Game thread: the skater as last seen. Level is the blade's loudness (0 in the air, fallen,
	 * or under a menu), Scrape the sideways slip's share, Live whether a run is being skated.
	 */
	void Set(float InSpeed, float InLevel, float InScrape, bool bInLive);
	/** Game thread: a landing. A clean one swells the crowd more. */
	void Land(bool bClean);
	/** Game thread: presentation-only soundscape fields from the bridge snapshot. */
	void SetSoundscape(float InMusicDuckDb, float InHush, float InFallSilence, float InInteriority, float InEdgeGain, float InEdgeHz, float InClothRush, float InBreathGain, float InBreathHz, float InToePick, float InClapPulse);
	/** Game thread: studio DSP extension (skid grit, Schroeder room tail, natural fjord/aurora/tarn resonance, Silicon Bus synth). */
	void SetStudioMix(float InSkidGain, float InReverbWet, float InReverbTailSec, int32 InVenueKind, float InCircuitChargeNorm);

	virtual int32 OnGeneratePCMAudio(TArray<uint8>& OutAudio, int32 NumSamples) override;
	virtual Audio::EAudioMixerStreamDataFormat::Type GetGeneratedPCMDataFormat() const override { return Audio::EAudioMixerStreamDataFormat::Float; }

	/** main.gd's generator rate: the filters below are per sample at this rate. */
	static constexpr int32 Rate = 22050;

private:
	std::atomic<float> Speed{0.f};
	std::atomic<float> Level{0.f};
	std::atomic<float> Scrape{0.f};
	std::atomic<bool> bLive{false};
	std::atomic<int32> Landings{0};
	std::atomic<bool> bLastClean{true};
	std::atomic<float> MusicDuckDb{0.f};
	std::atomic<float> Hush{0.f};
	std::atomic<float> FallSilence{0.f};
	std::atomic<float> Interiority{0.f};
	std::atomic<float> EdgeGain{0.f};
	std::atomic<float> EdgeHz{520.f};
	std::atomic<float> ClothRush{0.f};
	std::atomic<float> BreathGain{0.f};
	std::atomic<float> BreathHz{.35f};
	std::atomic<float> ToePick{0.f};
	std::atomic<float> ClapPulse{0.f};
	std::atomic<float> SkidGain{0.f};
	std::atomic<float> ReverbWet{0.f};
	std::atomic<float> ReverbTailSec{.25f};
	std::atomic<int32> VenueKind{0}; // 0=arena, 1=river, 2=tarn, 3=fjord, 4=aurora, 5=circuit
	std::atomic<float> CircuitCharge{.25f};

	static constexpr int32 ApL = 227;
	static constexpr int32 ApR = 277;
	static constexpr int32 DelayL = 1487;
	static constexpr int32 DelayR = 1873;

	// The audio thread's own.
	bool bStarted = false;
	int32 Heard = 0;
	float Phase = 0.f;
	float BladeFilter = 0.f;
	float CrowdFilter = 0.f;
	float CrowdSwell = 0.f;
	float LandingEnvelope = 0.f;
	float EdgePhase = 0.f;
	float SubPhase = 0.f;
	float BusPhase = 0.f;
	float IcePingPhase = 0.f;
	float WindPhase = 0.f;
	float BreathPhase = 0.f;
	float RoomFilter = 0.f;
	float SkidFilter = 0.f;
	float ArcFilter = 0.f;
	float WindFilter = 0.f;
	float BreathFilter = 0.f;
	float ToeFilter = 0.f;
	float ClapFilter = 0.f;
	float SmEdge = 0.f;
	float SmSkid = 0.f;
	float SmCloth = 0.f;
	float SmBreath = 0.f;
	float SmWet = 0.f;
	float ApBufL[ApL] = {};
	float ApBufR[ApR] = {};
	int32 ApIdxL = 0;
	int32 ApIdxR = 0;
	float DelayBufL[DelayL] = {};
	float DelayBufR[DelayR] = {};
	int32 DelayIdxL = 0;
	int32 DelayIdxR = 0;
	float TailLpL = 0.f;
	float TailLpR = 0.f;
	float DcXL = 0.f;
	float DcYL = 0.f;
	float DcXR = 0.f;
	float DcYR = 0.f;
	FRandomStream Noise;
};
