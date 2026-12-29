#include <lua.h>
#include <lauxlib.h>
#include <lualib.h>
#include <signal.h>
#include <stdio.h>
#include <sys/prctl.h>
#include <sys/resource.h>
#include <unistd.h>

extern int luaopen_utf8(lua_State *);

int main(int argc, char **argv) {
    if (argc != 2) return 1;
    const struct rlimit memory = { 1024UL * 1024 * 1024, 1024UL * 1024 * 1024 };
    const struct rlimit zero = { 0, 0 };
    if (prctl(PR_SET_PDEATHSIG, SIGKILL) || getppid() == 1 ||
        prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) ||
        setrlimit(RLIMIT_AS, &memory) || setrlimit(RLIMIT_NPROC, &zero) ||
        setrlimit(RLIMIT_CORE, &zero)) return 2;

    lua_State *state = luaL_newstate();
    if (!state) return 4;
    luaL_openlibs(state);
    lua_getglobal(state, "package");
    lua_getfield(state, -1, "preload");
    lua_pushcfunction(state, luaopen_utf8);
    lua_setfield(state, -2, "lua-utf8");
    lua_pop(state, 2);
    int failure = luaL_loadfile(state, argv[1]) || lua_pcall(state, 0, 0, 0);
    // Lua errors may include private build details. Only log them in a local debug build.
#ifdef REGEXILE_ENGINE_DEBUG
    if (failure) fprintf(stderr, "%s\n", lua_tostring(state, -1));
#else
    if (failure) fputs("PoB2 calculation failed.\n", stderr);
#endif
    lua_close(state);
    return failure ? 5 : 0;
}
