#pragma once

/**
 * The engine's process on Windows: what IceBridge.cpp does with posix_spawn, pipes and waitpid on Linux,
 * in Win32. No Unreal types and no <windows.h> here, so tools/win-bridge-check builds this same file into a
 * standalone program and runs it against the official node.exe under Wine (tests/windows-bridge.test.mjs).
 *
 * Handles are void* (HANDLE). Reads never wait: a pipe is peeked first. The engine's stdin pipe is created
 * 1 MiB deep, so a write of a few queued requests (each at most 64 KiB) does not wait on a busy engine.
 */
struct FIceWinProcess
{
	void* Process = nullptr;
	void* In = nullptr;  // the engine's stdin: we write
	void* Out = nullptr; // its stdout: replies
	void* Err = nullptr; // its stderr: kept apart, for failure messages
	unsigned long Pid = 0;
};

/** One argument quoted as CommandLineToArgvW and the C runtime read it back (backslashes before a quote doubled). */
void IceWinQuote(const wchar_t* Arg, wchar_t* Out, int OutCap, int& OutLen);

/**
 * Starts `Argv[0] Argv[1..]` with its stdin, stdout and stderr on pipes, no console window, and only those three
 * handles inherited. Argv[0] may be a bare name ("node"): Windows looks it up as CreateProcess does. Returns 0, or
 * the Win32 error code (and leaves P empty).
 */
unsigned long IceWinStart(const wchar_t* const* Argv, int Argc, FIceWinProcess& P);

/** Reads what is waiting in a pipe without blocking: bytes read (> 0), 0 when nothing is waiting, -1 once closed. */
int IceWinRead(void* Pipe, unsigned char* Buffer, int Capacity);

/** Writes to a pipe: bytes written, or -1 once the reader has gone. */
int IceWinWrite(void* Pipe, const unsigned char* Data, int Length);

/** Whether the process has exited, waiting up to Milliseconds. */
bool IceWinExited(const FIceWinProcess& P, unsigned long Milliseconds);

/** Ends the process (only ever this game's own child, by its handle). */
void IceWinTerminate(const FIceWinProcess& P);

/** Closes every handle and empties P. */
void IceWinClose(FIceWinProcess& P);
