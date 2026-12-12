!macro NSIS_HOOK_POSTINSTALL
  Call CreateOrUpdateDesktopShortcut
!macroend

!macro NSIS_HOOK_PREFINISHPAGE
  VIAddVersionKey "CompanyName" "${MANUFACTURER}"
  !undef MUI_FINISHPAGE_SHOWREADME
  !undef MUI_FINISHPAGE_SHOWREADME_TEXT
  !undef MUI_FINISHPAGE_SHOWREADME_FUNCTION

  ; Tauri's following uninstall page creates this checkbox via CreateWindowExW.
  ; Omit WS_VISIBLE and WS_TABSTOP because this package always retains data.
  !define /redef __NSD_CheckBox_STYLE "${WS_CHILD}|${BS_AUTOCHECKBOX}"
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; Keep the vault and backups in GUI, silent, and maintenance modes.
  StrCpy $DeleteAppDataCheckboxState 0
!macroend
