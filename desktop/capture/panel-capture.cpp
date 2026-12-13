#include <windows.h>
#include <d3d11.h>
#include <dwmapi.h>
#include <MemoryBuffer.h>
#include <windows.graphics.capture.interop.h>
#include <windows.graphics.directx.direct3d11.interop.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Foundation.Collections.h>
#include <winrt/Windows.Graphics.Capture.h>
#include <winrt/Windows.Graphics.DirectX.Direct3D11.h>
#include <winrt/Windows.Graphics.Imaging.h>
#include <winrt/Windows.Security.Cryptography.h>

#include <algorithm>
#include <cwchar>
#include <iostream>
#include <iterator>
#include <memory>
#include <string>
#include <utility>

#pragma comment(lib, "d3d11.lib")
#pragma comment(lib, "dwmapi.lib")
#pragma comment(lib, "windowsapp.lib")
#pragma comment(lib, "gdi32.lib")

using namespace winrt;
using namespace winrt::Windows::Graphics::Capture;
using namespace winrt::Windows::Graphics::DirectX;
using namespace winrt::Windows::Graphics::DirectX::Direct3D11;
using namespace winrt::Windows::Graphics::Imaging;

namespace {

enum Outcome { success = 0, target_invalid = 2, frame_unavailable = 3, ocr_unavailable = 4, reading_failed = 5 };
struct Failure { Outcome code; const char* detail = ""; };

struct Handle {
    HANDLE value;
    ~Handle() { if (value) CloseHandle(value); }
};

bool game_in_foreground(HWND window) {
    if (!window || window != GetForegroundWindow() || !IsWindowVisible(window) || IsIconic(window))
        return false;
    DWORD cloaked{};
    if (FAILED(DwmGetWindowAttribute(window, DWMWA_CLOAKED, &cloaked, sizeof(cloaked))) || cloaked)
        return false;
    wchar_t title[64]{};
    if (!GetWindowTextW(window, title, ARRAYSIZE(title)) || wcscmp(title, L"Path of Exile 2") != 0)
        return false;
    DWORD id{};
    GetWindowThreadProcessId(window, &id);
    // Query the executable name only. No game process memory or handles are read.
    Handle process{OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, id)};
    wchar_t path[32768]{};
    DWORD length = ARRAYSIZE(path);
    if (!process.value || !QueryFullProcessImageNameW(process.value, 0, path, &length))
        return false;
    auto separator = wcsrchr(path, L'\\');
    auto name = separator ? separator + 1 : path;
    const wchar_t* allowed[] = {
        L"PathOfExile.exe", L"PathOfExileSteam.exe", L"PathOfExile_x64.exe", L"PathOfExile_x64Steam.exe",
        L"PathOfExile2.exe", L"PathOfExile2Steam.exe", L"PathOfExile2_x64.exe", L"PathOfExile2_x64Steam.exe",
        L"PathOfExile_EGS.exe", L"PathOfExile_x64EGS.exe", L"PathOfExile2_EGS.exe"
    };
    return std::any_of(std::begin(allowed), std::end(allowed),
        [name](auto candidate) { return _wcsicmp(name, candidate) == 0; });
}

SoftwareBitmap capture_once(HWND window) {
    if (!game_in_foreground(window)) throw Failure{target_invalid};
    if (!GraphicsCaptureSession::IsSupported()) throw Failure{frame_unavailable};

    auto bridge = get_activation_factory<GraphicsCaptureItem, IGraphicsCaptureItemInterop>();
    GraphicsCaptureItem item{nullptr};
    check_hresult(bridge->CreateForWindow(window, guid_of<GraphicsCaptureItem>(), put_abi(item)));
    auto size = item.Size();
    if (size.Width < 320 || size.Height < 240 || size.Width > 7680 || size.Height > 4320)
        throw Failure{frame_unavailable};

    com_ptr<ID3D11Device> device;
    check_hresult(D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr, D3D11_CREATE_DEVICE_BGRA_SUPPORT,
        nullptr, 0, D3D11_SDK_VERSION, device.put(), nullptr, nullptr));
    com_ptr<::IInspectable> inspectable;
    check_hresult(CreateDirect3D11DeviceFromDXGIDevice(device.as<IDXGIDevice>().get(), inspectable.put()));
    auto pool = Direct3D11CaptureFramePool::CreateFreeThreaded(inspectable.as<IDirect3DDevice>(),
        DirectXPixelFormat::B8G8R8A8UIntNormalized, 1, size);
    auto session = pool.CreateCaptureSession(item);
    session.IsCursorCaptureEnabled(false);

    // Event delivery signals that a frame is ready. The callback never reads it.
    Handle ready{CreateEventW(nullptr, TRUE, FALSE, nullptr)};
    if (!ready.value) throw Failure{frame_unavailable};
    auto signal = std::shared_ptr<void>(ready.value, [](void* handle) { CloseHandle(handle); });
    ready.value = nullptr;
    auto subscription = pool.FrameArrived(auto_revoke,
        [signal](const Direct3D11CaptureFramePool&, const winrt::Windows::Foundation::IInspectable&) {
            SetEvent(signal.get());
        });
    if (!game_in_foreground(window)) throw Failure{target_invalid};
    session.StartCapture();
    bool arrived = WaitForSingleObject(signal.get(), 1800) == WAIT_OBJECT_0;

    // Read at most once. Do not process a replacement frame or retry on failure.
    Direct3D11CaptureFrame frame{nullptr};
    if (arrived && game_in_foreground(window))
        frame = pool.TryGetNextFrame();
    session.Close();
    subscription.revoke();
    if (!frame) throw Failure{frame_unavailable};
    auto actual = frame.ContentSize();
    if (actual.Width != size.Width || actual.Height != size.Height)
        throw Failure{frame_unavailable};

    auto bitmap = SoftwareBitmap::CreateCopyFromSurfaceAsync(frame.Surface(), BitmapAlphaMode::Ignore).get();
    frame.Close();
    pool.Close();
    return bitmap;
}

struct TessBaseAPI;

template<typename T> T load_export(HMODULE library, const char* name) {
    auto symbol = GetProcAddress(library, name);
    if (!symbol) throw Failure{ocr_unavailable};
    static_assert(sizeof(T) == sizeof(symbol));
    T result{};
    memcpy(&result, &symbol, sizeof(T));
    return result;
}

// Load the pinned DLL by absolute path, with dependencies restricted to its
// own folder and System32. Models are shipped beside it and loaded from disk.
std::string recognize(const SoftwareBitmap& bitmap) {
    wchar_t location[32768]{};
    const auto length = GetModuleFileNameW(nullptr, location, ARRAYSIZE(location));
    if (!length || length >= ARRAYSIZE(location)) throw Failure{ocr_unavailable};
    std::wstring directory(location, length);
    auto separator = directory.find_last_of(L"\\/");
    if (separator == std::wstring::npos) throw Failure{ocr_unavailable};
    directory.resize(separator + 1);
    if (!SetCurrentDirectoryW(directory.c_str())) throw Failure{ocr_unavailable};
    _putenv_s("OMP_THREAD_LIMIT", "2");
    auto dll = LoadLibraryExW((directory + L"ocr\\x64\\tesseract50.dll").c_str(), nullptr,
        LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32);
    if (!dll) throw Failure{ocr_unavailable};
    auto library = std::shared_ptr<void>(dll, [](void* handle) { FreeLibrary(static_cast<HMODULE>(handle)); });
    auto create = load_export<TessBaseAPI* (*)()>(dll, "TessBaseAPICreate");
    auto destroy = load_export<void (*)(TessBaseAPI*)>(dll, "TessBaseAPIDelete");
    auto initialize = load_export<int (*)(TessBaseAPI*, const char*, const char*)>(dll, "TessBaseAPIInit3");
    auto set_mode = load_export<void (*)(TessBaseAPI*, int)>(dll, "TessBaseAPISetPageSegMode");
    auto install_image = load_export<void (*)(TessBaseAPI*, const uint8_t*, int, int, int, int)>(dll, "TessBaseAPISetImage");
    auto set_dpi = load_export<void (*)(TessBaseAPI*, int)>(dll, "TessBaseAPISetSourceResolution");
    auto read_text = load_export<char* (*)(TessBaseAPI*)>(dll, "TessBaseAPIGetUTF8Text");
    auto delete_text = load_export<void (*)(const char*)>(dll, "TessDeleteText");

    std::unique_ptr<TessBaseAPI, decltype(destroy)> api(create(), destroy);
    if (!api || initialize(api.get(), "ocr", "eng") != 0) throw Failure{ocr_unavailable};
    set_mode(api.get(), 3); // PSM_AUTO, grouped lines without orientation detection.

    auto gray = SoftwareBitmap::Convert(bitmap, BitmapPixelFormat::Gray8);
    auto pixels = gray.LockBuffer(BitmapBufferAccessMode::Read);
    auto plane = pixels.GetPlaneDescription(0);
    auto reference = pixels.CreateReference();
    uint8_t* data{};
    uint32_t capacity{};
    check_hresult(reference.as<::Windows::Foundation::IMemoryBufferByteAccess>()->GetBuffer(&data, &capacity));
    if (!data || plane.StartIndex < 0 || plane.Width < 1 || plane.Height < 1 || plane.Stride < plane.Width)
        throw Failure{reading_failed, "Unexpected grayscale plane"};
    auto required = static_cast<uint64_t>(plane.StartIndex) +
        static_cast<uint64_t>(plane.Stride) * (plane.Height - 1) + plane.Width;
    if (required > capacity) throw Failure{reading_failed, "Incomplete grayscale plane"};
    install_image(api.get(), data + plane.StartIndex, plane.Width, plane.Height, 1, plane.Stride);
    set_dpi(api.get(), 150);
    std::unique_ptr<char, decltype(delete_text)> text(read_text(api.get()), delete_text);
    if (!text || !*text || strnlen_s(text.get(), 32769) > 32768) throw Failure{reading_failed, "Empty or oversized OCR result"};
    return text.get();
}

SoftwareBitmap make_fixture(bool compact) {
    // Synthetic panel drawn in a memory DC. This does not acquire any window DC.
    const int width = compact ? 520 : 800;
    const int height = compact ? 290 : 425;
    auto dc = CreateCompatibleDC(nullptr);
    if (!dc) throw Failure{reading_failed};
    auto close_dc = std::shared_ptr<void>(dc, [](void* value) { DeleteDC(static_cast<HDC>(value)); });
    BITMAPINFO info{};
    info.bmiHeader.biSize = sizeof(info.bmiHeader);
    info.bmiHeader.biWidth = width;
    info.bmiHeader.biHeight = -height;
    info.bmiHeader.biPlanes = 1;
    info.bmiHeader.biBitCount = 32;
    info.bmiHeader.biCompression = BI_RGB;
    void* pixels{};
    auto dib = CreateDIBSection(dc, &info, DIB_RGB_COLORS, &pixels, nullptr, 0);
    auto font = CreateFontW(compact ? 24 : 36, 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE, DEFAULT_CHARSET,
        OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, ANTIALIASED_QUALITY, FF_DONTCARE, L"Georgia");
    if (!dib || !font) {
        if (dib) DeleteObject(dib);
        if (font) DeleteObject(font);
        throw Failure{reading_failed};
    }
    auto old_dib = SelectObject(dc, dib);
    auto old_font = SelectObject(dc, font);
    PatBlt(dc, 0, 0, width, height, BLACKNESS);
    SetBkMode(dc, TRANSPARENT);
    SetTextColor(dc, RGB(237, 201, 137));
    const wchar_t* lines[] = {L"Character", L"Level 44", L"Life 669", L"Mana 207", L"Fire Resistance -33%",
        L"Cold Resistance -38%", L"Lightning Resistance +10%"};
    int top = 17;
    for (auto line : lines) {
        TextOutW(dc, 44, top, line, static_cast<int>(wcslen(line)));
        top += compact ? 37 : 55;
    }
    GdiFlush();
    auto start = static_cast<uint8_t*>(pixels);
    com_array<uint8_t> rgba(start, start + width * height * 4);
    SelectObject(dc, old_font);
    SelectObject(dc, old_dib);
    DeleteObject(font);
    DeleteObject(dib);
    auto buffer = winrt::Windows::Security::Cryptography::CryptographicBuffer::CreateFromByteArray(rgba);
    SoftwareBitmap bitmap(BitmapPixelFormat::Bgra8, width, height, BitmapAlphaMode::Ignore);
    bitmap.CopyFromBuffer(buffer);
    return bitmap;
}

}

int wmain(int argc, wchar_t** argv) {
    if (argc != 2 || wcslen(argv[1]) > 20) return target_invalid;
    bool compact_fixture = wcscmp(argv[1], L"--check-compact") == 0;
    bool fixture = compact_fixture || wcscmp(argv[1], L"--check") == 0;
    wchar_t* end{};
    auto numeric = _wcstoui64(argv[1], &end, 10);
    if (!fixture && (!numeric || !end || *end)) return target_invalid;
    auto window = reinterpret_cast<HWND>(static_cast<ULONG_PTR>(numeric));
    try {
        SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        init_apartment(apartment_type::multi_threaded);
        if (!fixture && !game_in_foreground(window)) return target_invalid;
        SoftwareBitmap bitmap{nullptr};
        try { bitmap = fixture ? make_fixture(compact_fixture) : capture_once(window); }
        catch (const hresult_error&) { throw Failure{frame_unavailable}; }
        auto lines = recognize(bitmap);
        bitmap.Close();
        std::cout << lines;
        return success;
    } catch (const Failure& e) {
        if (fixture) std::cerr << e.detail << '\n';
        return e.code;
    } catch (const hresult_error& e) {
        if (fixture) std::cerr << to_string(e.message()) << '\n';
        return reading_failed;
    } catch (...) {
        return reading_failed;
    }
}
