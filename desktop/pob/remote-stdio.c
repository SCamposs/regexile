#define _WIN32_WINNT 0x0601
#include <windows.h>
#include <wchar.h>

// The official runtime can inherit its own API key. The MCP process must not.
int wmain(int argc, wchar_t **argv) {
    if (argc != 4 || wcspbrk(argv[1], L"\"\r\n") || wcspbrk(argv[2], L"\"\r\n") ||
        wcslen(argv[3]) != 36 || wcsspn(argv[3], L"0123456789abcdefABCDEF-") != 36) return 1;
    if (!SetEnvironmentVariableW(L"CONTROL_PLANE_API_KEY", NULL) && GetLastError() != ERROR_ENVVAR_NOT_FOUND) return 2;
    wchar_t command[32768];
    if (swprintf(command, ARRAYSIZE(command), L"\"%ls\" \"%ls\" --remote %ls", argv[1], argv[2], argv[3]) < 0) return 1;
    STARTUPINFOW start = { .cb = sizeof start, .dwFlags = STARTF_USESTDHANDLES,
        .hStdInput = GetStdHandle(STD_INPUT_HANDLE), .hStdOutput = GetStdHandle(STD_OUTPUT_HANDLE),
        .hStdError = GetStdHandle(STD_ERROR_HANDLE) };
    if (!SetHandleInformation(start.hStdInput, HANDLE_FLAG_INHERIT, HANDLE_FLAG_INHERIT) ||
        !SetHandleInformation(start.hStdOutput, HANDLE_FLAG_INHERIT, HANDLE_FLAG_INHERIT) ||
        !SetHandleInformation(start.hStdError, HANDLE_FLAG_INHERIT, HANDLE_FLAG_INHERIT)) return 3;
    PROCESS_INFORMATION child = {0};
    if (!CreateProcessW(argv[1], command, NULL, NULL, TRUE, CREATE_NO_WINDOW, NULL, NULL, &start, &child)) return 4;
    WaitForSingleObject(child.hProcess, INFINITE);
    DWORD code = 5;
    GetExitCodeProcess(child.hProcess, &code);
    CloseHandle(child.hThread);
    CloseHandle(child.hProcess);
    return (int)code;
}
