// Tiny Windows host for the pinned PoB2 LuaJIT runtime, with no GUI or command interpreter.
#define _WIN32_WINNT 0x0A00
#include <windows.h>
#include <stdio.h>
#include <fcntl.h>
#include <io.h>
typedef struct lua_State Lua;
#define LUA_FN(result,name,arguments) \
    result (__cdecl *name) arguments = (void *)GetProcAddress(dll, #name); \
    if (!name) return 3;

int main(int argc, char **argv) {
    if (argc != 2) return 1;
    SetErrorMode(SEM_FAILCRITICALERRORS | SEM_NOGPFAULTERRORBOX | SEM_NOOPENFILEERRORBOX);
    HANDLE job = CreateJobObjectW(NULL, NULL);
    JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits = {0};
    limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_PROCESS_MEMORY | JOB_OBJECT_LIMIT_ACTIVE_PROCESS;
    limits.ProcessMemoryLimit = 1024ull * 1024 * 1024;
    limits.BasicLimitInformation.ActiveProcessLimit = 1;
    if (!job || !SetInformationJobObject(job, JobObjectExtendedLimitInformation, &limits, sizeof limits)
        || !AssignProcessToJobObject(job, GetCurrentProcess())) return 2;

    SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_SYSTEM32 | LOAD_LIBRARY_SEARCH_USER_DIRS);
    wchar_t runtime[32768];
    DWORD length = GetFullPathNameW(L"..\\runtime", 32768, runtime, NULL);
    if (!length || length >= 32768 || !AddDllDirectory(runtime)) return 3;
    HMODULE dll = LoadLibraryW(L"lua51.dll");
    if (!dll) return 3;
    LUA_FN(Lua*,luaL_newstate,(void))
    LUA_FN(void,luaL_openlibs,(Lua*))
    LUA_FN(int,luaL_loadfile,(Lua*,const char*))
    LUA_FN(int,lua_pcall,(Lua*,int,int,int))
    LUA_FN(void,lua_close,(Lua*))
    _setmode(_fileno(stdin), _O_BINARY);
    Lua *L = luaL_newstate();
    if (!L) return 4;
    luaL_openlibs(L);
    int failure = luaL_loadfile(L, argv[1]) || lua_pcall(L, 0, 0, 0);
    // Upstream exceptions can include arbitrary build text, file paths and notes.
    if (failure) fputs("PoB2 calculation failed.\n", stderr);
    lua_close(L);
    return failure ? 5 : 0;
}
