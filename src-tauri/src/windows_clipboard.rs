use std::{mem, ptr, slice};
use windows_sys::Win32::{
    Foundation::{GlobalFree, HWND},
    System::{
        DataExchange::{
            CloseClipboard, EmptyClipboard, GetClipboardData, GetClipboardSequenceNumber,
            OpenClipboard, RegisterClipboardFormatW, SetClipboardData,
        },
        Memory::{GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE},
        Ole::CF_UNICODETEXT,
    },
};
use zeroize::{Zeroize, Zeroizing};

struct Clipboard;
impl Drop for Clipboard {
    fn drop(&mut self) {
        // This guard exists only after a successful OpenClipboard call on this thread.
        unsafe {
            CloseClipboard();
        }
    }
}

fn put(format: u32, bytes: &[u8]) -> Result<(), &'static str> {
    // Movable global memory is required by SetClipboardData. Windows takes ownership on success.
    unsafe {
        let handle = GlobalAlloc(GMEM_MOVEABLE, bytes.len());
        if handle.is_null() {
            return Err("clipboard");
        }
        let memory = GlobalLock(handle).cast::<u8>();
        if memory.is_null() {
            GlobalFree(handle);
            return Err("clipboard");
        }
        ptr::copy_nonoverlapping(bytes.as_ptr(), memory, bytes.len());
        GlobalUnlock(handle);
        if SetClipboardData(format, handle).is_null() {
            let memory = GlobalLock(handle).cast::<u8>();
            if !memory.is_null() {
                slice::from_raw_parts_mut(memory, bytes.len()).zeroize();
                GlobalUnlock(handle);
            }
            GlobalFree(handle);
            return Err("clipboard");
        }
    }
    Ok(())
}

#[derive(Clone, Copy)]
pub struct Ticket {
    format: u32,
    marker: [u8; 16],
    sequence: u32,
}

pub fn copy(window: HWND, value: &str) -> Result<Ticket, &'static str> {
    if value.contains('\0') || value.len() > 1024 * 1024 {
        return Err("clipboard");
    }
    let marker: Vec<_> = "ExcludeClipboardContentFromMonitorProcessing"
        .encode_utf16()
        .chain([0])
        .collect();
    let text = Zeroizing::new(value.encode_utf16().chain([0]).collect::<Vec<_>>());
    // The window is the calling Tauri webview. Install the exclusion format before the text.
    let format = unsafe { RegisterClipboardFormatW(marker.as_ptr()) };
    let owner_format: Vec<_> = "ECKHUB.ELARPASS.ClipboardOwner"
        .encode_utf16()
        .chain([0])
        .collect();
    let owner_format = unsafe { RegisterClipboardFormatW(owner_format.as_ptr()) };
    let mut owner = [0u8; 16];
    getrandom::fill(&mut owner).map_err(|_| "clipboard")?;
    if format == 0 || owner_format == 0 || unsafe { OpenClipboard(window) } == 0 {
        return Err("clipboard");
    }
    let clipboard = Clipboard;
    if unsafe { EmptyClipboard() } == 0 {
        return Err("clipboard");
    }
    put(format, &[0])?;
    put(owner_format, &owner)?;
    // UTF-16 Windows text is a byte view over the live, NUL-terminated buffer.
    let bytes = unsafe {
        slice::from_raw_parts(
            text.as_ptr().cast::<u8>(),
            mem::size_of_val(text.as_slice()),
        )
    };
    put(u32::from(CF_UNICODETEXT), bytes)?;
    let sequence = unsafe { GetClipboardSequenceNumber() };
    drop(clipboard);
    Ok(Ticket {
        format: owner_format,
        marker: owner,
        sequence,
    })
}

pub fn same_sequence(expected: u32, current: u32) -> bool {
    expected != 0 && expected == current
}

pub fn clear_if_unchanged(ticket: Ticket) -> bool {
    unsafe {
        if !same_sequence(ticket.sequence, GetClipboardSequenceNumber()) {
            return true;
        }
        if OpenClipboard(ptr::null_mut()) == 0 {
            return false;
        }
        let _clipboard = Clipboard;
        if !same_sequence(ticket.sequence, GetClipboardSequenceNumber()) {
            return true;
        }
        let handle = GetClipboardData(ticket.format);
        if handle.is_null() || GlobalSize(handle) < ticket.marker.len() {
            return true;
        }
        let memory = GlobalLock(handle).cast::<u8>();
        if memory.is_null() {
            return false;
        }
        let ours = slice::from_raw_parts(memory, ticket.marker.len()) == ticket.marker;
        GlobalUnlock(handle);
        !ours || EmptyClipboard() != 0
    }
}

#[cfg(test)]
#[test]
fn clipboard_cleanup_preserves_later_content() {
    assert!(same_sequence(30, 30));
    assert!(!same_sequence(30, 31));
    assert!(!same_sequence(0, 0));
}

#[cfg(test)]
#[test]
#[ignore = "run by itself in a fresh process with permission to create a private window station"]
fn clipboard_cleanup_exercises_windows_without_touching_the_interactive_clipboard() {
    use windows_sys::Win32::{
        System::{
            DataExchange::IsClipboardFormatAvailable,
            StationsAndDesktops::{
                CloseDesktop, CloseWindowStation, CreateDesktopW, CreateWindowStationW,
                GetProcessWindowStation, GetThreadDesktop, SetProcessWindowStation,
                SetThreadDesktop,
            },
            Threading::GetCurrentThreadId,
        },
        UI::WindowsAndMessaging::{CreateWindowExW, DestroyWindow, HWND_MESSAGE},
    };
    fn wide(value: &str) -> Vec<u16> {
        value.encode_utf16().chain([0]).collect()
    }

    unsafe {
        let original_station = GetProcessWindowStation();
        let original_desktop = GetThreadDesktop(GetCurrentThreadId());
        let name = wide(&format!("ElarPassTest-{}", std::process::id()));
        let station = CreateWindowStationW(name.as_ptr(), 0, 0x000f037f, ptr::null());
        assert!(
            !station.is_null(),
            "private window station: {}",
            std::io::Error::last_os_error()
        );
        assert_ne!(station, original_station);
        assert_ne!(
            SetProcessWindowStation(station),
            0,
            "{}",
            std::io::Error::last_os_error()
        );
        let desktop = CreateDesktopW(
            wide("ClipboardTest").as_ptr(),
            ptr::null(),
            ptr::null(),
            0,
            0x000f01ff,
            ptr::null(),
        );
        assert!(
            !desktop.is_null(),
            "private desktop: {}",
            std::io::Error::last_os_error()
        );
        assert_ne!(
            SetThreadDesktop(desktop),
            0,
            "{}",
            std::io::Error::last_os_error()
        );
        assert_eq!(GetProcessWindowStation(), station);
        assert_eq!(GetThreadDesktop(GetCurrentThreadId()), desktop);
        let window = CreateWindowExW(
            0,
            wide("STATIC").as_ptr(),
            ptr::null(),
            0,
            0,
            0,
            0,
            0,
            HWND_MESSAGE,
            ptr::null_mut(),
            ptr::null_mut(),
            ptr::null(),
        );
        assert!(!window.is_null(), "{}", std::io::Error::last_os_error());
        let original = copy(window, "synthetic scheduled value").unwrap();
        assert_ne!(IsClipboardFormatAvailable(u32::from(CF_UNICODETEXT)), 0);
        assert!(clear_if_unchanged(original));
        assert_eq!(IsClipboardFormatAvailable(u32::from(CF_UNICODETEXT)), 0);

        let old = copy(window, "synthetic old").unwrap();
        let newer = copy(window, "synthetic newer").unwrap();
        assert!(clear_if_unchanged(old));
        assert_ne!(IsClipboardFormatAvailable(u32::from(CF_UNICODETEXT)), 0);
        assert!(clear_if_unchanged(newer));
        assert_eq!(IsClipboardFormatAvailable(u32::from(CF_UNICODETEXT)), 0);
        DestroyWindow(window);
        SetProcessWindowStation(original_station);
        SetThreadDesktop(original_desktop);
        CloseDesktop(desktop);
        CloseWindowStation(station);
    }
}
