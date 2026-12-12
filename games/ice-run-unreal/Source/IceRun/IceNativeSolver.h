#pragma once

#include "CoreMinimal.h"

/**
 * Unreal-side capability gate for the engine-independent native solver.
 *
 * The browser bridge remains the source of live frames until the native
 * library has completed its UE host integration and replay parity gate. This
 * boundary keeps that decision explicit without silently changing gameplay.
 */
class FIceNativeSolver
{
public:
	struct FStatus
	{
		bool bAvailable = false;
		FString Implementation;
		FString ReferenceSolver;
		FString ReferenceCommit;
		FString Reason;
	};

	/** Reads the compile-time capability exported by tools/ice-lab/native. */
	static FStatus Status();
	static bool IsAvailable();
};
