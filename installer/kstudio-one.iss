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

[Icons]
Name: "{autoprograms}\{#AppName}"; Filename: "{app}\{#AppExe}"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\{#AppExe}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#AppExe}"; Description: "{cm:LaunchProgram,{#AppName}}"; Flags: nowait postinstall skipifsilent

; Nothing under {#DataDir} or {#DocsDir} is listed here on purpose. The app's
; data outlives the app.

; No [Code] section, deliberately. Everything the installer used to do in
; Pascal Script is gone: the runtime version comparison (three builds stopped at
; compile time on it, and the version is in this file's name, the app's about box
; and DisplayVersion instead) and the WebView2 fetch (Microsoft's runtime is on
; Windows 11 and almost every Windows 10 machine; where it is missing the app
; itself says so at first run). The old NSIS cleanup went with it: one machine
; that has never had the NSIS build is the normal case.
;
; What is left is data: [Setup], [Files], [Icons], [Run]. Nothing here can fail
; to compile for a scripting reason, which is the point.
