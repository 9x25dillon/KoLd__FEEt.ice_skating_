// The engine's process on Windows (IceProcessWin.h). Built into the game on Windows, and into
// tools/win-bridge-check's standalone program (ICE_PROCESS_STANDALONE) to be run under Wine.
#ifdef ICE_PROCESS_STANDALONE
#define PLATFORM_WINDOWS 1
#else
#include "HAL/Platform.h" // PLATFORM_WINDOWS, before it is tested (-Wundef)
#endif

#include "IceProcessWin.h"

#if PLATFORM_WINDOWS

#ifdef ICE_PROCESS_STANDALONE
#include <windows.h>
#else
#include "Windows/AllowWindowsPlatformTypes.h"
#include "Windows/WindowsHWrapper.h"
#include "Windows/HideWindowsPlatformTypes.h"
#endif

#include <stdlib.h>
#include <string.h>
#include <wchar.h>

namespace
{
	/** The engine's stdin pipe: deep enough that queued requests (64 KiB each at most) never wait on it. */
	constexpr DWORD InPipeBytes = 1u << 20;

	void CloseIf(HANDLE& Handle)
	{
		if (Handle != nullptr && Handle != INVALID_HANDLE_VALUE)
		{
			CloseHandle(Handle);
		}
		Handle = nullptr;
	}
}

void IceWinQuote(const wchar_t* Arg, wchar_t* Out, int OutCap, int& OutLen)
{
	OutLen = 0;
	auto Put = [&](wchar_t C) { if (OutLen < OutCap - 1) Out[OutLen++] = C; };
	const bool bPlain = Arg[0] != L'\0' && wcspbrk(Arg, L" \t\n\v\"") == nullptr;
	if (bPlain)
	{
		for (const wchar_t* C = Arg; *C; ++C) Put(*C);
	}
	else
	{
		Put(L'"');
		int Slashes = 0;
		for (const wchar_t* C = Arg; *C; ++C)
		{
			if (*C == L'\\')
			{
				++Slashes;
				continue;
			}
			// Backslashes are literal unless a quote follows them: then each is doubled, and the quote escaped.
			for (int I = 0; I < (*C == L'"' ? Slashes * 2 + 1 : Slashes); ++I) Put(L'\\');
			Slashes = 0;
			Put(*C);
		}
		// Before the closing quote, the backslashes are doubled too.
		for (int I = 0; I < Slashes * 2; ++I) Put(L'\\');
		Put(L'"');
	}
	Out[OutLen] = L'\0';
}

unsigned long IceWinStart(const wchar_t* const* Argv, int Argc, FIceWinProcess& P)
{
	P = FIceWinProcess();
	// The command line: each argument quoted, joined by spaces.
	size_t Cap = 1;
	for (int I = 0; I < Argc; ++I) Cap += wcslen(Argv[I]) * 2 + 3;
	wchar_t* Line = static_cast<wchar_t*>(calloc(Cap, sizeof(wchar_t)));
	if (Line == nullptr) return ERROR_OUTOFMEMORY;
	int Used = 0;
	for (int I = 0; I < Argc; ++I)
	{
		if (I > 0) Line[Used++] = L' ';
		int Len = 0;
		IceWinQuote(Argv[I], Line + Used, int(Cap) - Used, Len);
		Used += Len;
	}

	SECURITY_ATTRIBUTES Inherit = {sizeof(SECURITY_ATTRIBUTES), nullptr, TRUE};
	HANDLE InRead = nullptr, InWrite = nullptr, OutRead = nullptr, OutWrite = nullptr, ErrRead = nullptr, ErrWrite = nullptr;
	DWORD Error = 0;
	if (!CreatePipe(&InRead, &InWrite, &Inherit, InPipeBytes) || !CreatePipe(&OutRead, &OutWrite, &Inherit, 0) || !CreatePipe(&ErrRead, &ErrWrite, &Inherit, 0))
	{
		Error = GetLastError();
	}
	// Our ends stay ours: only the child's ends are inheritable.
	if (Error == 0 && (!SetHandleInformation(InWrite, HANDLE_FLAG_INHERIT, 0) || !SetHandleInformation(OutRead, HANDLE_FLAG_INHERIT, 0) || !SetHandleInformation(ErrRead, HANDLE_FLAG_INHERIT, 0)))
	{
		Error = GetLastError();
	}

	// And of the inheritable handles in this process, the child gets only its three.
	LPPROC_THREAD_ATTRIBUTE_LIST Attributes = nullptr;
	HANDLE Inherited[3] = {InRead, OutWrite, ErrWrite};
	if (Error == 0)
	{
		SIZE_T Size = 0;
		InitializeProcThreadAttributeList(nullptr, 1, 0, &Size);
		Attributes = static_cast<LPPROC_THREAD_ATTRIBUTE_LIST>(malloc(Size));
		if (Attributes == nullptr || !InitializeProcThreadAttributeList(Attributes, 1, 0, &Size))
		{
			Error = Attributes == nullptr ? ERROR_OUTOFMEMORY : GetLastError();
			free(Attributes);
			Attributes = nullptr;
		}
		else if (!UpdateProcThreadAttribute(Attributes, 0, PROC_THREAD_ATTRIBUTE_HANDLE_LIST, Inherited, sizeof(Inherited), nullptr, nullptr))
		{
			Error = GetLastError();
		}
	}

	PROCESS_INFORMATION Info = {};
	if (Error == 0)
	{
		STARTUPINFOEXW Startup = {};
		Startup.StartupInfo.cb = sizeof(Startup);
		Startup.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
		Startup.StartupInfo.hStdInput = InRead;
		Startup.StartupInfo.hStdOutput = OutWrite;
		Startup.StartupInfo.hStdError = ErrWrite;
		Startup.lpAttributeList = Attributes;
		if (!CreateProcessW(nullptr, Line, nullptr, nullptr, TRUE, CREATE_NO_WINDOW | EXTENDED_STARTUPINFO_PRESENT, nullptr, nullptr, &Startup.StartupInfo, &Info))
		{
			Error = GetLastError();
		}
	}
	if (Attributes != nullptr)
	{
		DeleteProcThreadAttributeList(Attributes);
		free(Attributes);
	}
	free(Line);

	// The child's ends are the child's now (or nobody's): close them here, so its exit closes the pipes.
	CloseIf(InRead);
	CloseIf(OutWrite);
	CloseIf(ErrWrite);
	if (Error != 0)
	{
		CloseIf(InWrite);
		CloseIf(OutRead);
		CloseIf(ErrRead);
		return Error;
	}
	CloseHandle(Info.hThread);
	P.Process = Info.hProcess;
	P.Pid = Info.dwProcessId;
	P.In = InWrite;
	P.Out = OutRead;
	P.Err = ErrRead;
	return 0;
}

int IceWinRead(void* Pipe, unsigned char* Buffer, int Capacity)
{
	if (Pipe == nullptr) return -1;
	DWORD Waiting = 0;
	if (!PeekNamedPipe(static_cast<HANDLE>(Pipe), nullptr, 0, nullptr, &Waiting, nullptr))
	{
		// ERROR_BROKEN_PIPE: the writer has gone and everything it wrote has been read.
		return -1;
	}
	if (Waiting == 0) return 0;
	DWORD Got = 0;
	if (!ReadFile(static_cast<HANDLE>(Pipe), Buffer, Waiting < DWORD(Capacity) ? Waiting : DWORD(Capacity), &Got, nullptr))
	{
		return -1;
	}
	return int(Got);
}

int IceWinWrite(void* Pipe, const unsigned char* Data, int Length)
{
	if (Pipe == nullptr) return -1;
	DWORD Wrote = 0;
	if (!WriteFile(static_cast<HANDLE>(Pipe), Data, DWORD(Length), &Wrote, nullptr))
	{
		return -1;
	}
	return int(Wrote);
}

bool IceWinExited(const FIceWinProcess& P, unsigned long Milliseconds)
{
	return P.Process == nullptr || WaitForSingleObject(static_cast<HANDLE>(P.Process), Milliseconds) == WAIT_OBJECT_0;
}

void IceWinTerminate(const FIceWinProcess& P)
{
	if (P.Process != nullptr) TerminateProcess(static_cast<HANDLE>(P.Process), 1);
}

void IceWinClose(FIceWinProcess& P)
{
	HANDLE Handles[4] = {P.In, P.Out, P.Err, P.Process};
	for (HANDLE& Handle : Handles) CloseIf(Handle);
	P = FIceWinProcess();
}

#endif // PLATFORM_WINDOWS
