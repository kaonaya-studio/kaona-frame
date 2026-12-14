; Kaona Frame : hooks NSIS (éditeur unique « Kaonaya »).
; - Clé Programmes et fonctionnalités : HKCU\...\Uninstall\KaonaFrame (et non « Kaona Frame »).
; - Migration transparente depuis Kaona Darkroom : l'identifiant com.kaona.darkroom est conservé,
;   donc catalogue SQLite, réglages et trousseau restent au même endroit. L'ancienne installation
;   « Kaona Darkroom » est désinstallée en silence (sans toucher aux données) et le lancement
;   au démarrage (Run\KaonaDarkroom) est repointé vers le nouvel exécutable.

; L'installeur ne lance pas l'application tout seul.
; - Interactif : la case « Lancer Kaona Frame » de la page de fin est décochée par défaut
;   (ce fichier est inclus avant la définition des pages, donc ce !define s'applique à MUI_PAGE_FINISH).
; - Silencieux (/S) ou passif (/P) : le modèle Tauri ne lance l'application que si /R est passé
;   explicitement ; rien, ici ni dans l'updater de l'application, ne passe /R.
!define MUI_FINISHPAGE_RUN_NOTCHECKED

!define KF_UNINST_ROOT "Software\Microsoft\Windows\CurrentVersion\Uninstall"
!define KF_UNINST_KEY "${KF_UNINST_ROOT}\KaonaFrame"

!macro NSIS_HOOK_PREINSTALL
  ReadRegStr $R0 HKCU "${KF_UNINST_ROOT}\Kaona Darkroom" "UninstallString"
  ReadRegStr $R1 HKCU "${KF_UNINST_ROOT}\Kaona Darkroom" "InstallLocation"
  ${If} $R0 != ""
    DetailPrint "Migration : retrait de l'ancienne installation Kaona Darkroom (données conservées)"
    ${If} $R1 != ""
      ExecWait '$R0 /S _?=$R1'
      Delete "$R1\uninstall.exe"
      RMDir "$R1"
    ${Else}
      ExecWait '$R0 /S'
    ${EndIf}
    DeleteRegKey HKCU "${KF_UNINST_ROOT}\Kaona Darkroom"
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Entrée Programmes et fonctionnalités sous la clé KaonaFrame.
  ReadRegDWORD $R2 SHCTX "${KF_UNINST_ROOT}\${PRODUCTNAME}" "EstimatedSize"
  DeleteRegKey SHCTX "${KF_UNINST_ROOT}\${PRODUCTNAME}"
  WriteRegStr HKCU "${KF_UNINST_KEY}" "DisplayName" "Kaona Frame"
  WriteRegStr HKCU "${KF_UNINST_KEY}" "Publisher" "Kaonaya"
  WriteRegStr HKCU "${KF_UNINST_KEY}" "DisplayIcon" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr HKCU "${KF_UNINST_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KF_UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KF_UNINST_KEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "${KF_UNINST_KEY}" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  WriteRegStr HKCU "${KF_UNINST_KEY}" "URLInfoAbout" "https://kaona.lucasmoreau.fr/product/kaona-frame"
  WriteRegDWORD HKCU "${KF_UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KF_UNINST_KEY}" "NoRepair" 1
  ${If} $R2 != ""
    WriteRegDWORD HKCU "${KF_UNINST_KEY}" "EstimatedSize" $R2
  ${EndIf}
  ; Lancement au démarrage hérité de Kaona Darkroom : repointer vers le nouvel emplacement.
  ReadRegStr $R3 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "KaonaDarkroom"
  ${If} $R3 != ""
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "KaonaDarkroom" '"$INSTDIR\${MAINBINARYNAME}.exe"'
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegKey HKCU "${KF_UNINST_KEY}"
  DeleteRegKey SHCTX "${KF_UNINST_ROOT}\${PRODUCTNAME}"
  ; Pas de mise à jour en cours : retirer aussi le lancement au démarrage.
  ${If} $UpdateMode <> 1
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "KaonaDarkroom"
  ${EndIf}
!macroend
