// Network-enabled PoB host. The calculator remains a separate, restricted binary.
#include <lua.h>
#include <lauxlib.h>
#include <lualib.h>
#include <signal.h>
#include <sys/prctl.h>
#include <sys/resource.h>
#include <unistd.h>
#include <zlib.h>

extern int luaopen_utf8(lua_State *);
extern int luaopen_lcurl_safe(lua_State *);
extern int luaopen_socket_core(lua_State *);

static int deflate_xml(lua_State *L) {
    size_t len;
    const char *xml = luaL_checklstring(L, 1, &len);
    if (len > 16 * 1024 * 1024) return luaL_error(L, "Build too large");
    uLongf size = compressBound(len);
    Bytef *compressed = lua_newuserdata(L, size);
    if (compress(compressed, &size, (const Bytef *)xml, len) != Z_OK)
        return luaL_error(L, "Build compression failed");
    lua_pushlstring(L, (const char *)compressed, size);
    return 1;
}

int main(void) {
    const struct rlimit memory = { 1024UL * 1024 * 1024, 1024UL * 1024 * 1024 };
    const struct rlimit zero = { 0, 0 };
    if (prctl(PR_SET_PDEATHSIG, SIGKILL) || getppid() == 1 ||
        prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) ||
        setrlimit(RLIMIT_AS, &memory) || setrlimit(RLIMIT_CORE, &zero)) return 2;
    lua_State *L = luaL_newstate();
    if (!L) return 4;
    luaL_openlibs(L);
    lua_getglobal(L, "package");
    lua_getfield(L, -1, "preload");
    lua_pushcfunction(L, luaopen_utf8);
    lua_setfield(L, -2, "lua-utf8");
    lua_pushcfunction(L, luaopen_lcurl_safe);
    lua_setfield(L, -2, "lcurl.safe");
    lua_pushcfunction(L, luaopen_socket_core);
    lua_setfield(L, -2, "socket.core");
    lua_pop(L, 2);
    lua_register(L, "CompressBuild", deflate_xml);
    int failed = luaL_dofile(L, "import.lua");
    lua_close(L);
    return failed ? 5 : 0;
}
