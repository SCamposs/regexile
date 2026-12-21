#define _WIN32_WINNT 0x0601
#include <windows.h>
#include <shellapi.h>
#include <shlwapi.h>
#include <tlhelp32.h>
#include <stdio.h>
#include <string.h>
#include <wchar.h>

/* The MinGW headers omit the documented ASSOCF_IS_PROTOCOL flag. */
static const ASSOCF assocProtocol = 0x00001000;

static int openAuthorization(const wchar_t *url) {
    static const wchar_t prefix[] = L"https://www.pathofexile.com/oauth/authorize?";
    if (wcsncmp(url, prefix, ARRAYSIZE(prefix) - 1) != 0 || wcspbrk(url, L"\"\r\n") != NULL) return 1;
    HRESULT com = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
    SHELLEXECUTEINFOW launch = {
        .cbSize = sizeof launch, .fMask = SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI,
        .lpVerb = L"open", .lpFile = url, .nShow = SW_SHOWNORMAL,
    };
    BOOL opened = ShellExecuteExW(&launch);
    if (SUCCEEDED(com)) CoUninitialize();
    if (opened) return 0;

    // If shell activation is unavailable, resolve the HTTPS browser explicitly.
    wchar_t browser[32768], command[32768];
    DWORD length = ARRAYSIZE(browser);
    if (AssocQueryStringW(assocProtocol, ASSOCSTR_EXECUTABLE, L"https", L"open", browser, &length) != S_OK)
        return 8;
    int written = swprintf(command, ARRAYSIZE(command), L"\"%ls\" \"%ls\"", browser, url);
    if (written <= 0 || written >= (int)ARRAYSIZE(command)) return 8;
    STARTUPINFOW startup = { .cb = sizeof startup };
    PROCESS_INFORMATION child = {0};
    if (!CreateProcessW(browser, command, NULL, NULL, FALSE, 0, NULL, NULL, &startup, &child)) return 8;
    CloseHandle(child.hThread);
    CloseHandle(child.hProcess);
    return 0;
}

static BOOL alreadyRunning(const wchar_t *executable) {
    HANDLE snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (snapshot == INVALID_HANDLE_VALUE) return TRUE;
    PROCESSENTRY32W entry = { .dwSize = sizeof entry };
    const wchar_t *name = wcsrchr(executable, L'\\') + 1;
    BOOL found = FALSE;
    for (BOOL next = Process32FirstW(snapshot, &entry); next; next = Process32NextW(snapshot, &entry)) {
        if (_wcsicmp(entry.szExeFile, name) != 0) continue;
        HANDLE process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, entry.th32ProcessID);
        wchar_t image[32768];
        DWORD size = ARRAYSIZE(image);
        found = !process || (QueryFullProcessImageNameW(process, 0, image, &size) && _wcsicmp(executable, image) == 0);
        if (process) CloseHandle(process);
        if (found) break;
    }
    CloseHandle(snapshot);
    return found;
}

int wmain(int argc, wchar_t **argv) {
    if (argc != 3) return 1;
    SetErrorMode(SEM_FAILCRITICALERRORS | SEM_NOGPFAULTERRORBOX | SEM_NOOPENFILEERRORBOX);
    if (wcscmp(argv[1], L"--open-authorization") == 0) return openAuthorization(argv[2]);
    wchar_t exe[32768], folder[32768], command[32768], desktopName[48];
    wchar_t *basename;
    DWORD length = GetFullPathNameW(argv[1], ARRAYSIZE(exe), exe, &basename);
    if (!length || length >= ARRAYSIZE(exe) - 3 || !basename || basename == exe) return 1;
    if (alreadyRunning(exe)) return 3;
    memcpy(folder, exe, (basename - exe) * sizeof(wchar_t));
    folder[basename - exe] = 0;
    swprintf(command, ARRAYSIZE(command), L"\"%ls\"", exe);
    swprintf(desktopName, ARRAYSIZE(desktopName), L"RegexilePoB-%lu", GetCurrentProcessId());

    HANDLE parent = OpenProcess(SYNCHRONIZE, FALSE, wcstoul(argv[2], NULL, 10));
    HANDLE job = CreateJobObjectW(NULL, NULL);
    // The desktop is never switched into view. All windows created by PoB stay there.
    HDESK desktop = CreateDesktopW(desktopName, NULL, NULL, 0, GENERIC_ALL, NULL);
    JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits = {0};
    limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    int result = 2;
    if (parent && job && desktop &&
        SetInformationJobObject(job, JobObjectExtendedLimitInformation, &limits, sizeof limits)) {
        STARTUPINFOW startup = { .cb = sizeof startup, .lpDesktop = desktopName };
        PROCESS_INFORMATION child = {0};
        if (CreateProcessW(exe, command, NULL, NULL, FALSE, CREATE_SUSPENDED | CREATE_NO_WINDOW, NULL, folder, &startup, &child)) {
            result = 6;
            if (AssignProcessToJobObject(job, child.hProcess) && ResumeThread(child.hThread) != (DWORD)-1) {
                HANDLE waiting[] = {child.hProcess, parent};
                WaitForMultipleObjects(ARRAYSIZE(waiting), waiting, FALSE, 120000);
                result = 4;
            }
            TerminateProcess(child.hProcess, 0);
            CloseHandle(child.hThread);
            CloseHandle(child.hProcess);
        } else result = 5;
    } else if (!desktop) result = 7;
    if (job) CloseHandle(job);
    if (desktop) CloseDesktop(desktop);
    if (parent) CloseHandle(parent);
    return result;
}
