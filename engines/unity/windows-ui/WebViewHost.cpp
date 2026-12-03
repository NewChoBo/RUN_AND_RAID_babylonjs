#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <windowsx.h>
#include <dcomp.h>
#include <WebView2.h>
#include <wrl.h>

#include <atomic>
#include <deque>
#include <mutex>
#include <string>

using Microsoft::WRL::Callback;
using Microsoft::WRL::ComPtr;

namespace {
constexpr wchar_t origin[] = L"https://raid-ui.invalid/";
constexpr UINT replyMessage = WM_APP + 1;
constexpr UINT stopMessage = WM_APP + 2;
HWND gameWindow;
std::atomic<HWND> overlay;
std::atomic<DWORD> uiThread;
std::atomic<bool> stopping;
HANDLE thread;
std::wstring assetDirectory, profileDirectory;
std::mutex messages;
std::deque<std::wstring> inbound, outbound;
std::wstring received;
ComPtr<IDCompositionDevice> device;
ComPtr<IDCompositionTarget> target;
ComPtr<IDCompositionVisual> visual;
ComPtr<ICoreWebView2CompositionController> composition;
ComPtr<ICoreWebView2Controller> controller;
ComPtr<ICoreWebView2> webview;
RECT lastBounds{};
bool trackingMouse;

bool localPage(const wchar_t* url) {
    return url && wcsncmp(url, origin, ARRAYSIZE(origin) - 1) == 0;
}

void reportFailure(const wchar_t* where, HRESULT error) {
    std::scoped_lock lock(messages);
    inbound.push_back(std::wstring(L"! ") + where + L" (" + std::to_wstring(error) + L")");
}

void sizeOverlay(HWND window) {
    if (!IsWindow(gameWindow)) {
        DestroyWindow(window);
        return;
    }
    if (!webview || IsIconic(gameWindow) || !IsWindowVisible(gameWindow)) {
        ShowWindow(window, SW_HIDE);
        return;
    }
    RECT area{};
    POINT topLeft{};
    GetClientRect(gameWindow, &area);
    ClientToScreen(gameWindow, &topLeft);
    OffsetRect(&area, topLeft.x, topLeft.y);
    if (!EqualRect(&lastBounds, &area) || !IsWindowVisible(window)) {
        const auto width = area.right - area.left;
        const auto height = area.bottom - area.top;
        SetWindowPos(window, HWND_TOP, area.left, area.top, width, height,
            SWP_NOACTIVATE | SWP_SHOWWINDOW);
        controller->put_Bounds(RECT{0, 0, width, height});
        controller->NotifyParentWindowPositionChanged();
        lastBounds = area;
    }
}

LRESULT CALLBACK windowProcedure(HWND window, UINT message, WPARAM wParam, LPARAM lParam) {
    switch (message) {
        case WM_TIMER:
            sizeOverlay(window);
            return 0;
        case WM_CLOSE:
            PostMessageW(gameWindow, WM_CLOSE, 0, 0);
            return 0;
        case stopMessage:
            DestroyWindow(window);
            return 0;
        case WM_DESTROY:
            PostQuitMessage(0);
            return 0;
        case replyMessage: {
            std::deque<std::wstring> batch;
            {
                std::scoped_lock lock(messages);
                batch.swap(outbound);
            }
            if (webview) for (const auto& reply : batch) webview->PostWebMessageAsJson(reply.c_str());
            return 0;
        }
        case WM_SETFOCUS:
            if (controller) controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
            return 0;
        case WM_MOUSEMOVE:
        case WM_MOUSELEAVE:
        case WM_LBUTTONDOWN:
        case WM_LBUTTONUP:
        case WM_RBUTTONDOWN:
        case WM_RBUTTONUP:
        case WM_MBUTTONDOWN:
        case WM_MBUTTONUP:
        case WM_MOUSEWHEEL:
        case WM_MOUSEHWHEEL: {
            if (!composition) break;
            POINT cursor{GET_X_LPARAM(lParam), GET_Y_LPARAM(lParam)};
            if (message == WM_MOUSEMOVE && !trackingMouse) {
                TRACKMOUSEEVENT track{sizeof(track), TME_LEAVE, window, 0};
                trackingMouse = TrackMouseEvent(&track) != FALSE;
            }
            if (message == WM_MOUSELEAVE) trackingMouse = false;
            if (message == WM_LBUTTONDOWN || message == WM_RBUTTONDOWN || message == WM_MBUTTONDOWN) {
                SetCapture(window);
                controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
            }
            if ((message == WM_LBUTTONUP || message == WM_RBUTTONUP || message == WM_MBUTTONUP) &&
                !(wParam & (MK_LBUTTON | MK_RBUTTON | MK_MBUTTON))) ReleaseCapture();
            const bool wheel = message == WM_MOUSEWHEEL || message == WM_MOUSEHWHEEL;
            if (wheel) ScreenToClient(window, &cursor);
            composition->SendMouseInput(static_cast<COREWEBVIEW2_MOUSE_EVENT_KIND>(message),
                static_cast<COREWEBVIEW2_MOUSE_EVENT_VIRTUAL_KEYS>(GET_KEYSTATE_WPARAM(wParam)),
                wheel ? GET_WHEEL_DELTA_WPARAM(wParam) : 0, cursor);
            return 0;
        }
    }
    return DefWindowProcW(window, message, wParam, lParam);
}

HRESULT connectController(ICoreWebView2CompositionController* created) {
    composition = created;
    HRESULT error = composition.As(&controller);
    if (FAILED(error)) return error;
    error = composition->put_RootVisualTarget(visual.Get());
    if (FAILED(error)) return error;
    ComPtr<ICoreWebView2Controller2> background;
    error = controller.As(&background);
    if (FAILED(error)) return error;
    error = background->put_DefaultBackgroundColor(COREWEBVIEW2_COLOR{0, 0, 0, 0});
    if (FAILED(error)) return error;
    error = controller->get_CoreWebView2(&webview);
    if (FAILED(error)) return error;
    ComPtr<ICoreWebView2_3> local;
    error = webview.As(&local);
    if (FAILED(error)) return error;
    error = local->SetVirtualHostNameToFolderMapping(L"raid-ui.invalid", assetDirectory.c_str(),
        COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_DENY);
    if (FAILED(error)) return error;

    EventRegistrationToken token{};
    webview->add_NavigationStarting(Callback<ICoreWebView2NavigationStartingEventHandler>(
        [](ICoreWebView2*, ICoreWebView2NavigationStartingEventArgs* args) -> HRESULT {
            LPWSTR url{};
            if (SUCCEEDED(args->get_Uri(&url))) {
                if (!localPage(url)) args->put_Cancel(TRUE);
                CoTaskMemFree(url);
            }
            return S_OK;
        }).Get(), &token);
    webview->add_NewWindowRequested(Callback<ICoreWebView2NewWindowRequestedEventHandler>(
        [](ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs* args) -> HRESULT {
            return args->put_Handled(TRUE);
        }).Get(), &token);
    error = webview->add_WebMessageReceived(Callback<ICoreWebView2WebMessageReceivedEventHandler>(
        [](ICoreWebView2*, ICoreWebView2WebMessageReceivedEventArgs* args) -> HRESULT {
            LPWSTR source{}, json{};
            if (SUCCEEDED(args->get_Source(&source)) && localPage(source) &&
                SUCCEEDED(args->get_WebMessageAsJson(&json)) && json) {
                std::scoped_lock lock(messages);
                inbound.emplace_back(json);
            }
            CoTaskMemFree(source);
            CoTaskMemFree(json);
            return S_OK;
        }).Get(), &token);
    if (FAILED(error)) return error;
    sizeOverlay(overlay);
    controller->put_IsVisible(TRUE);
    device->Commit();
    return webview->Navigate(L"https://raid-ui.invalid/index.html");
}

DWORD WINAPI runUi(void*) {
    uiThread = GetCurrentThreadId();
    const HRESULT apartment = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    if (FAILED(apartment)) {
        reportFailure(L"Initialize WebView2 UI thread", apartment);
        return 0;
    }
    SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    const auto module = GetModuleHandleW(nullptr);
    WNDCLASSW type{};
    type.lpfnWndProc = windowProcedure;
    type.hInstance = module;
    type.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    type.lpszClassName = L"RunAndRaidWebView";
    RegisterClassW(&type);
    overlay = CreateWindowExW(WS_EX_NOREDIRECTIONBITMAP | WS_EX_TOOLWINDOW, type.lpszClassName,
        L"Run and Raid UI", WS_POPUP, 0, 0, 1, 1, gameWindow, nullptr, module, nullptr);
    HRESULT error = overlay ? DCompositionCreateDevice(nullptr, IID_PPV_ARGS(&device)) : E_FAIL;
    if (SUCCEEDED(error)) error = device->CreateTargetForHwnd(overlay, TRUE, &target);
    if (SUCCEEDED(error)) error = device->CreateVisual(&visual);
    if (SUCCEEDED(error)) error = target->SetRoot(visual.Get());
    if (SUCCEEDED(error) && !stopping) {
        SetTimer(overlay, 1, 33, nullptr);
        error = CreateCoreWebView2EnvironmentWithOptions(nullptr, profileDirectory.c_str(), nullptr,
            Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>(
                [](HRESULT result, ICoreWebView2Environment* environment) -> HRESULT {
                    if (stopping) return S_OK;
                    ComPtr<ICoreWebView2Environment3> visualHost;
                    if (SUCCEEDED(result)) result = environment->QueryInterface(IID_PPV_ARGS(&visualHost));
                    if (SUCCEEDED(result)) result = visualHost->CreateCoreWebView2CompositionController(
                        overlay, Callback<ICoreWebView2CreateCoreWebView2CompositionControllerCompletedHandler>(
                            [](HRESULT result, ICoreWebView2CompositionController* view) -> HRESULT {
                                if (stopping) return S_OK;
                                if (SUCCEEDED(result)) result = connectController(view);
                                if (FAILED(result)) reportFailure(L"Connect WebView2", result);
                                return S_OK;
                            }).Get());
                    if (FAILED(result)) reportFailure(L"Create WebView2 controller", result);
                    return S_OK;
                }).Get());
    }
    if (FAILED(error)) reportFailure(L"Start WebView2", error);
    else if (!stopping) {
        MSG message{};
        while (GetMessageW(&message, nullptr, 0, 0) > 0) {
            TranslateMessage(&message);
            DispatchMessageW(&message);
        }
    }
    if (controller) controller->Close();
    controller.Reset();
    composition.Reset();
    webview.Reset();
    visual.Reset();
    target.Reset();
    device.Reset();
    if (overlay && IsWindow(overlay)) DestroyWindow(overlay);
    overlay = nullptr;
    CoUninitialize();
    return 0;
}
}

extern "C" __declspec(dllexport) int RaidUiStart(const wchar_t* assets, const wchar_t* profile) {
    EnumWindows([](HWND window, LPARAM) -> BOOL {
        DWORD pid{};
        wchar_t name[32]{};
        GetWindowThreadProcessId(window, &pid);
        GetClassNameW(window, name, ARRAYSIZE(name));
        if (pid != GetCurrentProcessId() || wcscmp(name, L"UnityWndClass") != 0) return TRUE;
        gameWindow = window;
        return FALSE;
    }, 0);
    if (!gameWindow || thread) return 0;
    assetDirectory = assets;
    profileDirectory = profile;
    stopping = false;
    thread = CreateThread(nullptr, 0, runUi, nullptr, 0, nullptr);
    return thread ? 1 : 0;
}

extern "C" __declspec(dllexport) const wchar_t* RaidUiRead() {
    std::scoped_lock lock(messages);
    if (inbound.empty()) return nullptr;
    received = std::move(inbound.front());
    inbound.pop_front();
    return received.c_str();
}

extern "C" __declspec(dllexport) void RaidUiPost(const wchar_t* json) {
    if (const HWND window = overlay.load()) {
        std::scoped_lock lock(messages);
        outbound.emplace_back(json);
        PostMessageW(window, replyMessage, 0, 0);
    }
}

extern "C" __declspec(dllexport) void RaidUiStop() {
    if (!thread) return;
    stopping = true;
    if (const HWND window = overlay.load()) PostMessageW(window, stopMessage, 0, 0);
    else PostThreadMessageW(uiThread, WM_QUIT, 0, 0);
    if (WaitForSingleObject(thread, 1500) == WAIT_OBJECT_0) {
        CloseHandle(thread);
        thread = nullptr;
    }
}
