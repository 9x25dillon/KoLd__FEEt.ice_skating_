#include "IceNativeSolver.h"

// origin/main contains the strict protocol foundation; the full transcribed
// kernel is integrated separately. The optional include keeps this module
// buildable on both sides of that handoff and fails closed until the kernel's
// own KernelAvailable declaration is true.
#if __has_include("KoLdProtocol.h")
#include "KoLdProtocol.h"
#define ICERUN_HAS_NATIVE_FOUNDATION 1
#else
#define ICERUN_HAS_NATIVE_FOUNDATION 0
#endif

FIceNativeSolver::FStatus FIceNativeSolver::Status()
{
	FStatus Out;
#if ICERUN_HAS_NATIVE_FOUNDATION
	Out.bAvailable = KoLd::Proto::KernelAvailable;
	Out.Implementation = UTF8_TO_TCHAR(KoLd::Proto::NativeImplementation);
	Out.ReferenceSolver = UTF8_TO_TCHAR(KoLd::Proto::ReferenceSolver);
	Out.ReferenceCommit = UTF8_TO_TCHAR(KoLd::Proto::ReferenceCommit);
	Out.Reason = Out.bAvailable
		? TEXT("native kernel is compiled and declares itself available")
		: TEXT("native protocol foundation is present, but the solver kernel is not available");
#else
	Out.Reason = TEXT("native solver headers are not present in this build");
#endif
	return Out;
}

bool FIceNativeSolver::IsAvailable()
{
	return Status().bAvailable;
}
