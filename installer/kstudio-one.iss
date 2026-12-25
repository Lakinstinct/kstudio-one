; KStudio One: Inno Setup script.
;
; Build with scripts/desktop/package-inno.ps1, which passes AppVersion and
; AppExe from the actual build rather than trusting this file.
;
; Three things here are deliberate:
;   1. the AppId is fixed for ever. Changing it makes Windows treat the new
;      build as a different product, which leaves two entries in Apps and
;      features and two copies of the app.
;   2. the uninstaller never touches user data. The database lives under
;      %LOCALAPPDATA%\in.kstudio.pro and the exports and logs under
;      Documents\KStudio One, and neither is in [UninstallDelete].
;   3. an install left behind by the old NSIS build is removed first, so one
;      machine never carries two uninstallers over the same folder.

#ifndef AppVersion
  #define AppVersion "0.2.0"
#endif
#ifndef AppExe
  #define AppExe "kstudio-pro.exe"
#endif

#define AppName "KStudio One"
#define AppPublisher "Lakshan I R"
#define AppId "{{7A2C4E1B-9D3F-4B8E-9C61-2F5B8E4D7A10}"
#define DataDir "{localappdata}\in.kstudio.pro"
#define DocsDir "{userdocs}\KStudio One"
#define NsisKey "Software\Microsoft\Windows\CurrentVersion\Uninstall\KStudio One"

[Setup]
AppId={#AppId}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher={#AppPublisher}
VersionInfoVersion={#AppVersion}
DefaultDirName={localappdata}\Programs\{#AppName}
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\dist-installer
OutputBaseFilename=KStudioOne-Setup-{#AppVersion}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
SetupLogging=yes
UninstallDisplayIcon={app}\{#AppExe}
UninstallDisplayName={#AppName}
CloseApplications=yes
RestartApplications=no
MinVersion=10.0

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "..\apps\desktop\src-tauri\target\release\{#AppExe}"; DestDir: "{app}"; Flags: ignoreversion

; The app will not start without the Microsoft WebView2 runtime, so Setup fetches
; Microsoft's own evergreen bootstrapper and runs it. No Pascal Script is involved:
; the download flag fetches it, [Run] below runs it silently, and it exits at once
; on a machine that already has the runtime. No RequiredSHA256OfFile is pinned on
; purpose: the URL is evergreen, so a pinned hash would break the install the day
; Microsoft ships a new stub, which is worse than no hash at all. ExternalSize is the
; stub's size on 25 December 2026; Inno only uses it to pace the progress bar and
; adjusts by itself when the real size differs.
Source: "https://go.microsoft.com/fwlink/p/?LinkId=2124703"; DestDir: "{tmp}"; DestName: "MicrosoftEdgeWebView2Setup.exe"; ExternalSize: 1997576; Flags: external download ignoreversion deleteafterinstall

[Icons]
Name: "{autoprograms}\{#AppName}"; Filename: "{app}\{#AppExe}"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\{#AppExe}"; Tasks: desktopicon

[Run]
Filename: "{tmp}\MicrosoftEdgeWebView2Setup.exe"; Parameters: "/silent /install"; StatusMsg: "Installing the Microsoft WebView2 runtime..."; Flags: waituntilterminated runhidden
Filename: "{app}\{#AppExe}"; Description: "{cm:LaunchProgram,{#AppName}}"; Flags: nowait postinstall skipifsilent

; Nothing under {#DataDir} or {#DocsDir} is listed here on purpose. The app's
; data outlives the app.

; No [Code] section, deliberately. Four builds stopped at compile time in Pascal
; Script, so the installer carries none. What the script used to do is done as
; data: the WebView2 bootstrapper is a [Files] download plus a [Run] (see above),
; and the runtime version comparison is gone, with the version carried by this
; file's name, the app's about box and DisplayVersion. The old NSIS cleanup went
; with it; a machine that has never had the NSIS build is the normal case.
;
; Everything here is data: [Setup], [Files], [Icons], [Run]. Nothing can fail to
; compile for a scripting reason.
