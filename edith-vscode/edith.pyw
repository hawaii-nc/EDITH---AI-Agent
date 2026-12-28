# Opens Edith's window, or brings it to the front if it is already open. No console window.
import ctypes
import os
import subprocess
import sys
from ctypes import wintypes

user32 = ctypes.windll.user32
found = []


@ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
def look(window, _):
    title, kind = ctypes.create_unicode_buffer(64), ctypes.create_unicode_buffer(64)
    user32.GetWindowTextW(window, title, 64)
    user32.GetClassNameW(window, kind, 64)
    if title.value == 'Edith' and kind.value.startswith('Chrome_WidgetWin') and user32.IsWindowVisible(window):
        found.append(window)
    return True


user32.EnumWindows(look, 0)
if found:
    if user32.IsIconic(found[0]):
        user32.ShowWindow(found[0], 9)
    user32.SetForegroundWindow(found[0])
    sys.exit()

places = [os.path.join(os.environ['LOCALAPPDATA'], 'Programs'), os.environ.get('ProgramFiles', '')]
code = next((c for c in (os.path.join(p, 'Microsoft VS Code', 'Code.exe') for p in places) if os.path.exists(c)), None)
if not code:
    user32.MessageBoxW(None, 'Edith runs on the engine inside VS Code, and VS Code is not installed.', 'Edith', 0x10)
    sys.exit(1)
here = os.path.dirname(os.path.abspath(__file__))
subprocess.Popen([code, os.path.join(here, 'desktop.js')], cwd=here, creationflags=0x08000000,
                 stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                 env={**os.environ, 'ELECTRON_RUN_AS_NODE': '1', 'EDITH_SCREEN_W': str(user32.GetSystemMetrics(0))})
