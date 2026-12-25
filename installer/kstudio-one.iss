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

[Code]
const
  WebView2Key = 'SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';

function NeedsWebView2: Boolean;
var
  Version: String;
begin
  Result := not (RegQueryStringValue(HKLM, WebView2Key, 'pv', Version) and (Version <> ''));
  if Result then
    Result := not (RegQueryStringValue(HKCU, WebView2Key, 'pv', Version) and (Version <> ''));
end;

{ Everything except digits, so a suffix like -beta cannot break the comparison. }
function RemoveNonDigits(const S: String): String;
var
  I: Integer;
begin
  Result := '';
  for I := 1 to Length(S) do
    if (S[I] >= '0') and (S[I] <= '9') then
      Result := Result + S[I];
end;

{ The text before the first dot, and everything after it. Written as plain
  loops so the comparison below needs nothing but Pos-free string handling. }
function UpToFirstDot(const S: String): String;
var
  I: Integer;
begin
  Result := '';
  for I := 1 to Length(S) do
  begin
    if S[I] = '.' then
      Exit;
    Result := Result + S[I];
  end;
end;

function AfterFirstDot(const S: String): String;
var
  I: Integer;
begin
  Result := '';
  for I := 1 to Length(S) do
    if S[I] = '.' then
    begin
      Result := Copy(S, I + 1, Length(S));
      Exit;
    end;
end;

{ Compare dotted versions. 1 if A is newer than B, -1 if older, 0 if equal. }
function CompareVersion(A, B: String): Integer;
var
  I, N1, N2: Integer;
begin
  Result := 0;
  for I := 1 to 4 do
  begin
    N1 := StrToIntDef(RemoveNonDigits(UpToFirstDot(A)), 0);
    N2 := StrToIntDef(RemoveNonDigits(UpToFirstDot(B)), 0);
    if N1 <> N2 then
    begin
      if N1 > N2 then Result := 1 else Result := -1;
      Exit;
    end;
    A := AfterFirstDot(A);
    B := AfterFirstDot(B);
  end;
end;

function ForcedDowngrade: Boolean;
begin
  Result := Pos('/FORCEDOWNGRADE', Uppercase(GetCmdTail)) > 0;
end;

{ Inno has no version check of its own, so an older setup would happily write
  itself over a newer one. Refuse that unless the caller insists. }
function InitializeSetup: Boolean;
var
  Installed: String;
begin
  Result := True;
  if RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{#AppId}_is1', 'DisplayVersion', Installed)
     or RegQueryStringValue(HKLM, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{#AppId}_is1', 'DisplayVersion', Installed) then
  begin
    if (CompareVersion(Installed, '{#AppVersion}') > 0) and (not ForcedDowngrade) then
    begin
      MsgBox('KStudio One ' + Installed + ' is already installed. This setup is older (' + '{#AppVersion}' + ').' + #13#10 +
             'Your data is safe and will not be touched. Install the newer version instead, or run this setup with /FORCEDOWNGRADE.',
             mbError, MB_OK);
      Result := False;
    end;
  end;
end;

{ The old NSIS build wrote its own uninstall entry and its own Uninstall.exe in
  the same folder. Left alone, it would delete files this install needs. Run it
  first, silently, and remove its key. }
procedure RemoveOldNsisInstall;
var
  Uninstaller: String;
  ResultCode: Integer;
begin
  if RegQueryStringValue(HKCU, '{#NsisKey}', 'UninstallString', Uninstaller) then
  begin
    Uninstaller := RemoveQuotes(Uninstaller);
    if FileExists(Uninstaller) then
      Exec(Uninstaller, '/S', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
    RegDeleteKeyIncludingSubkeys(HKCU, '{#NsisKey}');
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssInstall then
    RemoveOldNsisInstall;
end;

{ The download has its own progress in the wizard, so this only has to exist. }
procedure WebView2Progress(const Url, FileName: String; const Progress, ProgressMax: Int64);
begin
  { nothing to draw }
end;

{ The app needs the Microsoft WebView2 runtime. Windows 11 and most Windows 10
  machines have it; where it is missing, fetch Microsoft's own bootstrapper and
  run it, rather than carrying 150 MB of runtime inside this setup. }
function EnsureWebView2: String;
var
  Bootstrapper: String;
  ResultCode: Integer;
begin
  Result := '';
  if not NeedsWebView2 then
    Exit;
  Bootstrapper := ExpandConstant('{tmp}\MicrosoftEdgeWebView2Setup.exe');
  try
    DownloadTemporaryFile('https://go.microsoft.com/fwlink/p/?LinkId=2124703',
      'MicrosoftEdgeWebView2Setup.exe', '', @WebView2Progress);
  except
    Result := 'The Microsoft WebView2 runtime is missing and could not be downloaded. ' +
              'Install it from https://go.microsoft.com/fwlink/p/?LinkId=2124703 and run this setup again.';
    Exit;
  end;
  if not Exec(Bootstrapper, '/silent /install', '', SW_SHOW, ewWaitUntilTerminated, ResultCode) then
    Result := 'The Microsoft WebView2 runtime could not be installed (error ' + IntToStr(ResultCode) + ').';
end;

{ Inno's CloseApplications handles an app that is open. This only adds the one
  thing it cannot: a runtime that has to be in place before the app will start. }
function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := EnsureWebView2;
end;
