// Runs the Unreal client's Windows process layer (Source/IceRun/IceProcessWin.cpp, built in unchanged) against the
// official node.exe and the real bridge, as FIceBridge does on Windows. Built with winegcc and run under Wine by
// tests/windows-bridge.test.mjs; it runs as well on Windows itself.
//
//   check.exe <node.exe> <host.mjs> <save dir>      prints CHECK <name> PASS|FAIL <detail>; exit 0 when all pass
#include <windows.h>
#include <shellapi.h>
#include <stdio.h>
#include <string.h>
#include <wchar.h>
#include "../../Source/IceRun/IceProcessWin.h"

// No C++ standard library here: Wine's Windows toolchain has none, so plain buffers.
static int Failures = 0;
static void Check(const char* Name, bool bPass, const char* Detail)
{
	printf("CHECK %s %s %s\n", Name, bPass ? "PASS" : "FAIL", Detail);
	fflush(stdout);
	if (!bPass) ++Failures;
}

struct FText
{
	char Data[1 << 20];
	int Len = 0;
	void Clear() { Len = 0; Data[0] = 0; }
	void Append(const unsigned char* P, int N) { if (Len + N < int(sizeof(Data)) - 1) { memcpy(Data + Len, P, N); Len += N; Data[Len] = 0; } }
};
static FText Buffer, Line, Out, Err;

/** Reads a pipe until a whole line has come, or it closes, or the time is up (as FIceBridge::Poll, frame by frame). */
static bool ReadLine(void* Pipe, DWORD TimeoutMs)
{
	const DWORD Start = GetTickCount();
	for (;;)
	{
		const char* End = static_cast<const char*>(memchr(Buffer.Data, '\n', Buffer.Len));
		if (End != nullptr)
		{
			const int N = int(End - Buffer.Data);
			Line.Clear();
			Line.Append(reinterpret_cast<const unsigned char*>(Buffer.Data), N);
			memmove(Buffer.Data, End + 1, Buffer.Len - N - 1);
			Buffer.Len -= N + 1;
			Buffer.Data[Buffer.Len] = 0;
			return true;
		}
		unsigned char Chunk[65536];
		const int Got = IceWinRead(Pipe, Chunk, sizeof(Chunk));
		if (Got > 0) { Buffer.Append(Chunk, Got); continue; }
		if (Got < 0 || GetTickCount() - Start > TimeoutMs) return false;
		Sleep(5);
	}
}

static bool Send(FIceWinProcess& P, const char* Text)
{
	const int Length = int(strlen(Text));
	return IceWinWrite(P.In, reinterpret_cast<const unsigned char*>(Text), Length) == Length;
}

/** Everything a pipe gives until it closes or the time is up. */
static void Drain(void* Pipe, DWORD TimeoutMs, FText& Into)
{
	Into.Clear();
	const DWORD Start = GetTickCount();
	for (;;)
	{
		unsigned char Chunk[4096];
		const int Got = IceWinRead(Pipe, Chunk, sizeof(Chunk));
		if (Got > 0) { Into.Append(Chunk, Got); continue; }
		if (Got < 0 || GetTickCount() - Start > TimeoutMs) return;
		Sleep(5);
	}
}

/** Whether a pipe reports closed (-1) within the time, reading off anything still waiting first. */
static bool ClosedWithin(void* Pipe, DWORD TimeoutMs)
{
	const DWORD Start = GetTickCount();
	for (;;)
	{
		unsigned char Chunk[4096];
		const int Got = IceWinRead(Pipe, Chunk, sizeof(Chunk));
		if (Got < 0) return true;
		if (Got == 0 && GetTickCount() - Start > TimeoutMs) return false;
		if (Got == 0) Sleep(5);
	}
}

static bool Has(const FText& T, const char* Needle) { return strstr(T.Data, Needle) != nullptr; }

int main()
{
	int Argc = 0;
	wchar_t** Argv = CommandLineToArgvW(GetCommandLineW(), &Argc);
	if (Argc != 4)
	{
		printf("usage: check.exe <node.exe> <host.mjs> <save dir>\n");
		return 2;
	}
	const wchar_t* Node = Argv[1];
	const wchar_t* Host = Argv[2];
	const wchar_t* Save = Argv[3];
	char Detail[512];

	// 1. Quoting: what IceWinQuote writes, Windows reads back as it was.
	{
		const wchar_t* Cases[] = {L"plain", L"with space", L"C:\\Program Files\\Ice Run\\node.exe", L"trailing slash\\",
			L"two trailing\\\\", L"a \"quoted\" word", L"slash before quote\\\"x", L"", L"tab\there"};
		int Bad = 0;
		Detail[0] = 0;
		for (int I = 0; I < 9; ++I)
		{
			wchar_t Text[512] = L"prog ";
			int Len = 0;
			IceWinQuote(Cases[I], Text + 5, 500, Len);
			int Got = 0;
			wchar_t** Back = CommandLineToArgvW(Text, &Got);
			if (!(Back != nullptr && Got == 2 && wcscmp(Back[1], Cases[I]) == 0)) { ++Bad; snprintf(Detail + strlen(Detail), 32, "[case %d] ", I); }
			LocalFree(Back);
		}
		Check("quote-roundtrip", Bad == 0, Bad == 0 ? "9 arguments" : Detail);
	}

	// 2. The real engine: node.exe --no-warnings host.mjs <save dir>, the protocol, and a clean quit.
	{
		const wchar_t* Args[] = {Node, L"--no-warnings", Host, Save};
		FIceWinProcess P;
		const unsigned long Error = IceWinStart(Args, 4, P);
		snprintf(Detail, sizeof(Detail), "error %lu, pid %lu", Error, P.Pid);
		Check("start-engine", Error == 0 && P.Pid != 0, Detail);
		if (Error == 0)
		{
			const bool bHello = Send(P, "{\"op\":\"hello\",\"id\":1}\n") && ReadLine(P.Out, 60000);
			snprintf(Detail, sizeof(Detail), "%d bytes", Line.Len);
			Check("hello", bHello && Has(Line, "\"id\":1") && Has(Line, "\"ok\":true") && Has(Line, "\"catalog\""), Detail);
			const bool bStart = Send(P, "{\"op\":\"start\",\"id\":2,\"options\":{\"mode\":\"free\"}}\n") && ReadLine(P.Out, 20000);
			snprintf(Detail, sizeof(Detail), "%.60s", Line.Data);
			Check("start-free-skate", bStart && Has(Line, "\"id\":2") && Has(Line, "\"ok\":true"), Detail);
			const bool bFrame = Send(P, "{\"op\":\"frame\",\"id\":3,\"controls\":{},\"ticks\":2}\n") && ReadLine(P.Out, 20000);
			snprintf(Detail, sizeof(Detail), "%.60s", Line.Data);
			Check("frame-two-ticks", bFrame && Has(Line, "\"id\":3") && Has(Line, "\"ok\":true") && Has(Line, "\"tick\":2,"), Detail);
			unsigned char Nothing[16];
			Check("read-does-not-wait", IceWinRead(P.Out, Nothing, sizeof(Nothing)) == 0, "nothing waiting reads 0");
			Send(P, "{\"op\":\"quit\",\"id\":4}\n");
			Check("quit-exits", IceWinExited(P, 10000), "host.mjs saves and exits on quit");
			Check("stdout-closes", ClosedWithin(P.Out, 5000), "after exit, the reply pipe reads -1");
			IceWinClose(P);
			Check("closed", P.Process == nullptr && P.Out == nullptr, "handles closed");
		}
	}

	// 3. stderr stays apart from the replies.
	{
		const wchar_t* Args[] = {Node, L"-e", L"process.stdout.write('{\"ok\":true}\\n');process.stderr.write('engine trouble');process.exit(3)"};
		FIceWinProcess P;
		const unsigned long Error = IceWinStart(Args, 3, P);
		Out.Clear();
		Err.Clear();
		if (Error == 0) { Drain(P.Out, 15000, Out); Drain(P.Err, 5000, Err); }
		snprintf(Detail, sizeof(Detail), "stdout [%.20s] stderr [%.20s]", Out.Data, Err.Data);
		Check("stderr-apart", Error == 0 && strcmp(Out.Data, "{\"ok\":true}\n") == 0 && strcmp(Err.Data, "engine trouble") == 0, Detail);
		IceWinClose(P);
	}

	// 4. An engine that will not quit is stopped.
	{
		const wchar_t* Args[] = {Node, L"-e", L"setInterval(() => {}, 1000)"};
		FIceWinProcess P;
		const unsigned long Error = IceWinStart(Args, 3, P);
		const bool bAlive = Error == 0 && !IceWinExited(P, 1500);
		IceWinTerminate(P);
		Check("terminate", bAlive && IceWinExited(P, 5000), bAlive ? "stopped" : "had already exited");
		IceWinClose(P);
	}

	// 5. A missing executable is an error, not a hang.
	{
		const wchar_t* Args[] = {L"C:\\no\\such\\node.exe", L"x"};
		FIceWinProcess P;
		const unsigned long Error = IceWinStart(Args, 2, P);
		snprintf(Detail, sizeof(Detail), "error %lu", Error);
		Check("missing-node", Error != 0 && P.Process == nullptr && P.In == nullptr, Detail);
	}

	LocalFree(Argv);
	printf("%d failed\n", Failures);
	return Failures == 0 ? 0 : 1;
}
